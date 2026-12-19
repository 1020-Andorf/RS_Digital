"use strict";
const { BleTransport } = require("./ble-transport");

function moduleVisible(state,key){
  return !!(state && state.monitorModules && state.monitorModules[key]);
}
function roundedOrNull(value,visible){
  return visible ? Math.round(Number(value)||0) : null;
}
function decimalOrNull(value,visible,digits=1){
  if(!visible) return null;
  const n=Number(value);
  return Number.isFinite(n) ? Number(n.toFixed(digits)) : null;
}

const DEVICE_DEFINITIONS = {
  pulseox:{
    type:"pulseox",name:"Pulsoximeter",defaultId:"POX01",prefixes:["VITASIM-POX","VITASIM-PULSEOX"],
    mapState:s=>{
      const spo2Visible=moduleVisible(s,"spo2");
      const hrVisible=moduleVisible(s,"hr");
      return {protocol:1,type:"pulseox",spo2:roundedOrNull(s.spo2,spo2Visible),hr:roundedOrNull(s.hr,hrVisible),visible:{spo2:spo2Visible,hr:hrVisible},simulation:true};
    }
  },
  glucose:{
    type:"glucose",name:"BZ-Gerät",defaultId:"BZ01",prefixes:["VITASIM-BZ","VITASIM-GLUCOSE"],
    mapState:s=>{
      const visible=moduleVisible(s,"glucose");
      return {protocol:1,type:"glucose",glucose:roundedOrNull(s.glucose,visible),visible:{glucose:visible},unit:"mg/dL",simulation:true};
    }
  },
  bloodpressure:{
    type:"bloodpressure",name:"RR-Messgerät",defaultId:"RR01",prefixes:["VITASIM-RR","VITASIM-NIBP","VITASIM-BP"],
    mapState:s=>{
      const visible=moduleVisible(s,"nibp");
      return {protocol:1,type:"bloodpressure",systolic:roundedOrNull(s.systolic,visible),diastolic:roundedOrNull(s.diastolic,visible),visible:{nibp:visible},unit:"mmHg",simulation:true};
    }
  },
  thermometer:{
    type:"thermometer",name:"Fieberthermometer",defaultId:"TEMP01",prefixes:["VITASIM-TEMP","VITASIM-THERMO"],
    mapState:s=>{
      const visible=moduleVisible(s,"temp");
      return {protocol:1,type:"thermometer",temp:decimalOrNull(s.temp,visible,1),visible:{temp:visible},unit:"°C",simulation:true};
    }
  }
};

class DeviceManager {
  constructor(){
    this.lastState={};
    this.ble=process.env.VITASIM_BLE_MODE==="remote"?new (require("./remote-ble-transport").RemoteBleTransport)():new BleTransport();
    this.transport=this.ble.enabled?"hybrid":"mock";
    this.bleMinIntervalMs=250;
    this.bleSendState={};
    this.devices=Object.fromEntries(Object.entries(DEVICE_DEFINITIONS).map(([key,def])=>[key,{key,type:def.type,name:def.name,id:def.defaultId,connected:false,transport:"mock",address:"",lastPayload:null,lastUpdate:0,error:""}]));
    this.ble.on("status",()=>this.reconcileBleStatus());
  }
  reconcileBleStatus(){
    const st=this.ble.status();
    for(const [key,d] of Object.entries(this.devices)){
      if(d.transport!=="ble")continue;
      const c=st.connected[key];
      if(c){d.connected=true;d.address=c.address||d.address;d.error="";}
      else if(d.connected){d.connected=false;}
    }
  }
  list(){
    const bs=this.ble.status();
    return {protocolVersion:1,transport:this.transport,transportLabel:bs.ready?"BLE-Schnittstelle bereit":(bs.enabled?"BLE wird vorbereitet":"Testmodus (Mock)"),bleEnabled:bs.enabled,bleReady:bs.ready,bleError:bs.error||"",discovered:bs.discovered||[],devices:Object.values(this.devices).map(d=>({...d})),note:(bs.ready?"BLE läuft auf dem VitaSim-Host. Testgeräte bleiben parallel verfügbar.":(bs.enabled?"BLE ist aktiviert, aber noch nicht bereit. Prüfe Bluetooth und die Bleak-Installation.":"Mock-Testmodus aktiv. Lokales BLE wird mit VITASIM_BLE=1 aktiviert."))+" Werte werden an Teilnehmergeräte nur übertragen, wenn das entsprechende Monitor-Häkchen freigegeben ist."};
  }
  connectMock(key){const d=this.devices[key];if(!d)throw new Error("Unbekannter Gerätetyp");d.connected=true;d.transport="mock";d.address="";d.error="";this.syncOne(key,this.lastState);return {...d};}
  async scanBle(seconds=5){return this.ble.scan(seconds);}
  async connectBle(key,address){
    const d=this.devices[key];if(!d)throw new Error("Unbekannter Gerätetyp");if(!address)throw new Error("BLE-Adresse fehlt");
    await this.ble.connect(key,address);delete this.bleSendState[key];d.connected=true;d.transport="ble";d.address=address;d.error="";this.syncOne(key,this.lastState);return {...d};
  }
  async disconnect(key){
    const d=this.devices[key];if(!d)throw new Error("Unbekannter Gerätetyp");
    if(d.transport==="ble"&&this.ble.enabled){try{await this.ble.disconnect(key);}catch(err){d.error=err.message;}}
    d.connected=false;d.lastUpdate=Date.now();d.error="";return {...d};
  }
  syncFromState(state){this.lastState=state||{};for(const key of Object.keys(this.devices))this.syncOne(key,this.lastState);}
  syncOne(key,state){
    const d=this.devices[key],def=DEVICE_DEFINITIONS[key];if(!d||!def||!d.connected)return;
    d.lastPayload=def.mapState(state||{});d.lastUpdate=Date.now();
    if(d.transport==="ble")this.queueBleSend(key,d.lastPayload);
  }
  queueBleSend(key,payload){
    const slot=this.bleSendState[key]||(this.bleSendState[key]={lastSent:"",pending:null,inFlight:false,timer:null,lastAt:0});
    const serialized=JSON.stringify(payload);
    if(serialized===slot.lastSent&&!slot.pending)return;
    slot.pending={payload,serialized};
    const run=()=>{
      if(slot.inFlight||!slot.pending)return;
      const wait=Math.max(0,this.bleMinIntervalMs-(Date.now()-slot.lastAt));
      if(wait>0){if(!slot.timer)slot.timer=setTimeout(()=>{slot.timer=null;run();},wait);return;}
      const item=slot.pending;slot.pending=null;slot.inFlight=true;slot.lastAt=Date.now();
      this.ble.send(key,item.payload).then(()=>{slot.lastSent=item.serialized;const d=this.devices[key];if(d)d.error="";}).catch(err=>{const d=this.devices[key];if(d)d.error=err.message;}).finally(()=>{slot.inFlight=false;if(slot.pending)run();});
    };
    run();
  }
}
module.exports={DeviceManager,DEVICE_DEFINITIONS};
