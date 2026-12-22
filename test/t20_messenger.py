# Messenger: two separate browsers (two vaults) exchange sealed messages by hand-over codes.
# Run from the shtf-os repo root after: node build.mjs --test      Needs: playwright, google-chrome, zxing-cpp (pip), numpy
import asyncio, pathlib, re, sys, io
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'dist/shtf-os.test.html')
OK = []; BAD = []
def chk(n, c, x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ') + n + (' ' + str(x)[:600] if x and not c else ''))
INIT = "window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;"
PW = 'correct horse battery staple'
async def person(b, name):
    ctx = await b.new_context(viewport={'width': 1300, 'height': 860}); pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await pg.add_init_script(INIT); await pg.goto(URL); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
    await pg.evaluate('__K.vault.create(%r)' % PW)
    await pg.evaluate('__K.launch("messenger")'); await pg.wait_for_selector('.win:has(.mg-split) input[placeholder^="Your name"]')
    await pg.fill('.win:has(.mg-split) input[placeholder^="Your name"]', name)
    await pg.click('.win:has(.mg-split) button:text-is("Create my identity")'); await pg.wait_for_selector('.mg-me')
    return pg, errs
W = '.win:has(.mg-split)'
async def dlg_text(pg): return await pg.inner_text('.dlg')
async def close_dlg(pg, label):
    await pg.click('.dlg button:text-is("%s")' % label); await pg.wait_for_selector('.dlg', state='detached')
async def my_code(pg):
    await pg.click('.mg-me'); await pg.wait_for_selector('.dlg textarea')
    code = await pg.input_value('.dlg textarea'); svg = await pg.evaluate('document.querySelector(".dlg .mg-qr svg") !== null')
    shot = await pg.locator('.dlg .mg-qr svg').screenshot()
    await close_dlg(pg, 'OK'); return code, svg, shot
def decode_qr(png):
    import numpy as np, zxingcpp, cv2
    img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_GRAYSCALE)
    r = zxingcpp.read_barcodes(img); return r[0].text if r else None
async def add_contact(pg, code, check=True):
    await pg.click(W + ' button:text-is("Add contact")'); await pg.wait_for_selector('.dlg textarea')
    await pg.fill('.dlg textarea', code); await pg.click('.dlg button:text-is("Next")')
    await pg.wait_for_selector('.dlg .mg-fp')
    if check: await pg.check('.dlg input[type=checkbox]')
async def send(pg, text):
    await pg.fill(W + ' .mg-compose textarea', text); await pg.click(W + ' .mg-compose button:text-is("Seal")')
    await pg.wait_for_selector('.dlg textarea'); code = await pg.input_value('.dlg textarea'); return code
async def receive(pg, text):
    await pg.click(W + ' button:text-is("Process")' if False else W + ' button:text-is("Receive")'); await pg.wait_for_selector('.dlg textarea')
    await pg.fill('.dlg textarea', text); await pg.click('.dlg button:text-is("Process")')
    await pg.wait_for_selector('.dlg:has-text("Received"), .toast, .dlg .mg-fp', timeout=8000)
    if await pg.locator('.dlg .mg-fp').count(): return 'ADD-DIALOG'
    if await pg.locator('.dlg:has-text("Received")').count():
        t = await dlg_text(pg); await pg.click('.dlg button:text-is("OK")'); await pg.wait_for_selector('.dlg', state='detached'); return t
    return await pg.inner_text('.toasts')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        A, ea = await person(b, 'Alice'); B, eb = await person(b, 'Bob'); C, ec = await person(b, 'Alice')   # C: a different "Alice" (new keys)
        acode, asvg, ashot = await my_code(A); bcode, _, _ = await my_code(B); ccode, _, _ = await my_code(C)
        chk('identity code has the right prefix and a QR', acode.startswith('SHTFID1:') and asvg, acode[:20])
        chk('QR code scans back to the identity code', decode_qr(ashot) == acode)
        chk('three identities are different', len({acode, bcode, ccode}) == 3)
        # Bob adds Alice, with the digits ticked
        await add_contact(B, acode); t = await dlg_text(B)
        chk('add-contact shows the name and fingerprint digits', 'Alice' in t and re.search(r'([0-9a-f]{4} ){7}[0-9a-f]{4}', t) is not None, t)
        await close_dlg(B, 'Add contact'); await B.wait_for_selector('.mg-list .pi:has-text("Alice")')
        chk('Bob now lists Alice as checked', '✓ Alice' in await B.inner_text('.mg-list'))
        await B.click('.mg-list .pi:has-text("Alice")')
        # send, including a non-ASCII text
        msg = 'Hello Alice, café ☕ — meet at 5?'
        mcode = await send(B, msg); chk('message code has the right prefix', mcode.startswith('SHTFMSG1:'), mcode[:20])
        shot = await B.locator('.dlg .mg-qr svg').screenshot(); chk('message QR scans back to the code', decode_qr(shot) == mcode)
        await close_dlg(B, 'Done: handed over')
        chk('Bob sees his message as handed over', 'handed over' in await B.inner_text(W + ' .mg-log'))
        # Alice receives before knowing Bob: refused
        r = await receive(A, mcode); chk('unknown sender is refused with a clear reason', 'not from anyone in your contacts' in r, r)
        # Alice adds Bob, then receives
        await receive(A, bcode); await A.check('.dlg input[type=checkbox]'); await close_dlg(A, 'Add contact')
        await A.wait_for_selector('.mg-list .pi:has-text("Bob")')
        r = await receive(A, mcode); chk('Alice receives the message', 'New message from Bob' in r, r)
        await A.click('.mg-list .pi:has-text("Bob")'); await A.wait_for_selector(W + ' .mg-b.i')
        chk('Alice sees exactly what Bob wrote', msg in await A.inner_text(W + ' .mg-b.i'))
        r = await receive(A, mcode); chk('the same code again is recognised as a repeat', 'already received' in r, r)
        # tampered code
        bad = mcode[:-6] + ('AAAAAA' if not mcode.endswith('AAAAAA') else 'BBBBBB')
        r = await receive(A, bad); chk('a changed code is refused', 'changed on the way' in r or 'damaged' in r or 'not a valid' in r, r)
        # a code meant for someone else
        r = await receive(B, mcode); chk('a message for someone else is refused', 'for someone else' in r, r)
        # receipt
        await A.click(W + ' button:text-is("Outbox")'); await A.wait_for_selector('.dlg textarea')
        rcode = await A.input_value('.dlg textarea'); await close_dlg(A, 'Done: handed over')
        chk('Alice has one receipt code waiting', rcode.startswith('SHTFMSG1:') and '\n' not in rcode.strip())
        r = await receive(B, rcode); chk('Bob gets the receipt', 'delivered' in r, r)
        await B.wait_for_selector(W + ' .mg-b.o small:has-text("delivered")')
        await A.click(W + ' button:text-is("Outbox")'); await asyncio.sleep(0.5)
        chk('Alice has nothing more waiting', 'Nothing waiting' in await A.inner_text('.toasts') if await A.locator('.toasts').count() else False)
        # length limit
        await A.fill(W + ' .mg-compose textarea', 'x' * 161)
        chk('161 characters cannot be sealed', await A.is_disabled(W + ' .mg-compose button:text-is("Seal")'))
        await A.fill(W + ' .mg-compose textarea', 'é' * 80)
        chk('80 two-byte characters (160 bytes) fit', 'bytes' in await A.inner_text(W + ' .mg-compose') and not await A.is_disabled(W + ' .mg-compose button:text-is("Seal")'))
        await A.fill(W + ' .mg-compose textarea', ('é' * 86))
        chk('172 bytes is over the byte limit', await A.is_disabled(W + ' .mg-compose button:text-is("Seal")'))
        await A.fill(W + ' .mg-compose textarea', '')
        # reply from Alice back to Bob, and reopening the window keeps everything
        rep = await send(A, 'See you there'); await close_dlg(A, 'Done: handed over')
        r = await receive(B, rep); chk('Bob receives the reply', 'New message from Alice' in r, r)
        await A.evaluate('[...__K.windows.values()].forEach(w=>w.close(true))'); await A.evaluate('__K.launch("messenger")')
        await A.wait_for_selector('.mg-list .pi:has-text("Bob")'); await A.click('.mg-list .pi:has-text("Bob")'); await A.wait_for_selector(W + ' .mg-b.o')
        log = await A.inner_text(W + ' .mg-log'); chk('reopened window shows the whole conversation', msg in log and 'See you there' in log, log)
        files = await A.evaluate('__K.vaults[0].list().map(f=>f.name).filter(n=>n.startsWith("Messenger/"))')
        chk('messages are individual files in the vault', len([f for f in files if '/m/' in f]) == 2 and 'Messenger/identity.json' in files and 'Messenger/contacts.json' in files, files)
        raw = await A.evaluate('(async()=>{const v=__K.vaults[0];let s="";for(const f of v.list())if(f.name.startsWith("Messenger/m/")||f.name.endsWith("identity.json"))s+=new TextDecoder().decode((await v.get(f.name)).bytes);return s})()')
        chk('private keys stay inside the vault files (not in any code shown)', '"sk"' in raw and acode not in raw)
        # key change: Bob is given a different "Alice"
        await add_contact(B, ccode, check=False); t = await dlg_text(B)
        chk('a different key for the same name raises a warning', 'Warning' in t and 'different keys' in t, t)
        await close_dlg(B, 'Cancel')
        chk('Bob still has exactly one Alice', (await B.inner_text('.mg-list')).count('Alice') == 1)
        # start menu: Messenger sits under Communications, not Other
        await A.keyboard.press('Control+k'); await A.wait_for_selector('.launcher .hd')
        heads = await A.evaluate("[...document.querySelectorAll('.launcher .res > *')].map(e=>e.classList.contains('hd')?'#'+e.textContent:e.textContent.slice(0,9))")
        i = heads.index('#Communications'); j = next((k for k in range(i + 1, len(heads)) if heads[k].startswith('#')), len(heads))
        chk('Messenger is listed under Communications', any(x.startswith('Messenger') for x in heads[i + 1:j]), heads)
        chk('there is no Other section for it', '#Other' not in heads or not any(x.startswith('Messenger') for x in heads[heads.index('#Other') + 1:]), heads)
        await A.keyboard.press('Escape')
        # no console errors / CSP violations anywhere
        for n, e in (('Alice', ea), ('Bob', eb), ('Alice2', ec)): chk('no page errors for ' + n, not e, e)
        await b.close()
    print('\n%d passed, %d failed' % (len(OK), len(BAD)))
    sys.exit(1 if BAD else 0)
if __name__ == "__main__":
    asyncio.run(main())
