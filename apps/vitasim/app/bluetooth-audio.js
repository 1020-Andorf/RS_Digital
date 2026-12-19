"use strict";
const fs=require("fs");
const path=require("path");
const {execFile,spawn}=require("child_process");
const {promisify}=require("util");
const execFileAsync=promisify(execFile);

class BluetoothAudioManager{
  constructor({soundsDir}={}){this.soundsDir=soundsDir||"";this.lastScan=[];this.player=null;this.lastError="";this.connectedAddress="";}
  async run(args,timeout=15000){
    try{const {stdout="",stderr=""}=await execFileAsync("bluetoothctl",args,{timeout,maxBuffer:1024*1024});return {ok:true,stdout:String(stdout),stderr:String(stderr)}}
    catch(e){this.lastError=String(e.stderr||e.message||e);return {ok:false,stdout:String(e.stdout||""),stderr:this.lastError}}
  }
  async info(address){const r=await this.run(["info",address],5000);const t=r.stdout;const name=((t.match(/Name:\s*(.+)/)||[])[1]||"").trim();const alias=((t.match(/Alias:\s*(.+)/)||[])[1]||"").trim();return {address,name,alias,paired:/Paired:\s*yes/i.test(t),trusted:/Trusted:\s*yes/i.test(t),connected:/Connected:\s*yes/i.test(t)};}
  async list(){
    const cmd=await this.run(["devices"],5000);const rows=[];for(const line of cmd.stdout.split(/\r?\n/)){const m=line.match(/^Device\s+([0-9A-F:]{17})\s+(.+)$/i);if(m)rows.push({address:m[1].toUpperCase(),name:m[2].trim()});}
    const merged=new Map([...this.lastScan,...rows].map(x=>[x.address,x]));const devices=[];for(const d of merged.values()){const inf=await this.info(d.address);if(inf.connected)this.connectedAddress=inf.address||d.address;const friendly=[inf.alias,inf.name,d.name,d.alias].map(x=>String(x||'').trim()).find(x=>x&&!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i.test(x))||d.address;devices.push({...d,...inf,name:friendly,alias:inf.alias||d.alias||friendly});}
    return {ok:true,available:cmd.ok,devices,lastError:this.lastError,playerAvailable:!!this.findPlayer()};
  }
  async scan(seconds=8){
    const r=await this.run(["--timeout",String(Math.max(4,Math.min(20,Number(seconds)||8))),"scan","on"],(Number(seconds)||8)*1000+5000);const found=[];for(const line of (r.stdout+"\n"+r.stderr).split(/\r?\n/)){const m=line.match(/(?:NEW\s+)?Device\s+([0-9A-F:]{17})\s+(.+)$/i);if(m&&!found.some(x=>x.address===m[1].toUpperCase()))found.push({address:m[1].toUpperCase(),name:m[2].trim()});}this.lastScan=found;return this.list();
  }
  async connect(address){address=String(address||"").toUpperCase();if(!/^[0-9A-F:]{17}$/.test(address))throw new Error("Ungültige Bluetooth-Adresse.");await this.run(["trust",address],5000);let inf=await this.info(address);if(!inf.paired)await this.run(["--timeout","20","pair",address],25000);const c=await this.run(["connect",address],12000);inf=await this.info(address);if(!inf.connected&&!c.ok)throw new Error(c.stderr||"Bluetooth-Verbindung fehlgeschlagen.");if(inf.connected)this.connectedAddress=address;return inf;}
  async disconnect(address){const target=String(address||"");const r=await this.run(["disconnect",target],8000);if(!r.ok)throw new Error(r.stderr||"Trennen fehlgeschlagen.");if(this.connectedAddress===target.toUpperCase())this.connectedAddress="";return this.info(address);}
  commandExists(cmd){try{require("child_process").execFileSync("which",[cmd],{stdio:"ignore"});return true}catch{return false;}}
  findPlayer(){if(this.commandExists("pw-play"))return "pw-play";if(this.commandExists("paplay"))return "paplay";if(this.commandExists("ffmpeg")&&this.commandExists("aplay"))return "ffmpeg+aplay";if(this.commandExists("aplay"))return "aplay";return "";}
  stop(){if(this.player){try{this.player.kill("SIGTERM")}catch{}this.player=null;}}
  playUrl(src){
    const raw=String(src||"");if(!this.connectedAddress)throw new Error("Keine Bluetooth-Soundbox am Pi verbunden.");if(!raw.startsWith("/case-sounds/"))throw new Error("Nur Fallsounds dürfen an Bluetooth-Audio ausgegeben werden.");const name=path.basename(decodeURIComponent(raw.slice("/case-sounds/".length)));const file=path.join(this.soundsDir,name);if(!fs.existsSync(file))throw new Error("Sounddatei nicht gefunden.");const player=this.findPlayer();if(!player)throw new Error("Kein Audio-Player (pw-play/paplay/aplay) auf dem Pi verfügbar.");this.stop();
    if(player==="ffmpeg+aplay"&&this.commandExists("bluealsa")){const script='ffmpeg -v error -i "$1" -f wav - | aplay -q -D "bluealsa:DEV=$2,PROFILE=a2dp"';this.player=spawn("bash",["-lc",script,"_",file,this.connectedAddress],{stdio:"ignore",detached:false});}
    else if(player==="ffmpeg+aplay"){const script='ffmpeg -v error -i "$1" -f wav - | aplay -q';this.player=spawn("bash",["-lc",script,"_",file],{stdio:"ignore",detached:false});}
    else this.player=spawn(player,[file],{stdio:"ignore",detached:false});
    this.player.on("exit",()=>{this.player=null});return {ok:true,player,file:name,address:this.connectedAddress};
  }
}
module.exports={BluetoothAudioManager};
