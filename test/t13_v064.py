import asyncio
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:400] if x and not c else ''))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1360,'height':820}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        r=await pg.evaluate('''async()=>{const K=__K,o={},R=K.recovery,P='correct horse battery staple';
          const v=await K.vault.create(P,'a.shtfvault'); await v.put('x.txt',K.utf8('hello'),'text/plain');
          const bytes=new Uint8Array(await v.toBlob().arrayBuffer());
          // 1 failed unlock leaves no key
          const v2=K.vaultFlows.makeVault(); await v2.load(bytes,'a.shtfvault');
          try{await v2.unlock('wrong wrong wrong')}catch(e){o.wrong=e.message}
          o.keyAfterWrong=v2.key; o.stateAfterWrong=v2.state;
          // 2 decrypt failure after key accepted: corrupt a record's ciphertext but keep chain valid is hard; simulate by breaking decMeta via bad rec
          const v3=K.vaultFlows.makeVault(); await v3.load(bytes,'a.shtfvault');
          const saved=v3.recs[0].bytes; v3.recs[0].bytes=saved.slice(0,saved.length); v3.recs[0].bytes[52]^=1;
          try{await v3.unlock(P);o.corrupt='opened'}catch(e){o.corrupt='rejected'}
          o.keyAfterCorrupt=v3.key; o.stateAfterCorrupt=v3.state;
          // 3 recovery key path same
          const rk=await v.rawKey(P); const v4=K.vaultFlows.makeVault(); await v4.load(bytes,'a.shtfvault');
          const v5=K.vaultFlows.makeVault(); await v5.load(bytes,'a.shtfvault'); v5.recs[0].bytes=v3.recs[0].bytes;
          try{await v5.unlockWithKey(rk.slice())}catch(e){}
          o.keyAfterCorruptRK=v5.key;
          await v4.unlockWithKey(rk.slice()); o.rkOpen=v4.state;
          // 4 lock clears
          v4.lock(); o.lockKey=v4.key; o.lockState=v4.state;
          // 5 good unlock still works
          const v6=K.vaultFlows.makeVault(); await v6.load(bytes,'a.shtfvault'); await v6.unlock(P); o.good=K.unutf8((await v6.get('x.txt')).bytes);
          // 6 header bounds
          const hdr=(mut)=>{const dec=new TextDecoder(),enc=new TextEncoder();const hl=new DataView(bytes.buffer).getUint32(8,false);
            const h=JSON.parse(dec.decode(bytes.slice(12,12+hl)));mut(h);const nb=enc.encode(JSON.stringify(h));
            const out=new Uint8Array(12+nb.length+bytes.length-12-hl);out.set(bytes.slice(0,8),0);new DataView(out.buffer).setUint32(8,nb.length,false);out.set(nb,12);out.set(bytes.slice(12+hl),12+nb.length);return out};
          for(const [n,m] of [['iterLow',h=>h.iter=1],['iterHigh',h=>h.iter=4e9],['iterStr',h=>h.iter='600000'],['noSalt',h=>delete h.salt],['noCheck',h=>delete h.check]]){
            const vx=K.vaultFlows.makeVault(); try{await vx.load(hdr(m),'x');o[n]='loaded'}catch(e){o[n]='rejected'}}
          const vok=K.vaultFlows.makeVault(); try{await vok.load(hdr(h=>{}),'x');o.hdrOk='loaded'}catch(e){o.hdrOk='rejected:'+e.message}
          // 7 shamir sets
          const raw=crypto.getRandomValues(new Uint8Array(32)); const A=await R.split(raw,2,3), B=await R.split(raw,3,5);
          try{await R.combine([A[0],B[1]]);o.mixed='accepted'}catch(e){o.mixed='rejected'}
          const eq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
          o.okA=eq(await R.combine([A[2],A[0]]),raw); o.okB=eq(await R.combine([B[4],B[0],B[2]]),raw);
          // 8 passphrase dialog clears inputs
          const pp=K.ui.passphrase({title:'t'}); await new Promise(r=>setTimeout(r,200));
          const inp=document.querySelector('.dlg input[type=password]'); inp.value='secret pass phrase here';
          const btn=[...document.querySelectorAll('.dlg button')].find(x=>x.textContent==='Unlock'); btn.click();
          o.ppVal=await pp; o.ppInput=inp.value;
          return o}''')
        chk('wrong passphrase: no key retained, stays locked', r['wrong']=='Wrong passphrase.' and r['keyAfterWrong'] is None and r['stateAfterWrong']=='locked', r)
        chk('decrypt failure after key accepted: key cleared, stays locked', r['corrupt']=='rejected' and r['keyAfterCorrupt'] is None and r['stateAfterCorrupt']=='locked', r)
        chk('same via recovery-key path', r['keyAfterCorruptRK'] is None, r)
        chk('recovery key still opens the vault', r['rkOpen']=='open', r)
        chk('lock clears key', r['lockKey'] is None and r['lockState']=='locked', r)
        chk('normal unlock still works and data reads back', r['good']=='hello', r)
        chk('header: iteration count bounds + missing fields rejected', all(r[k]=='rejected' for k in ('iterLow','iterHigh','iterStr','noSalt','noCheck')), r)
        chk('header: untouched header loads', r['hdrOk']=='loaded', r)
        chk('Shamir: shares from different sets refused', r['mixed']=='rejected', r)
        chk('Shamir: valid sets still combine', r['okA'] and r['okB'], r)
        chk('passphrase dialog returns value and empties its inputs', r['ppVal']=='secret pass phrase here' and r['ppInput']=='', r)
        # lock when hidden setting
        s=await pg.evaluate("()=>({has:'lockOnHide' in __K.settings, v:__K.settings.lockOnHide})")
        chk('lock-on-hidden setting exists, default off', s['has'] and s['v'] is False, s)
        chk('no page errors', not errs, errs)
        await b.close()
    print(f'\n{len(OK)} PASS / {len(BAD)} FAIL')
asyncio.run(main())
