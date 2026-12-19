"use strict";
const assert=require("node:assert/strict");
const http=require("node:http");
const crypto=require("node:crypto");
process.env.VITASIM_CONNECTOR_TOKEN=crypto.randomBytes(24).toString("hex");
const {RemoteBleTransport}=require("../app/remote-ble-transport");
const t=new RemoteBleTransport();
const server=http.createServer((req,res)=>{if(!t.handle(req,res)){res.writeHead(404);res.end()}});
(async()=>{
  try{
    await new Promise(r=>server.listen(0,"127.0.0.1",r));
    const url="http://127.0.0.1:"+server.address().port+"/api/connector/poll";
    const id=crypto.randomUUID();
    const poll=async (data={},secret=process.env.VITASIM_CONNECTOR_TOKEN)=> {
      const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+secret},body:JSON.stringify({id,ready:true,connected:{},...data})});
      return {status:r.status,...await r.json()};
    };
    assert.equal((await poll({},"wrong")).status,403);
    assert.equal((await poll()).status,200);
    assert.equal(t.ready,true);
    assert.equal((await poll({id:crypto.randomUUID()})).status,409);
    const scan=t.scan(1);
    const cmd=(await poll()).commands[0];assert.equal(cmd.cmd,"scan");
    const devices=[{name:"VITASIM-POX01",address:"mock-address"}];
    await poll({discovered:devices,results:[{id:cmd.id,ok:true,devices}]});
    assert.deepEqual(await scan,devices);
    const connection=t.connect("pulseox","mock-address");
    const con=(await poll()).commands[0];assert.equal(con.cmd,"connect");
    const connected={pulseox:{address:"mock-address"}};
    await poll({connected,results:[{id:con.id,ok:true}]});
    await connection;assert.deepEqual(t.status().connected,connected);
    const payload={type:"pulseox",hr:82,spo2:98};
    const send=t.send("pulseox",payload);
    const sc=(await poll({connected})).commands[0];assert.deepEqual(sc.payload,payload);
    await poll({connected,results:[{id:sc.id,ok:true}]});await send;
    const pending=t.send("pulseox",payload);
    const rejected=assert.rejects(pending,/offline/);
    t.reset("Connector offline");
    await rejected;assert.equal(t.ready,false);
    console.log("Remote BLE transport test: OK (simulated connector, no hardware)");
  }finally{clearInterval(t.timer);server.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
