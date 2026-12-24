# Messenger radio: two browsers, each with a simulated USB LoRa modem; the "air" between them is relayed here.
# Run from the repo root after: node build.mjs --test
import asyncio, pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import t20_messenger as T
from playwright.async_api import async_playwright
ROOT = T.ROOT; W = T.W; chk = T.chk
LIB = (ROOT / 'src/lib-modem.js').read_text(); SIM = (ROOT / 'test/modem/sim_modem.js').read_text()
INIT = T.INIT + '(function(){const module={exports:{}};' + LIB + ';window.__D=module.exports;})();' + SIM
async def person(b, name):
    ctx = await b.new_context(viewport={'width': 1300, 'height': 860}); pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await pg.add_init_script(INIT); await pg.goto(T.URL); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
    await pg.evaluate('__K.vault.create(%r)' % T.PW); await pg.evaluate('__K.launch("messenger")')
    await pg.wait_for_selector(W + ' input[placeholder^="Your name"]'); await pg.fill(W + ' input[placeholder^="Your name"]', name)
    await pg.click(W + ' button:text-is("Create my identity")'); await pg.wait_for_selector('.mg-me')
    return pg, errs
async def toasts(pg): return await pg.inner_text('.toasts')
async def connect(pg):
    await pg.click(W + ' button:text-is("Radio")'); await pg.wait_for_selector('.dlg:has-text("Radio")')
    await pg.click('.dlg button:text-is("Connect radio")'); await pg.wait_for_selector('.dlg:has-text("Connected")', timeout=15000)
async def relay(src, dst, rssi=-92):
    n = 0
    for fr in await src.evaluate('__sim.takeTx()'):
        await dst.evaluate('([f,r])=>__sim.rx(f,r,6)', [fr, rssi]); n += 1
    return n
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        A, ea = await person(b, 'Alice'); B, eb = await person(b, 'Bob')
        acode, _, _ = await T.my_code(A); bcode, _, _ = await T.my_code(B)
        await T.add_contact(B, acode); await T.close_dlg(B, 'Add contact'); await T.add_contact(A, bcode); await T.close_dlg(A, 'Add contact')
        await B.click('.mg-list .pi:has-text("Alice")'); await A.click('.mg-list .pi:has-text("Bob")')
        # connect; the first two HELLOs are lost (board still starting)
        await B.evaluate('__sim.ignoreHello=2'); await connect(B)
        t = await T.dlg_text(B)
        chk('radio connects after lost HELLOs, shows board and firmware', 'Heltec' in t and '0.3.0' in t, t)
        chk('DTR/RTS released so the board is not held in reset', await B.evaluate('JSON.stringify(__sim.signals)') == '{"dataTerminalReady":false,"requestToSend":false}')
        chk('standard preset applied: 869.525 MHz, SF9, duty 10 %', 'In use: 869.525 MHz, SF9, 125 kHz, 14 dBm, duty 10 %' in t, t)
        chk('airtime and rest shown', re.search(r'About 0\.6 to 1\.2 s on air', t) is not None, t)
        await T.close_dlg(B, 'Close'); await connect(A); await T.close_dlg(A, 'Close')
        chk('side button shows the radio is connected', await B.locator(W + ' button:text-is("Radio ●")').count() == 1)
        chk('compose button says Send when the radio is ready', await B.locator(W + ' .mg-compose button:text-is("Send")').count() == 1)
        # send by radio
        await B.fill(W + ' .mg-compose textarea', 'radio hello'); await B.click(W + ' .mg-compose button:text-is("Send")')
        await B.wait_for_selector('.toasts:has-text("Sent by radio")'); await asyncio.sleep(0.3)
        chk('no hand-over dialog when the radio sent it', await B.locator('.dlg').count() == 0)
        tx = await B.evaluate('__sim.tx.slice()'); chk('exactly one packet reached the radio, 117 bytes (smallest envelope)', len(tx) == 1 and len(tx[0]) == 117, [len(x) for x in tx])
        chk('packet does not contain the plain text', bytes(tx[0]).find(b'radio hello') < 0)
        await B.wait_for_selector(W + ' .mg-log:has-text("handed over")')
        # second message at once: radio rests, message stays queued, no dialog
        await B.fill(W + ' .mg-compose textarea', 'second'); await B.click(W + ' .mg-compose button:text-is("Send")')
        await B.wait_for_selector('.toasts:has-text("resting")'); await asyncio.sleep(0.3)
        chk('duty rest keeps the message queued with no dialog', await B.locator('.dlg').count() == 0 and 'not handed over yet' in await B.inner_text(W + ' .mg-log'))
        chk('rest toast mentions the duty-cycle limit', 'duty-cycle' in await toasts(B))
        chk('refused packet never reached the air', len(await B.evaluate('__sim.tx')) == 1)
        # relay to Alice; she opens it, and her receipt goes back
        await relay(B, A)
        await A.wait_for_selector(W + ' .mg-log:has-text("radio hello")', timeout=8000)
        chk('Alice received the message by radio', True)
        await asyncio.sleep(0.8); n = await relay(A, B)
        chk('Alice sent exactly one receipt packet back', n == 1, n)
        await B.wait_for_selector(W + ' .mg-log:has-text("delivered ✓")', timeout=8000); chk('Bob sees delivered after the radio receipt', True)
        # packets not for us are counted, never stored
        junk = [1] + [7] * 116
        await A.evaluate('(f)=>__sim.rx(f)', junk); await asyncio.sleep(0.5)
        await A.click(W + ' button:text-is("Radio ●")'); await A.wait_for_selector('.dlg:has-text("not for you")'); t = await T.dlg_text(A)
        chk('foreign packet counted, not shown', re.search(r'Heard 2 packets, 1 not for you', t) is not None, t)
        await T.close_dlg(A, 'Close')
        # board test button
        await A.evaluate('__sim.test()'); await A.wait_for_selector(W + ' .mg-log:has-text("Radio board test")')
        chk('test event shows in the chat as a board test, not over the air', 'not over the air' in await A.inner_text(W + ' .mg-log'))
        chk('test event never created a stored message', await A.evaluate('document.querySelectorAll(".mg-b").length') == 1)
        # illegal custom settings are stopped in the app, nothing reaches the modem
        before = await B.evaluate('__sim.cfgCount')
        await B.click(W + ' button:text-is("Radio ●")'); await B.wait_for_selector('.dlg select')
        await B.select_option('.dlg select >> nth=0', 'custom'); await B.wait_for_selector('.dlg input.inp.mono')
        await B.fill('.dlg input.inp.mono >> nth=0', '915.000'); await B.click('.dlg button:text-is("Save and apply")')
        await B.wait_for_selector('.dlg .err:has-text("868")'); chk('915 MHz refused with a plain reason', await B.evaluate('__sim.cfgCount') == before)
        await B.fill('.dlg input.inp.mono >> nth=0', '869.000'); await B.click('.dlg button:text-is("Save and apply")'); await asyncio.sleep(0.6)
        t = await T.dlg_text(B); chk('869.000 MHz accepted and duty clamped to 0.1 %', 'In use: 869.000 MHz' in t and 'duty 0.1 %' in t, t)
        await T.close_dlg(B, 'Close')
        # duty override (testing): two messages back to back, then the rest comes back when it is switched off
        async def send_txt(pg, s): await pg.fill(W + ' .mg-compose textarea', s); await pg.click(W + ' .mg-compose button:text-is("Send")'); await asyncio.sleep(0.5)
        await B.click(W + ' button:text-is("Radio ●")'); await B.wait_for_selector('.dlg input[type=checkbox]')
        chk('override box is offered, with the legal warning', 'legal limit' in await T.dlg_text(B))
        await B.click('.dlg input[type=checkbox]'); await asyncio.sleep(0.6)
        t = await T.dlg_text(B); chk('override shown as in use', 'limit OFF' in t, t)
        chk('board got the override flag', await B.evaluate('__sim.cfg.noDuty') is True)
        await T.close_dlg(B, 'Close'); n0 = await B.evaluate('__sim.tx.length')
        await send_txt(B, 'o1'); await send_txt(B, 'o2')
        chk('override: two sends back to back both reached the radio', await B.evaluate('__sim.tx.length') == n0 + 2)
        await B.click(W + ' button:text-is("Radio ●")'); await B.wait_for_selector('.dlg input[type=checkbox]'); await B.click('.dlg input[type=checkbox]'); await asyncio.sleep(0.6)
        chk('override off again', await B.evaluate('__sim.cfg.noDuty') is False); await T.close_dlg(B, 'Close')
        await send_txt(B, 'o3'); await send_txt(B, 'o4')
        chk('rest is back: second send held', await B.evaluate('__sim.tx.length') == n0 + 3)
        # unplug
        await A.evaluate('__sim.unplug()'); await A.wait_for_selector('.toasts:has-text("disconnected")')
        chk('unplugging drops back to hand-over', await A.locator(W + ' .mg-compose button:text-is("Seal")').count() == 1 and await A.locator(W + ' button:text-is("Radio")').count() == 1)
        await A.fill(W + ' .mg-compose textarea', 'x'); await A.click(W + ' .mg-compose button:text-is("Seal")'); await A.wait_for_selector('.dlg textarea')
        chk('a code is offered instead', (await A.input_value('.dlg textarea')).startswith('SHTFMSG1:'))
        chk('no page errors', not ea and not eb, (ea + eb)[:3])
        # ---- 915 MHz (North America) modem: the app follows the region the modem reports
        C, ec = await person(b, 'Carol'); await C.evaluate('__sim.caps=29'); await connect(C)
        t = await T.dlg_text(C)
        chk('915 MHz modem: standard preset is 915.000 MHz, SF10, 500 kHz, no duty limit', 'In use: 915.000 MHz, SF10, 500 kHz, 14 dBm, duty 100 %' in t, t)
        chk('915 MHz modem: no rest between messages, US band text, no duty override', 'no rest between messages' in t and '902-928' in t and 'Switch the rest' not in t, t)
        chk('915 MHz modem: sim accepted the config in the US band', await C.evaluate('__sim.cfg && __sim.cfg.freqKHz') == 915000)
        await T.close_dlg(C, 'Close')
        chk('no page errors with a 915 MHz modem', not ec, ec)
        await b.close()
    print(len(T.OK), 'passed', len(T.BAD), 'failed'); sys.exit(1 if T.BAD else 0)
asyncio.run(main())
