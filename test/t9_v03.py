import asyncio, zipfile, io
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
P='correct horse battery staple'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:300] if x and not c else ''))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await b.new_context(accept_downloads=True,viewport={'width':1360,'height':820}); pg=await ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;window.showDirectoryPicker=undefined;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        r=await pg.evaluate('''async(P)=>{const K=__K,R=K.recovery; const o={};
          const raw=crypto.getRandomValues(new Uint8Array(32)); const s=await R.encodeKey(raw); o.fmt=s.startsWith('SHTF-RK1-'); o.len=s.length;
          o.rt=(await R.decodeKey(s)).every((x,i)=>x===raw[i]);
          const lower=s.toLowerCase().replace(/-/g,' '); o.lower=(await R.decodeKey(lower)).every((x,i)=>x===raw[i]);
          const bad=s.slice(0,20)+(s[20]==='A'?'B':'A')+s.slice(21); try{await R.decodeKey(bad);o.typo='accepted'}catch(e){o.typo='rejected'}
          const sh=await R.split(raw,2,3); o.n=sh.length; const eqr=a=>a.every((x,i)=>x===raw[i]);
          o.pairs=[]; for(const c of [[0,1],[0,2],[1,2],[2,0]]) o.pairs.push(eqr(await R.combine(c.map(i=>sh[i]))));
          try{await R.combine([sh[0]]);o.one='accepted'}catch(e){o.one='rejected'}
          try{await R.combine([sh[0],sh[0]]);o.dup='accepted'}catch(e){o.dup='rejected'}
          const s5=await R.split(raw,3,5); o.t3=[eqr(await R.combine([s5[4],s5[1],s5[2]])),eqr(await R.combine(s5))];
          try{const w=await R.combine([s5[0],s5[1]]);o.two=eqr(w)?'LEAK':'rejected'}catch(e){o.two='rejected'}
          o.any=eqr(await R.parseAny(sh[2]+'\\n'+sh[0])); o.anyk=eqr(await R.parseAny(s));
          // vault
          const v=await K.vault.create(P,'rk.shtfvault'); await v.put('secret.txt',K.utf8('top secret'),'text/plain');
          const rk=await v.rawKey(P); o.rk=rk.length; try{await v.rawKey('nope nope nope')}catch(e){o.badpass=e.message}
          const bytes=new Uint8Array(await v.toBlob().arrayBuffer());
          const v2=K.vaultFlows.makeVault(); await v2.load(bytes,'rk.shtfvault'); 
          try{await v2.unlockWithKey(crypto.getRandomValues(new Uint8Array(32)));o.wrongkey='accepted'}catch(e){o.wrongkey='rejected'}
          const shares=await R.split(rk,2,3); await v2.unlockWithKey(await R.combine([shares[2],shares[0]]));
          o.state=v2.state; o.read=K.unutf8((await v2.get('secret.txt')).bytes);
          return o}''',P)
        chk('key format + length', r['fmt'] and r['len']==9+56+11, r['len'])
        chk('decode round trip, case/space tolerant', r['rt'] and r['lower'])
        chk('typo detected by checksum', r['typo']=='rejected')
        chk('2-of-3: every pair recovers', all(r['pairs']))
        chk('1 share / duplicate share rejected', r['one']=='rejected' and r['dup']=='rejected')
        chk('3-of-5 works, 2 shares cannot', r['t3']==[True,True] and r['two']=='rejected')
        chk('parseAny handles shares and key', r['any'] and r['anyk'])
        chk('wrong passphrase refused for recovery key', r.get('badpass')=='Wrong passphrase.')
        chk('wrong key refused; shares reopen vault', r['wrongkey']=='rejected' and r['state']=='open' and r['read']=='top secret', r)
        # UI: unlock dialog -> recovery key
        key=await pg.evaluate('''async(P)=>{const K=__K; const v=K.vaults[0]; const raw=await v.rawKey(P); const s=await K.recovery.encodeKey(raw); v.lock(); return s}''',P)
        await pg.evaluate("void __K.vaultFlows.unlockLoop(__K.vaults[0])"); await pg.wait_for_selector('.dlg')
        await pg.click('.dlg .btn:has-text("Use recovery key")'); await pg.wait_for_selector('.dlg textarea')
        await pg.fill('.dlg textarea','SHTF-RK1-AAAAA-AAAAA'); await pg.click('.dlg .btn.pri'); chk('bad recovery text shows error', (await pg.inner_text('.dlg .err'))!='')
        await pg.fill('.dlg textarea',key); await pg.click('.dlg .btn.pri'); await pg.wait_for_timeout(500)
        chk('UI recovery unlock reopens vault', await pg.evaluate("__K.vaults[0].state")=='open')
        # recovery create UI
        await pg.evaluate("void __K.vaultFlows.recoveryCreate(__K.vaults[0])"); await pg.wait_for_selector('.dlg input[type=password]')
        await pg.fill('.dlg input[type=password]',P); await pg.click('.dlg .btn.pri'); await pg.wait_for_selector('.dlg textarea[readonly]')
        v1=await pg.input_value('.dlg textarea[readonly]'); chk('recovery dialog shows key', v1.startswith('SHTF-RK1-'))
        await pg.select_option('.dlg select','2of3'); await pg.wait_for_timeout(200); v2=await pg.input_value('.dlg textarea[readonly]'); chk('recovery dialog split mode', v2.count('SHTF-SH1-')==3, v2)
        await pg.click('.dlg .btn.pri')
        # export all (zip fallback)
        await pg.evaluate("__K.vaults[0].put('docs/a.txt',__K.utf8('A'),'text/plain')")
        await pg.evaluate("__K.launch('files')"); await pg.wait_for_selector('.win.focus .toolbar')
        async with pg.expect_download() as dl:
            await pg.click('.win.focus .toolbar .btn:has-text("Export all")'); await pg.wait_for_selector('.dlg'); await pg.click('.dlg .btn.dng')
        d=await dl.value; path=await d.path(); z=zipfile.ZipFile(path); names=z.namelist()
        chk('export all -> zip with folders', 'docs/a.txt' in names and 'secret.txt' in names and z.read('secret.txt')==b'top secret', names)
        # auto-save with a mock file handle: no download, silent
        await pg.evaluate('''()=>{const K=__K; window.__w=[]; const v=K.vaults[0];
          v.handle={queryPermission:async()=>'granted',requestPermission:async()=>'granted',createWritable:async()=>({write:async b=>{window.__w.push(b.size)},close:async()=>{}})}; v.dirty=true; K.emit('vault',v)}''')
        await pg.wait_for_timeout(3800)
        r=await pg.evaluate("[window.__w.length, __K.vaults[0].dirty]")
        chk('auto-save writes to bound file and clears dirty', r[0]>=1 and r[1]==False, r)
        r=await pg.evaluate('''async()=>{const v=__K.vaults[0]; window.__w=[]; v.handle={queryPermission:async()=>'prompt',requestPermission:async()=>{throw new Error('needs gesture')},createWritable:async()=>({write:async()=>{window.__w.push(1)},close:async()=>{}})}; await v.put('x.txt',__K.utf8('x'),'text/plain'); await new Promise(r=>setTimeout(r,3800)); return [window.__w.length,v.dirty]}''')
        chk('auto-save stays silent without permission (no write, no prompt)', r==[0,True], r)
        r=await pg.evaluate('''async()=>{const v=__K.vaults[0]; v.handle=null; v.dirty=true; await new Promise(r=>setTimeout(r,3800)); return v.dirty}''')
        chk('unbound vault is never auto-downloaded', r==True)
        chk('no page errors', not errs, errs)
        print(len(OK),'pass',len(BAD),'fail'); await b.close()
asyncio.run(main())
