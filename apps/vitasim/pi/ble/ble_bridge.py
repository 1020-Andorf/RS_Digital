#!/usr/bin/env python3
import asyncio, json, sys
try:
    from bleak import BleakScanner, BleakClient
    BLEAK_OK=True; BLEAK_ERROR=""
except Exception as e:
    BLEAK_OK=False; BLEAK_ERROR=str(e)

SERVICE_UUID="7e570001-7a6d-4e66-9c8a-564954415349"
WRITE_UUID  ="7e570002-7a6d-4e66-9c8a-564954415349"
clients={}

def emit(obj):
    print(json.dumps(obj,ensure_ascii=False),flush=True)

def field(value):
    # NA means: value is intentionally not released to the participant yet.
    if value is None: return "NA"
    try: return str(int(round(float(value))))
    except Exception: return "NA"

def field_decimal(value, digits=1):
    if value is None: return "NA"
    try: return f"{float(value):.{digits}f}"
    except Exception: return "NA"

def wire(payload):
    t=payload.get("type","")
    if t=="pulseox": return f"V1|POX|{field(payload.get('spo2'))}|{field(payload.get('hr'))}|SIM\n".encode()
    if t=="glucose": return f"V1|BZ|{field(payload.get('glucose'))}|SIM\n".encode()
    if t=="bloodpressure": return f"V1|RR|{field(payload.get('systolic'))}|{field(payload.get('diastolic'))}|SIM\n".encode()
    if t=="thermometer": return f"V1|TEMP|{field_decimal(payload.get('temp'),1)}|SIM\n".encode()
    return (json.dumps(payload,separators=(",",":"))+"\n").encode()

async def handle(msg):
    ident=msg.get("id")
    if not BLEAK_OK:
        emit({"id":ident,"ok":False,"error":"Bleak nicht verfügbar: "+BLEAK_ERROR}); return
    cmd=msg.get("cmd")
    try:
        if cmd=="scan":
            sec=max(1,min(15,float(msg.get("seconds",5))))
            found=await BleakScanner.discover(timeout=sec,return_adv=True)
            devices=[]
            for address,item in found.items():
                dev,adv=item
                name=adv.local_name or dev.name or ""
                if name.upper().startswith("VITASIM-"):
                    devices.append({"address":address,"name":name,"rssi":getattr(adv,"rssi",None),"serviceUuids":list(adv.service_uuids or [])})
            emit({"event":"scan","devices":devices});emit({"id":ident,"ok":True,"devices":devices});return
        if cmd=="connect":
            key=str(msg.get("key",""));address=str(msg.get("address",""))
            if key in clients:
                try: await clients[key].disconnect()
                except: pass
            c=BleakClient(address);await c.connect(timeout=12);clients[key]=c
            emit({"event":"connected","key":key,"address":address});emit({"id":ident,"ok":True,"key":key,"address":address});return
        if cmd=="disconnect":
            key=str(msg.get("key",""));c=clients.pop(key,None)
            if c: await c.disconnect()
            emit({"event":"disconnected","key":key});emit({"id":ident,"ok":True});return
        if cmd=="send":
            key=str(msg.get("key",""));c=clients.get(key)
            if not c or not c.is_connected: raise RuntimeError("Gerät nicht verbunden")
            data=wire(msg.get("payload") or {})
            await c.write_gatt_char(WRITE_UUID,data,response=True)
            emit({"id":ident,"ok":True});return
        emit({"id":ident,"ok":False,"error":"Unbekannter Befehl"})
    except Exception as e:
        emit({"id":ident,"ok":False,"error":str(e)})

async def main():
    emit({"event":"ready","ok":BLEAK_OK,"error":BLEAK_ERROR})
    loop=asyncio.get_running_loop()
    while True:
        line=await loop.run_in_executor(None,sys.stdin.readline)
        if not line: break
        try: msg=json.loads(line)
        except Exception: continue
        await handle(msg)
    for c in list(clients.values()):
        try: await c.disconnect()
        except: pass

if __name__=="__main__": asyncio.run(main())
