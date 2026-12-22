# STUN server (tools/stun-server.py): correct replies checked with an independent STUN library (aioice), bad packets ignored,
# per-address rate limit, and a real Chrome contacting it. Run from the shtf-os repo root. Needs: pip install aioice playwright; google-chrome
import asyncio, pathlib, re, socket, subprocess, sys, time, importlib.util
ROOT = pathlib.Path(__file__).resolve().parent.parent
OK = []; BAD = []
def chk(n, c, x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ') + n + (' ' + str(x)[:400] if x and not c else ''))
spec = importlib.util.spec_from_file_location('stunsrv', ROOT / 'tools/stun-server.py'); S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
from aioice import stun
PORT = 34780
def ask(data, port=PORT, wait=0.4, host='127.0.0.1', fam=socket.AF_INET):
    s = socket.socket(fam, socket.SOCK_DGRAM); s.settimeout(wait); s.bind((host, 0)); me = s.getsockname()
    s.sendto(data, (host, port))
    try: r = s.recvfrom(2048)[0]
    except socket.timeout: r = None
    s.close(); return r, me
def request(): return bytes(stun.Message(message_method=stun.Method.BINDING, message_class=stun.Class.REQUEST))

srv = subprocess.Popen([sys.executable, str(ROOT / 'tools/stun-server.py'), '--bind', '127.0.0.1', '--port', str(PORT), '--report', '1'], stdout=subprocess.PIPE, text=True)
time.sleep(1)
try:
    # a normal request: the reply must parse in an independent implementation and carry our address and port
    r, me = ask(request()); m = stun.parse_message(r)
    chk('reply is a Binding success', m.message_method == stun.Method.BINDING and m.message_class == stun.Class.RESPONSE)
    chk('reply carries our address and port (XOR-MAPPED-ADDRESS)', m.attributes.get('XOR-MAPPED-ADDRESS') == me, (m.attributes, me))
    req = request(); r, _ = ask(req); chk('reply echoes the transaction id', r[8:20] == req[8:20])
    # things that must get no reply
    chk('garbage is ignored', ask(b'hello')[0] is None)
    chk('empty packet is ignored', ask(b'')[0] is None)
    bad = bytearray(request()); bad[4] ^= 1; chk('wrong magic cookie is ignored', ask(bytes(bad))[0] is None)
    bad = bytearray(request()); bad[3] = 4; chk('length that does not match is ignored', ask(bytes(bad))[0] is None)
    bad = bytearray(request()); bad[1] = 0x02; chk('other STUN methods are ignored', ask(bytes(bad))[0] is None)
    bad = bytearray(request()); bad[0] |= 0x80; chk('non-STUN first bits are ignored', ask(bytes(bad))[0] is None)
    chk('a response sent to the server is ignored', ask(bytes(stun.Message(message_method=stun.Method.BINDING, message_class=stun.Class.RESPONSE)))[0] is None)
    chk('reply is small (no amplification)', len(S.build_response(request(), ('1.2.3.4', 5))) <= 32)
    # IPv6 and mapped-IPv4 forms
    a = S.build_response(request(), ('2001:db8::1', 4000)); m = stun.parse_message(a)
    chk('IPv6 address is mapped correctly', m.attributes['XOR-MAPPED-ADDRESS'] == ('2001:db8::1', 4000), m.attributes)
    a = S.build_response(request(), ('::ffff:9.8.7.6', 4001)); m = stun.parse_message(a)
    chk('IPv4-mapped IPv6 is reported as IPv4', m.attributes['XOR-MAPPED-ADDRESS'] == ('9.8.7.6', 4001), m.attributes)
    # rate limit: one address cannot flood
    got = 0; s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.settimeout(0.05); s.bind(('127.0.0.2', 0))
    for _ in range(200): s.sendto(request(), ('127.0.0.1', PORT))
    time.sleep(0.5)
    try:
        while True: s.recvfrom(2048); got += 1
    except socket.timeout: pass
    chk('a burst of 200 requests gets only the burst allowance back', 10 <= got <= 40, got)
    L = S.Limiter(); chk('limiter refills over time', all(L.allow('a', 0) for _ in range(20)) and not L.allow('a', 0) and L.allow('a', 1.0))
    pass
finally:
    srv.terminate(); out = srv.communicate(timeout=5)[0]
served = [int(x) for x in re.findall(r'served (\d+)', out)]
chk('server started and reports counts', 'listening on UDP 127.0.0.1:%d' % PORT in out and served, out[:300])
chk('the report prints counts only, no addresses', not re.search(r'\d+\.\d+\.\d+\.\d+', out.split('\n', 1)[1] if '\n' in out else ''), out)
# a real Chrome, against a fresh server so nothing else can be counted
from playwright.async_api import async_playwright
async def chrome():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns'])
        pg = await b.new_page(); await pg.goto('about:blank')
        await pg.evaluate("""(async()=>{const pc=new RTCPeerConnection({iceServers:[{urls:'stun:127.0.0.1:34781'}]});pc.createDataChannel('x');
          await pc.setLocalDescription(await pc.createOffer()); await new Promise(r=>{pc.onicegatheringstatechange=()=>pc.iceGatheringState==='complete'&&r();setTimeout(r,6000)});})()""")
        await b.close()
srv2 = subprocess.Popen([sys.executable, str(ROOT / 'tools/stun-server.py'), '--bind', '127.0.0.1', '--port', '34781', '--report', '1'], stdout=subprocess.PIPE, text=True); time.sleep(1)
try: asyncio.run(chrome()); time.sleep(1.5)
finally: srv2.terminate(); out2 = srv2.communicate(timeout=5)[0]
served2 = [int(x) for x in re.findall(r'served (\d+)', out2)]
chk('a real Chrome asked the server for its address', served2 and max(served2) >= 1, out2)
print('\n%d passed, %d failed' % (len(OK), len(BAD))); sys.exit(1 if BAD else 0)
