"use strict";
const crypto = require("node:crypto");
const { EventEmitter } = require("node:events");
const { json, collectJson } = require("./server/http");
class RemoteBleTransport extends EventEmitter {
  constructor() {
    super();
    this.enabled = true;
    this.secret = process.env.VITASIM_CONNECTOR_TOKEN || "";
    if (this.secret.length < 32) throw Error("VITASIM_CONNECTOR_TOKEN benötigt mindestens 32 Zeichen.");
    this.ready = false; this.error = "Warte auf lokalen Connector";
    this.connected = {}; this.discovered = []; this.pending = new Map();
    this.queue = []; this.lastSeen = 0; this.connectorId = "";
    this.timer = setInterval(() => {
      if (this.lastSeen && Date.now() - this.lastSeen > 30000) this.reset("Connector offline");
    }, 1000);
    this.timer.unref();
  }
  reset(error) {
    this.ready = false; this.error = error; this.connected = {}; this.discovered = [];
    this.lastSeen = 0; this.connectorId = ""; this.queue = [];
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(Error(error)); }
    this.pending.clear(); this.emit("status");
  }
  command(cmd, args={}, timeout=15000) {
    if (!this.ready) return Promise.reject(Error(this.error || "Connector nicht bereit"));
    const id = crypto.randomUUID();
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id); this.queue = this.queue.filter(x => x.id !== id);
        reject(Error("Connector-Zeitüberschreitung"));
      }, timeout);
      this.pending.set(id,{resolve,reject,timer});
      this.queue.push({id,cmd,...args});
    });
  }
  scan(seconds=5) { return this.command("scan",{seconds: Math.max(1,Math.min(15,seconds))},30000).then(r=>r.devices||[]); }
  connect(key,address) { return this.command("connect",{key,address},25000); }
  disconnect(key) { return this.command("disconnect",{key},15000); }
  send(key,payload) { return this.command("send",{key,payload},15000); }
  status() { return {enabled:true,ready:this.ready,error:this.error,connected:this.connected,discovered:this.discovered}; }
  handle(req,res) {
    if (req.url !== "/api/connector/poll") return false;
    const auth = Buffer.from(req.headers.authorization || "");
    const expected = Buffer.from("Bearer "+this.secret);
    if (req.method !== "POST" || auth.length!==expected.length || !crypto.timingSafeEqual(auth,expected)) {
      json(res,403,{ok:false,error:"Connector nicht autorisiert"}); return true;
    }
    collectJson(req,65536,(err,data)=>{
      if(err || !data || typeof data.id!=="string" || !/^[a-f0-9-]{36}$/.test(data.id)) return json(res,400,{ok:false});
      if(this.connectorId && this.connectorId!==data.id) return json(res,409,{ok:false,error:"Anderer Connector aktiv"});
      this.connectorId=data.id; this.lastSeen=Date.now(); this.ready=data.ready===true; this.error=String(data.error||"").slice(0,500);
      this.connected = data.connected && typeof data.connected==="object" ? data.connected : {};
      this.discovered = Array.isArray(data.discovered) ? data.discovered.slice(0,100) : [];
      for(const result of (Array.isArray(data.results)?data.results:[])){
        const p=this.pending.get(result.id); if(!p)continue;
        clearTimeout(p.timer); this.pending.delete(result.id);
        result.ok===true?p.resolve(result):p.reject(Error(result.error||"BLE-Aktion fehlgeschlagen"));
      }
      this.emit("status");
      const commands=this.ready?this.queue.splice(0,1):[];
      json(res,200,{ok:true,commands});
    });
    return true;
  }
}
module.exports={RemoteBleTransport};
