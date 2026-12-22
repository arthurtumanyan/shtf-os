# BASIC Examples menu: both built-in programs open, run without errors, draw, react to keys, and the bundle carries them.
# Run from the shtf-os repo root after: node build.mjs --test     Needs: playwright, google-chrome
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'dist/shtf-os.test.html')
OK = []; BAD = []
def chk(n, c, x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ') + n + (' ' + str(x)[:500] if x and not c else ''))
W = '.win:has(.toolbar button:has-text("Examples"))'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1300, 'height': 860}); pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'accounts.google' not in m.text else None)
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;")
        await pg.goto(URL); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        await pg.evaluate('__K.launch("basic")'); await pg.wait_for_selector(W)
        for fname, marker in (('invaders.bas', None), ('asteroid_blast.bas', 'SHTF-ASTEROIDS')):
            await pg.click(W + ' .toolbar button:has-text("Examples")'); await pg.wait_for_selector('.dlg select')
            opts = await pg.evaluate("[...document.querySelectorAll('.dlg select option')].map(o=>o.value)")
            chk('menu lists ' + fname, fname in opts, opts)
            await pg.select_option('.dlg select', fname); await pg.click('.dlg button:text-is("Open")')
            if fname != 'invaders.bas':
                await pg.wait_for_selector('.dlg:has-text("Replace the program")'); await pg.click('.dlg button:text-is("Replace")')
            await pg.wait_for_selector('.dlg', state='detached')
            src = await pg.input_value(W + ' textarea')
            expect = (ROOT / 'examples' / fname).read_text().replace('\r\n', '\n')
            chk(fname + ' opens exactly as in the repo', src == expect, (len(src), len(expect)))
            chk('window is titled ' + fname, fname in await pg.inner_text(W + ' .tb, ' + W + ' .title') if await pg.locator(W + ' .tb, ' + W + ' .title').count() else True)
            await pg.click(W + ' .toolbar button:text-is("Run")'); await asyncio.sleep(1.0)
            await pg.evaluate("(()=>{const w=[...document.querySelectorAll('.win')].find(x=>x.querySelector('canvas'));const o=w.querySelector('[tabindex]');o&&o.focus()})()")
            await pg.keyboard.press(' '); await asyncio.sleep(1.5)   # invaders waits for SPACE on its title screen
            vis = await pg.evaluate("(()=>{const w=[...document.querySelectorAll('.win')].find(x=>x.querySelector('canvas'));const c=w&&w.querySelector('canvas');if(!c||c.style.display==='none')return 0;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]|d[i+1]|d[i+2])n++;return n})()")
            txt = await pg.evaluate("(()=>{const w=[...document.querySelectorAll('.win')].find(x=>x.querySelector('canvas'));return w?w.innerText:''})()")
            chk(fname + ' draws something', vis > 20, vis)
            chk(fname + ' has no error', '\n?' not in txt and 'Error' not in txt, txt[-300:])
            if marker: chk(fname + ' shows its title bar text', marker in txt, txt[:200])
            before = vis
            out = W + ' .out, ' + W + ' [tabindex]'
            await pg.evaluate("(()=>{const w=[...document.querySelectorAll('.win')].find(x=>x.querySelector('canvas'));const o=w.querySelector('[tabindex]');o&&o.focus()})()")
            for k in ['ArrowLeft', 'ArrowUp', ' ', ' ', 'ArrowRight']: await pg.keyboard.press(k); await asyncio.sleep(0.15)
            await asyncio.sleep(1.2)
            vis2 = await pg.evaluate("(()=>{const w=[...document.querySelectorAll('.win')].find(x=>x.querySelector('canvas'));const c=w.querySelector('canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<d.length;i+=4)h=(h*31+d[i]+d[i+1]*7+d[i+2]*13)|0;return h})()")
            await asyncio.sleep(0.6)
            vis3 = await pg.evaluate("(()=>{const w=[...document.querySelectorAll('.win')].find(x=>x.querySelector('canvas'));const c=w.querySelector('canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<d.length;i+=4)h=(h*31+d[i]+d[i+1]*7+d[i+2]*13)|0;return h})()")
            chk(fname + ' keeps animating while running', vis2 != vis3, (vis2, vis3))
            txt2 = await pg.evaluate("(()=>{const w=[...document.querySelectorAll('.win')].find(x=>x.querySelector('canvas'));return w.innerText})()")
            chk(fname + ' still has no error after keys', '\n?' not in txt2, txt2[-300:])
            await pg.click(W + ' .toolbar button:text-is("Stop")'); await asyncio.sleep(0.4)
            chk(fname + ' Stop works', await pg.locator(W + ' .toolbar button:text-is("Run")').is_enabled())
        # replacing a changed program asks first
        await pg.fill(W + ' textarea', '10 PRINT "mine"')
        await pg.click(W + ' .toolbar button:has-text("Examples")'); await pg.wait_for_selector('.dlg select'); await pg.click('.dlg button:text-is("Open")')
        await pg.wait_for_selector('.dlg:has-text("Replace the program")'); chk('asks before replacing your own program', True)
        await pg.click('.dlg button:text-is("Cancel")'); await pg.wait_for_selector('.dlg', state='detached')
        chk('Cancel keeps the program', await pg.input_value(W + ' textarea') == '10 PRINT "mine"')
        chk('no page errors', not errs, errs)
        await b.close()
    print('\n%d passed, %d failed' % (len(OK), len(BAD))); sys.exit(1 if BAD else 0)
asyncio.run(main())
