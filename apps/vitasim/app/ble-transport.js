"use strict";

const { spawn } = require("child_process");
const path = require("path");
const readline = require("readline");
const EventEmitter = require("events");

class BleTransport extends EventEmitter {
  constructor(options={}) {
    super();
    this.enabled = String(options.enabled ?? process.env.VITASIM_BLE ?? "0") === "1";
    this.python = options.python || process.env.VITASIM_BLE_PYTHON || (process.platform==="win32"?path.join(__dirname,"..",".venv","Scripts","python.exe"):path.join(__dirname,"..",".venv","bin","python3"));
    this.bridge = options.bridge || process.env.VITASIM_BLE_BRIDGE || path.join(__dirname,"..","pi","ble","ble_bridge.py");
    this.proc = null;
    this.ready = false;
    this.error = "";
    this.discovered = [];
    this.connected = {};
    this.pending = new Map();
    this.seq = 1;
    if (this.enabled) this.start();
  }

  start(){
    if(this.proc) return;
    try{
      this.proc=spawn(this.python,[this.bridge],{stdio:["pipe","pipe","pipe"]});
      const rl=readline.createInterface({input:this.proc.stdout});
      rl.on("line",line=>this._onLine(line));
      this.proc.stderr.on("data",d=>{ const msg=String(d).trim(); if(msg){this.error=msg.slice(-500); this.emit("status");} });
      this.proc.on("error",err=>{this.ready=false;this.error=err.message;this.proc=null;this.emit("status");});
      this.proc.on("exit",code=>{this.ready=false; if(code!==0)this.error=`BLE-Bridge beendet (Code ${code})`; this.proc=null;this.emit("status");});
    }catch(err){this.error=err.message;this.ready=false;}
  }

  _onLine(line){
    let msg; try{msg=JSON.parse(line);}catch{return;}
    if(msg.event==="ready"){this.ready=!!msg.ok;this.error=msg.error||"";this.emit("status");return;}
    if(msg.event==="scan"){this.discovered=Array.isArray(msg.devices)?msg.devices:[];this.emit("status");}
    if(msg.event==="connected"&&msg.key){this.connected[msg.key]={address:msg.address,name:msg.name||""};this.emit("status");}
    if(msg.event==="disconnected"&&msg.key){delete this.connected[msg.key];this.emit("status");}
    if(msg.id&&this.pending.has(msg.id)){
      const {resolve,reject,timer}=this.pending.get(msg.id);clearTimeout(timer);this.pending.delete(msg.id);
      msg.ok===false?reject(new Error(msg.error||"BLE-Aktion fehlgeschlagen")):resolve(msg);
    }
  }

  command(cmd,args={},timeout=12000){
    if(!this.enabled) return Promise.reject(new Error("BLE ist nicht aktiviert (VITASIM_BLE=1 fehlt)"));
    if(!this.proc){this.start();return Promise.reject(new Error(this.error||"BLE-Bridge startet noch"));}
    const id=this.seq++;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error("BLE-Zeitüberschreitung"));},timeout);
      this.pending.set(id,{resolve,reject,timer});
      this.proc.stdin.write(JSON.stringify({id,cmd,...args})+"\n");
    });
  }

  async scan(seconds=5){
    const r=await this.command("scan",{seconds},Math.max(12000,seconds*1000+5000));
    this.discovered=Array.isArray(r.devices)?r.devices:this.discovered;
    return this.discovered;
  }
  async connect(key,address){return this.command("connect",{key,address},15000);}
  async disconnect(key){return this.command("disconnect",{key},10000);}
  async send(key,payload){return this.command("send",{key,payload},7000);}
  status(){return {enabled:this.enabled,ready:this.ready,error:this.error,discovered:this.discovered,connected:this.connected};}
}
module.exports={BleTransport};
