"""Cloud/BLE concurrency, monotonic latest-state handling and HTTPS fallback."""
import asyncio
import json
from pathlib import Path
import sys
import threading
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0,str(Path(__file__).parent.parent/"connector"))
import room_feed as feed

def snap(n, at=None):
    return {"audience":"ble","version":n,"at":n if at is None else at,"phase":"running","values":{"hr":n},"transitions":{}}

class Writer:
    def __init__(self,name,delay=0):
        self.name=name
        self.last=None
        self.sent=[]
        self.delay=delay
    async def send(self,data):
        if data==self.last:return False
        await asyncio.sleep(self.delay)
        self.last=data
        self.sent.append(data["hr"])
        return True

def identity_wire(data):return data
def values(state,dt):return state["values"]

class FeedTests(unittest.IsolatedAsyncioTestCase):
    async def test_old_socket_state_cannot_overwrite_http(self):
        latest=feed.LatestRoom()
        self.assertTrue(latest.accept(snap(5,100),"HTTPS"))
        self.assertFalse(latest.accept(snap(4,200),"WebSocket"))
        self.assertFalse(latest.accept(snap(5,90),"WebSocket"))
        self.assertTrue(latest.accept(snap(6,110),"WebSocket"))
        self.assertEqual(latest.snapshot["version"],6)
        with self.assertRaises(PermissionError):latest.accept({**snap(7),"audience":"control"},"HTTPS")

    async def test_http_fallback_when_socket_stalls(self):
        stop=threading.Event()
        writer=Writer("POX")
        states=iter([snap(10),snap(20),snap(30)])
        class Socket:
            async def __aenter__(self):return self
            async def __aexit__(self,*exc):return False
            async def recv(self):await asyncio.sleep(100)
        def read(*args):return next(states,snap(30))
        with patch.object(feed,"POLL_SECONDS",.06),patch.object(feed,"WRITE_TICK",.01):
            task=asyncio.create_task(feed.run_live("https://test","1","cookie",time.monotonic()+2,stop,{"pulse":writer},{"pulse":["hr"]},identity_wire,values,lambda *a,**k:Socket(),lambda *a:None,read_state=read))
            await asyncio.sleep(.36)
            stop.set()
            await task
        self.assertEqual(writer.sent,[10,20,30])

    async def test_slow_device_does_not_block_other_or_queue_old_states(self):
        slow,fast=Writer("slow",.22),Writer("fast")
        stop=threading.Event()
        class Socket:
            version=0
            async def __aenter__(self):return self
            async def __aexit__(self,*exc):return False
            async def recv(self):
                await asyncio.sleep(.025)
                self.version+=1
                return json.dumps({"type":"state","data":snap(self.version)})
        with patch.object(feed,"POLL_SECONDS",.1),patch.object(feed,"WRITE_TICK",.01):
            task=asyncio.create_task(feed.run_live("https://test","1","cookie",time.monotonic()+2,stop,{"slow":slow,"fast":fast},{"slow":["hr"],"fast":["hr"]},identity_wire,values,lambda *a,**k:Socket(),lambda *a:None,read_state=lambda *a:snap(0)))
            await asyncio.sleep(.65)
            stop.set()
            await task
        self.assertGreater(len(fast.sent),10)
        self.assertGreaterEqual(len(slow.sent),2)
        self.assertGreater(slow.sent[1]-slow.sent[0],3)
        self.assertGreater(fast.sent[-1],20)

    async def test_state_request_does_not_redirect_or_send_code(self):
        import io
        with patch.object(feed.urllib.request,"build_opener") as opener:
            opener.return_value.open.return_value=io.BytesIO(json.dumps(snap(1)).encode())
            self.assertEqual(feed.read_room_state("https://test","2","room_cookie"),snap(1))
            req=opener.return_value.open.call_args.args[0]
            self.assertEqual(req.full_url,"https://test/api/room/2/state")
            self.assertEqual(req.get_header("Cookie"),"room_cookie")
            self.assertIsNone(req.data)
            self.assertIsNone(feed.NoRedirect().redirect_request(None,None,None,None,None,None))
            opener.return_value.open.side_effect=HTTPError("https://test",403,"Forbidden",{},None)
            with self.assertRaises(PermissionError):feed.read_room_state("https://test","2","room_cookie")
