# Messenger direct link: two browsers connect with two pasted codes (no server), verify the channel, and message live.
# Run from the shtf-os repo root after: node build.mjs --test     Needs: playwright, google-chrome
import asyncio, pathlib, re, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'dist/shtf-os.test.html')
OK = []; BAD = []
def chk(n, c, x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ') + n + (' ' + str(x)[:600] if x and not c else ''))
INIT = "window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;"
PW = 'correct horse battery staple'; W = '.win:has(.mg-split)'
async def person(b, name, init=''):
    ctx = await b.new_context(viewport={'width': 1300, 'height': 860}); pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'accounts.google' not in m.text else None)
    await pg.add_init_script(INIT + init); await pg.goto(URL); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
    await pg.evaluate('__K.vault.create(%r)' % PW); await pg.evaluate('__K.launch("messenger")')
    await pg.wait_for_selector(W + ' input[placeholder^="Your name"]'); await pg.fill(W + ' input[placeholder^="Your name"]', name)
    await pg.click(W + ' button:text-is("Create my identity")'); await pg.wait_for_selector('.mg-me'); return pg, errs
async def close_dlg(pg, label):
    await pg.click('.dlg button:text-is("%s")' % label); await pg.wait_for_selector('.dlg', state='detached')
async def my_code(pg):
    await pg.click('.mg-me'); await pg.wait_for_selector('.dlg textarea'); c = await pg.input_value('.dlg textarea'); await close_dlg(pg, 'OK'); return c
async def befriend(pg, code):
    await pg.click(W + ' button:text-is("Add contact")'); await pg.wait_for_selector('.dlg textarea'); await pg.fill('.dlg textarea', code)
    await pg.click('.dlg button:text-is("Next")'); await pg.wait_for_selector('.dlg .mg-fp'); await pg.check('.dlg input[type=checkbox]'); await close_dlg(pg, 'Add contact')
async def paste_receive(pg, text):
    await pg.click(W + ' button:text-is("Receive")'); await pg.wait_for_selector('.dlg textarea'); await pg.fill('.dlg textarea', text); await pg.click('.dlg button:text-is("Process")')
async def start_connect(pg):
    await pg.click(W + ' button:text-is("Connect")'); await pg.wait_for_selector('.dlg button:has-text("starting it")'); await pg.click('.dlg button:has-text("starting it")')
    await pg.wait_for_selector('.dlg textarea[readonly]', timeout=15000)
async def answer_via_dialog(pg, code, who):
    await pg.click(W + ' button:text-is("Connect")'); await pg.wait_for_selector('.dlg button:has-text("was sent a code")'); await pg.click('.dlg button:has-text("was sent a code")')
    await pg.wait_for_selector('.dlg textarea'); await pg.fill('.dlg textarea', code); await pg.click('.dlg button:text-is("Next")')
async def text_appears(pg, text, t=20):
    for _ in range(t * 5):
        if await pg.evaluate('document.body.innerText.includes(%r)' % text): return True
        await asyncio.sleep(0.2)
    raise TimeoutError(text)
async def until(pg, sel, t=20000): await pg.wait_for_selector(sel, timeout=t)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns'])
        A, ea = await person(b, 'Alice'); B, eb = await person(b, 'Bob')
        acode, bcode = await my_code(A), await my_code(B)
        await befriend(B, acode); await befriend(A, bcode)
        await B.click('.mg-list .pi:has-text("Alice")'); await A.click('.mg-list .pi:has-text("Bob")')
        # a message written before any link exists stays queued
        await B.fill(W + ' .mg-compose textarea', 'written before the link'); await B.click(W + ' .mg-compose button:text-is("Seal")')
        await B.wait_for_selector('.dlg textarea'); await close_dlg(B, 'Not yet')
        chk('before connecting the button says Seal', await B.locator(W + ' .mg-compose button:text-is("Seal")').count() == 1)
        # Bob starts a connection
        await start_connect(B)
        offer = await B.input_value('.dlg textarea[readonly]'); chk('offer code has the right prefix and is compact', offer.startswith('SHTFOFFER1:') and len(offer) < 3000, len(offer))
        chk('offer code does not contain the plain SDP', 'v=0' not in offer and 'a=fingerprint' not in offer)
        # Alice answers
        await paste_receive(A, offer); await A.wait_for_selector('.dlg:has-text("wants to connect directly")')
        chk('Alice is warned that connecting shows her network address', 'network address' in await A.inner_text('.dlg'))
        await close_dlg(A, 'Connect'); await A.wait_for_selector('.dlg textarea[readonly]', timeout=15000)
        answer = await A.input_value('.dlg textarea[readonly]'); chk('answer code has the right prefix', answer.startswith('SHTFANSWER1:'))
        # garbage and altered codes are refused by Bob's dialog
        await B.fill('.dlg textarea:not([readonly])', 'SHTFANSWER1:' + answer[12:-8] + 'AAAAAAAA'); await B.click('.dlg button:text-is("Connect")')
        await B.wait_for_selector('.dlg:has-text("damaged"), .dlg:has-text("not valid")', timeout=8000)
        chk('an altered answer code is refused', True); await close_dlg(B, 'OK')
        chk('after a refused answer Bob has no half-open link', await B.locator(W + ' button:text-is("Connect")').count() == 1)
        await close_dlg(A, 'Cancel the link')
        # the mistakes seen in real use: the wrong kind of code in the wrong box
        await start_connect(B); await B.fill('.dlg textarea:not([readonly])', offer); await B.click('.dlg button:text-is("Connect")')
        await B.wait_for_selector('.dlg:has-text("OFFER code")', timeout=8000); chk('pasting an offer where the answer belongs says so', 'ANSWER code' in await B.inner_text('.dlg')); await close_dlg(B, 'OK')
        await start_connect(B); offer = await B.input_value('.dlg textarea[readonly]'); await close_dlg(B, 'Cancel')
        await paste_receive(B, offer); await B.wait_for_selector('.dlg:has-text("made on this computer")', timeout=8000)
        chk('pasting your own offer into your own window says so', True); await close_dlg(B, 'OK'); await close_dlg(B, 'Cancel') if await B.locator('.dlg').count() else None
        await answer_via_dialog(A, 'SHTFANSWER1:AAAA', 'Bob'); await A.wait_for_selector('.dlg:has-text("ANSWER code")', timeout=8000)
        chk('an answer code in the offer box says to use the offer', 'OFFER code' in await A.inner_text('.dlg')); await close_dlg(A, 'OK')
        await answer_via_dialog(A, 'not a code', 'Bob'); await A.wait_for_selector('.dlg:has-text("No connection code found")', timeout=8000); await close_dlg(A, 'OK')
        # start again properly, and Alice answers through the Connect chooser
        await start_connect(B); offer = await B.input_value('.dlg textarea[readonly]')
        await answer_via_dialog(A, offer, 'Bob'); await A.wait_for_selector('.dlg:has-text("wants to connect directly")'); await close_dlg(A, 'Connect'); await A.wait_for_selector('.dlg textarea[readonly]', timeout=15000); answer = await A.input_value('.dlg textarea[readonly]')
        await B.fill('.dlg textarea:not([readonly])', answer); await B.click('.dlg button:text-is("Connect")'); await B.wait_for_selector('.dlg', state='detached')
        await close_dlg(A, 'Done')
        await until(B, W + ' :text("Direct link, verified")'); await until(A, W + ' :text("Direct link, verified")')
        chk('both sides show a verified direct link', True)
        chk('the contact list marks the live link', '●' in await B.inner_text('.mg-list'))
        # the message queued earlier went across by itself, and was acknowledged by itself
        await until(A, W + ' .mg-b.i:has-text("written before the link")'); chk('queued message arrived when the link came up', True)
        await until(B, W + ' .mg-b.o small:has-text("delivered")'); chk('and was acknowledged automatically', True)
        chk('button now says Send', await B.locator(W + ' .mg-compose button:text-is("Send")').count() == 1)
        # live exchange, no dialogs
        await A.fill(W + ' .mg-compose textarea', 'live reply ☕'); await A.click(W + ' .mg-compose button:text-is("Send")')
        await until(B, W + ' .mg-b.i:has-text("live reply ☕")'); chk('live message arrives without any code', await A.locator('.dlg').count() == 0)
        await until(A, W + ' .mg-b.o:has-text("live reply") small:has-text("delivered")'); chk('live message is acknowledged', True)
        files = await B.evaluate('__K.vaults[0].list().map(f=>f.name).filter(n=>n.includes("/m/"))')
        chk('live messages are stored in the vault like any other', len(files) == 2, files)
        # disconnect: the other side notices, and sealing falls back to hand-over
        await B.click(W + ' button:text-is("Disconnect")'); await until(A, W + ' button:text-is("Connect")', 15000)
        chk('the other side sees the link close', True)
        await A.fill(W + ' .mg-compose textarea', 'after disconnect'); await A.click(W + ' .mg-compose button:text-is("Seal")')
        await A.wait_for_selector('.dlg textarea'); chk('without a link, sending falls back to a hand-over code', (await A.input_value('.dlg textarea')).startswith('SHTFMSG1:')); await close_dlg(A, 'Not yet')
        # Network settings
        await B.click(W + ' button:text-is("Network")'); await B.wait_for_selector('.dlg input')
        chk('no STUN server by default', await B.input_value('.dlg input') == '')
        chk('the Network window explains the format and how to run a server', 'stun-server.py' in await B.inner_text('.dlg') and 'stun:name:3478' in await B.inner_text('.dlg'))
        await B.fill('.dlg input', 'http://evil.example'); await B.click('.dlg button:text-is("Save")')
        chk('a bad STUN address is refused', 'stun:host' in await B.inner_text('.dlg'))
        await B.fill('.dlg input', 'stun:stun.example.org:3478'); await B.click('.dlg button:text-is("Save")'); await B.wait_for_selector('.dlg', state='detached')
        raw = await B.evaluate('(async()=>new TextDecoder().decode((await __K.vaults[0].get("Messenger/settings.json")).bytes))()')
        chk('STUN setting is stored in the vault', 'stun:stun.example.org:3478' in raw, raw)
        await B.click(W + ' button:text-is("Network")'); await B.fill('.dlg input', ''); await B.click('.dlg button:text-is("Save")'); await B.wait_for_selector('.dlg', state='detached')
        # a swapped fingerprint (simulated interception) is caught by the channel check
        await A.evaluate("""(()=>{const d=Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype,'remoteDescription');
          Object.defineProperty(RTCPeerConnection.prototype,'remoteDescription',{get(){const r=d.get.call(this);return r&&{type:r.type,sdp:r.sdp.replace(/a=fingerprint:sha-256 ([0-9A-F]{2})/i,(m,x)=>'a=fingerprint:sha-256 '+(x==='00'?'01':'00'))}}})})()""")
        await start_connect(B); offer = await B.input_value('.dlg textarea[readonly]')
        await paste_receive(A, offer); await close_dlg(A, 'Connect'); await A.wait_for_selector('.dlg textarea[readonly]', timeout=15000); answer = await A.input_value('.dlg textarea[readonly]')
        await B.fill('.dlg textarea:not([readonly])', answer); await B.click('.dlg button:text-is("Connect")'); await B.wait_for_selector('.dlg', state='detached')
        async def warned(pg):
            for _ in range(100):
                if await pg.evaluate("/not be verified|before it could be verified/.test(document.body.innerText)"): return True
                await asyncio.sleep(0.2)
            return False
        chk('a mismatched channel is closed with a clear warning on both sides', await warned(A) and await warned(B))
        await asyncio.sleep(1)
        chk('and never shows as verified on either side', await A.locator(W + ' :text("Direct link, verified")').count() + await B.locator(W + ' :text("Direct link, verified")').count() == 0)
        for n, e in (('Alice', ea), ('Bob', eb)): chk('no page errors for ' + n, not e, e)
        await b.close()
    print('\n%d passed, %d failed' % (len(OK), len(BAD))); sys.exit(1 if BAD else 0)
asyncio.run(main())
