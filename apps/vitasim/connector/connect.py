"""VitaSim remote connector, training devices only. Run on a PC near the ESP32s."""
import asyncio, json, os, sys, uuid, urllib.request, urllib.error, urllib.parse
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"pi"/"ble"))
import ble_bridge as bridge

server=os.environ.get("VITASIM_SERVER","http://127.0.0.1:3000").rstrip("/")
token=os.environ.get("VITASIM_CONNECTOR_TOKEN","")
parsed=urllib.parse.urlparse(server)
if (parsed.scheme!="https" and not(parsed.scheme=="http" and parsed.hostname in ("127.0.0.1","localhost"))) or parsed.username or parsed.password or parsed.query or parsed.fragment:
    sys.exit("HTTPS erforderlich (außer localhost).")
if len(token)<32: sys.exit("Connector-Token mit mindestens 32 Zeichen erforderlich.")
if not bridge.BLEAK_OK: sys.exit("BLEAK fehlt: "+bridge.BLEAK_ERROR)

ident=str(uuid.uuid4())
results=[]; discovered=[]; addresses={}
def receive(m):
    global discovered
    if m.get("event")=="scan": discovered=m.get("devices",[])
    if m.get("event")=="connected": addresses[m["key"]]=m.get("address","")
    if m.get("event")=="disconnected": addresses.pop(m["key"],None)
    if m.get("id"): results.append(m)
bridge.emit=receive

def poll(body):
    req=urllib.request.Request(server+"/api/connector/poll",data=json.dumps(body).encode(),headers={"Content-Type":"application/json","Authorization":"Bearer "+token},method="POST")
    # Never follow a redirect with the bearer token.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*a,**kw): return None
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=8) as r:
        return json.load(r)

async def main():
    online=False
    try:
        while True:
            try:
                status={k:{"address":addresses.get(k,"")} for k,c in bridge.clients.items() if c.is_connected}
                response=await asyncio.to_thread(poll,{"id":ident,"ready":True,"connected":status,"discovered":discovered,"results":results})
                results.clear()
                if not online: print("VitaSim verbunden",flush=True);online=True
                for c in response.get("commands",[]):
                    await bridge.handle(c)
                await asyncio.sleep(.2)
            except (OSError,ValueError) as e:
                if online: print("Serververbindung verloren – BLE wird getrennt",flush=True)
                online=False
                for c in list(bridge.clients.values()):
                    try: await c.disconnect()
                    except Exception: pass
                bridge.clients.clear(); addresses.clear(); results.clear()
                print(str(e),flush=True);await asyncio.sleep(2)
    finally:
        for c in list(bridge.clients.values()):
            try: await c.disconnect()
            except Exception: pass
if __name__=="__main__":
    try: asyncio.run(main())
    except KeyboardInterrupt: pass
