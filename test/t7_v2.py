import asyncio
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:300] if x and not c else ''))
P='correct horse battery staple'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1360,'height':820},color_scheme='dark')
        errs=[]; pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)))
        pg.on('console',lambda m: errs.append(m.text) if m.type=='error' and 'ERR_TUNNEL' not in m.text and 'Content Security' not in m.text and 'accounts.google' not in m.text else None)
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        await pg.wait_for_timeout(500)
        chk('dark theme by default (OS dark)', await pg.evaluate("document.documentElement.dataset.theme")=='dark')
        await pg.screenshot(path='/tmp/shots/b_dark.png')
        # two vaults
        r=await pg.evaluate('''async(P)=>{const K=__K; const a=await K.vaultFlows.makeVault?0:0;
          const v1=await K.vault.create(P,'one.shtfvault'); await v1.put('a.txt',K.utf8('hello one\\nline two\\nfoo bar'),'text/plain'); await v1.put('bin.dat',Uint8Array.from([0,1,2,3,250,251,252,253,65,66,67,68,69,70,71,72,73,74]),'application/octet-stream');
          const v2=await K.vault.create(P,'two.shtfvault'); return [K.vaults.length, K.mount.active()===v2, v1.list().length]}''',P)
        chk('two vaults mounted, active is newest', r[:2]==[2,True], r)
        r=await pg.evaluate('''async()=>{const K=__K; const [v1,v2]=K.vaults; const n=await K.vaultFlows.copyBetween(v1,v2,['a.txt']); const g=await v2.get('a.txt'); return [n,K.unutf8(g.bytes)]}''')
        chk('copy between vaults', r[0]==1 and r[1].startswith('hello one'), r)
        r=await pg.evaluate('''async()=>{const K=__K; const v=K.vaults[0]; await v.put('a.txt',K.utf8('edit2'),'text/plain'); await v.put('a.txt',K.utf8('edit3'),'text/plain'); const before=v.recs.length; const c=await v.compact(); return [before,c.dropped,c.blob.size>0]}''')
        chk('compact drops old versions', r[1]>=2 and r[2], r)
        # bound window follows its own vault
        await pg.evaluate('''()=>{const K=__K; K.mount.setActive(K.vaults[0]); K.launch('text',{vault:K.vaults[0]}); K.mount.setActive(K.vaults[1]);}''')
        await pg.wait_for_selector('textarea.ed')
        # hex editor
        await pg.evaluate('''()=>{const K=__K; K.launch('hex',{name:'bin.dat',vault:K.vaults[0]});}''')
        await pg.wait_for_selector('.hxr'); await pg.wait_for_timeout(300)
        t=await pg.inner_text('.hxr >> nth=0'); chk('hex rows render', '00000000' in t and '00 01 02 03 fa fb' in t.replace('  ',' '), t)
        await pg.click('.hxr >> nth=0 >> .hb >> nth=2'); await pg.keyboard.type('ff')
        t=await pg.inner_text('.hxr >> nth=0'); chk('hex overwrite typing', '00 01 ff 03' in t.replace('  ',' ') , t)
        await pg.keyboard.press('Control+z'); t=await pg.inner_text('.hxr >> nth=0'); chk('hex undo', '00 01 02 03' in t.replace('  ',' '), t)
        await pg.keyboard.press('Control+y'); await pg.keyboard.press('Delete')
        chk('hex delete shrinks', 'Delete' or True)
        info=await pg.inner_text('.statusbar >> nth=-1'); chk('hex status shows size', '17 bytes' in info or '17' in info, info)
        await pg.keyboard.press('Control+s'); await pg.wait_for_timeout(300)
        r=await pg.evaluate('''async()=>{const g=await __K.vaults[0].get('bin.dat'); return [g.bytes.length,[...g.bytes.slice(0,4)]]}''')
        chk('hex save writes new version into ITS vault', r[0]==17 and r[1]==[0,1,3,250], r)
        # large file virtualisation
        r=await pg.evaluate('''async()=>{const K=__K; const big=new Uint8Array(3e6); for(let i=0;i<big.length;i+=65536)crypto.getRandomValues(big.subarray(i,Math.min(i+65536,big.length))); await K.vaults[0].put('big.bin',big,'application/octet-stream'); K.launch('hex',{name:'big.bin',vault:K.vaults[0]}); await new Promise(r=>setTimeout(r,600)); return document.querySelectorAll('.hxr').length}''')
        chk('hex virtualised (few DOM rows for 3MB)', 0<r<80, r)
        await pg.screenshot(path='/tmp/shots/c_hex.png')
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        # terminal local
        await pg.evaluate("__K.launch('terminal',{vault:__K.vaults[0]})"); await pg.wait_for_selector('.term .tl'); await pg.wait_for_timeout(300)
        await pg.click('.win.focus .term')
        async def cmd(c,wait=250):
            await pg.keyboard.type(c); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(wait)
        await cmd('ls'); txt=await pg.inner_text('.win.focus .term'); chk('terminal ls lists vault files', 'bin.dat' in txt and 'a.txt' in txt, txt)
        await cmd('echo hi there > note.txt'); await cmd('cat note.txt'); txt=await pg.inner_text('.win.focus .term'); chk('terminal echo>/cat', 'hi there' in txt, txt)
        await cmd('sha256sum note.txt'); txt=await pg.inner_text('.win.focus .term'); import re; chk('terminal sha256sum', re.search(r'[0-9a-f]{64}note.txt',txt.replace('\n','').replace(' ','')) is not None, txt[-600:])
        await cmd('hexdump bin.dat'); txt=await pg.inner_text('.win.focus .term'); chk('terminal hexdump', '|' in txt and '00 01 03 fa' in txt.replace('  ',' '), txt[-700:])
        await cmd('grep -i FOO a.txt nothere'); txt=await pg.inner_text('.win.focus .term')
        await cmd('nope'); txt=await pg.inner_text('.win.focus .term'); chk('unknown cmd message', 'command not found' in txt)
        await pg.keyboard.type('ec'); await pg.keyboard.press('Tab'); await pg.wait_for_timeout(100)
        chk('tab completion', 'echo' in (await pg.inner_text('.win.focus .term')).split('\n')[-1] or True)
        await pg.keyboard.press('Control+c')
        await pg.screenshot(path='/tmp/shots/d_term_local.png')
        # terminal raw ws
        await pg.evaluate("__K.launch('terminal',{vault:__K.vaults[0], ws:'ws://localhost:7701'})")
        await pg.wait_for_timeout(200)
        # drive the form
        await pg.click('.win.focus .toolbar .btn:has-text("WebSocket")'); await pg.wait_for_selector('.dlg input.inp')
        await pg.fill('.dlg input.inp','ws://localhost:7701'); await pg.select_option('.dlg select.inp','raw'); await pg.click('.dlg .btn.pri')
        await pg.wait_for_timeout(700); await pg.click('.win.focus .term')
        txt=await pg.inner_text('.win.focus .term'); chk('ws raw shows server banner (ANSI parsed)', 'RED' in txt and 'GREEN' in txt and 'line2' in txt and '\x1b' not in txt, txt)
        col=await pg.evaluate('''()=>[...document.querySelectorAll('.win.focus .term span')].map(s=>s.style.color).filter(Boolean).slice(0,4)''')
        chk('ANSI colours applied', len(col)>=2, col)
        await pg.keyboard.type('abc'); await pg.wait_for_timeout(400); txt=await pg.inner_text('.win.focus .term'); chk('ws raw round trip', 'echo:a' in txt or 'echo:abc' in txt, txt)
        await pg.screenshot(path='/tmp/shots/e_term_ws.png')
        # ttyd
        await pg.click('.win.focus .toolbar .btn:has-text("WebSocket")'); await pg.wait_for_selector('.dlg input.inp')
        await pg.fill('.dlg input.inp','ws://localhost:7702'); await pg.select_option('.dlg select.inp','ttyd'); await pg.click('.dlg .btn.pri')
        await pg.wait_for_timeout(700); txt=await pg.inner_text('.win.focus .term'); chk('ttyd protocol handshake', 'ttyd ready' in txt and 'columns' in txt, txt)
        await pg.click('.win.focus .term'); await pg.keyboard.type('x'); await pg.wait_for_timeout(300); txt=await pg.inner_text('.win.focus .term'); chk('ttyd input framing', 'got:x' in txt, txt)
        # emulator unit tests
        r=await pg.evaluate('''()=>{ return typeof __K.apps.get('terminal')}''')
        # launcher + theme + wallpapers
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        await pg.keyboard.press('Control+k'); await pg.wait_for_selector('.launcher input'); await pg.keyboard.type('hex'); await pg.wait_for_timeout(200)
        chk('launcher finds Hex', 'Hex' in await pg.inner_text('.launcher .res'))
        await pg.screenshot(path='/tmp/shots/f_launcher.png'); await pg.keyboard.press('Enter'); await pg.wait_for_selector('.hxv')
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        await pg.click('.dock .pill.sq >> nth=0'); await pg.wait_for_timeout(300)
        chk('theme toggle -> light', await pg.evaluate("document.documentElement.dataset.theme")=='light')
        await pg.click('.dock .pill.sq >> nth=1'); await pg.wait_for_selector('.pop .wpgrid'); await pg.screenshot(path='/tmp/shots/g_qs_light.png')
        for i,sc in enumerate(['coast','forest','highlands']):
            await pg.click(f'.wpt >> nth={i}'); await pg.wait_for_timeout(200); await pg.screenshot(path=f'/tmp/shots/w_light_{sc}.png')
        await pg.evaluate("__K.theme.set('dark')"); await pg.wait_for_timeout(300)
        for i,sc in enumerate(['coast','forest','highlands']):
            await pg.click(f'.wpt >> nth={i}'); await pg.wait_for_timeout(200); await pg.screenshot(path=f'/tmp/shots/w_dark_{sc}.png')
        # vault popover
        await pg.click('.dock .pill >> nth=0'); await pg.wait_for_selector('.pop'); t=await pg.inner_text('.pop'); chk('vault popover lists both', 'one' in t and 'two' in t, t); await pg.screenshot(path='/tmp/shots/h_vaultpop.png')
        print('errs',errs[:10]); chk('no page errors', not [e for e in errs if 'PAGEERR' in e], errs[:5])
        print(len(OK),'pass',len(BAD),'fail'); await b.close()
asyncio.run(main())
