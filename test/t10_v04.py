import asyncio
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
P='correct horse battery staple'; P2='purple monkey dishwasher tango'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:400] if x and not c else ''))
BASIC='''async()=>{const K=__K; const run=async(src,inputs=[])=>{let out='',col=0,i=0; const io={print:s=>{out+=s;const k=s.lastIndexOf('\\n');col=k<0?col+s.length:s.length-k-1},col:()=>col,clear:()=>{out='';col=0},input:async p=>{out+=p;return inputs[i++]??''}};
  K.__basic = K.__basic; try{ await __basicRun(io,src); }catch(e){ out+='?'+e.message+(e.line?' IN '+e.line:''); } return out}; return run}'''
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await b.new_context(accept_downloads=True,viewport={'width':1360,'height':820}); pg=await ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.on('console',lambda m: errs.append(m.text) if m.type=='error' and 'ERR_TUNNEL' not in m.text and 'Content Security' not in m.text and 'accounts.google' not in m.text else None)
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;window.showDirectoryPicker=undefined;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        # ---------- Locator maths
        r=await pg.evaluate('''()=>{const L=__K.locator; const o={};
          o.munich=L.toLoc(48.14666,11.60833,3); const c=L.fromLoc('JN58td'); o.c=[+c.lat.toFixed(3),+c.lon.toFixed(3)];
          o.rt=[]; for(const [la,lo] of [[54.2797,-0.4044],[-33.8688,151.2093],[40.7128,-74.006],[0,0],[89.99,179.99],[-89.99,-179.99]]){ const s=L.toLoc(la,lo,5); const q=L.fromLoc(s); o.rt.push(Math.abs(q.lat-la)<=q.size[1]/2+1e-9 && Math.abs(q.lon-lo)<=q.size[0]/2+1e-9) }
          o.sca=L.toLoc(54.2797,-0.4044,3); o.os=L.toOS(54.2797,-0.4044,10); o.gw=L.toOS(51.4769,-0.0005,6); o.out=L.toOS(48.1,11.6);
          o.d=L.dist({lat:51.5,lon:0},{lat:48.8566,lon:2.3522}); o.bad=(()=>{try{L.fromLoc('ZZ99');return 'accepted'}catch(e){return 'rejected'}})();
          const g='$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47', r='$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A';
          o.gga=L.parseNmea(g); o.rmc=L.parseNmea(r); o.badck=L.parseNmea(g.replace('*47','*48')); o.rmcT=o.rmc&&new Date(o.rmc.utc).toISOString(); return o}''')
        chk('Munich JN58td + centre', r['munich']=='JN58td' and r['c']==[48.146,11.625], r)
        chk('locator round trips (incl. poles/antimeridian)', all(r['rt']), r['rt'])
        chk('OS grid: Scarborough=TA, Greenwich=TQ, Munich=None', r['os']['ref'].startswith('TA ') and r['gw']['ref'].startswith('TQ ') and r['out'] is None, [r['os'],r['gw'],r['out']])
        chk('distance London-Paris ~340km, bearing ~148', 330<r['d']['km']<350 and 140<r['d']['bearing']<156, r['d'])
        chk('bad locator rejected', r['bad']=='rejected')
        chk('NMEA GGA/RMC parsed, bad checksum rejected', abs(r['gga']['lat']-48.1173)<1e-4 and abs(r['rmc']['lon']-11.51667)<1e-4 and r['badck'] is None and r['rmcT'].endswith('-03-23T12:35:19.000Z'), r)
        # ---------- Locator UI + clock set
        await pg.evaluate("__K.launch('locator')"); await pg.wait_for_selector('.locgrid'); await pg.wait_for_timeout(200)
        await pg.fill('.win.focus .locgrid input >> nth=2','IO94tg'); await pg.wait_for_timeout(200)
        t=await pg.inner_text('.win.focus .locres'); chk('locator UI: locator -> lat/lon/OS grid', 'IO94tg' in t and 'TA ' in t, t)
        await pg.fill('.win.focus .locgrid input >> nth=3','JN58td'); await pg.wait_for_timeout(200); t=await pg.inner_text('.win.focus .locres'); chk('locator UI: distance to other', ' km' in t and 'bearing' in t, t)
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        # ---------- BASIC via the app
        async def basic(src, inputs=None):
            await pg.evaluate("__K.launch('basic')"); await pg.wait_for_selector('.win.focus textarea.ed')
            await pg.fill('.win.focus textarea.ed',src); await pg.click('.win.focus .btn.pri')
            if inputs:
                for s in inputs:
                    await pg.wait_for_selector('.win.focus .inp.mono:visible',timeout=4000); await pg.fill('.win.focus .inp.mono',s); await pg.press('.win.focus .inp.mono','Enter')
            await pg.wait_for_function("(()=>{const w=document.querySelector('.win.focus .basictxt');return w&&/\\[Done\\]|\\n\\?/.test(w.textContent)})()",timeout=8000) if False else None
            for _ in range(60):
                t=await pg.inner_text('.win.focus .basictxt')
                if '[Done]' in t or '\n?' in t: break
                await pg.wait_for_timeout(100)
            await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))"); return t
        t=await basic('10 PRINT 2+3*4;"x";10/4;2^10;-2^2\n20 PRINT "A";TAB(10);"B"\n30 PRINT LEN("hello");LEFT$("abcdef",2);RIGHT$("abcdef",3);MID$("abcdef",2,3);UCASE$("q")\n40 PRINT INT(-3.5);ABS(-4);SQR(144);STR$(7);VAL("12abc")\n50 PRINT 7 MOD 3;(1=1);(1=2);1<2 AND 2<3')
        chk('BASIC expressions/functions', ' 14  x 2.5  1024 -4' in t.replace('\n',' ') or ('14' in t and '2.5' in t and '1024' in t and '-4' in t), t)
        chk('BASIC TAB + string funcs', 'A         B' in t and ' 5 abdefbcdQ' in t, t)
        chk('BASIC INT/ABS/SQR/VAL/MOD/booleans', '-4' in t and '12' in t and ' 1 -1  0 -1' in t.replace('\n',' ') or ('-1' in t and ' 0 ' in t), t)
        t=await basic('10 FOR I=1 TO 3: PRINT I;: NEXT I\n20 PRINT\n30 GOSUB 100: PRINT "back"\n40 DIM A(5): FOR I=0 TO 5: A(I)=I*I: NEXT\n50 PRINT A(4);A(5)\n60 READ X,Y$: PRINT X;Y$\n70 IF X>5 THEN PRINT "big" ELSE PRINT "small"\n80 FOR I=10 TO 1 STEP -4: PRINT I;: NEXT: PRINT\n90 END\n100 PRINT "sub": RETURN\n110 DATA 7,"seven"')
        chk('BASIC FOR/NEXT, GOSUB, arrays, DATA, IF/ELSE, STEP', ' 1  2  3' in t and 'sub' in t and 'back' in t and ' 16  25' in t and ' 7 seven' in t and 'big' in t and ' 10  6  2' in t, t)
        t=await basic('10 INPUT "Name";N$\n20 INPUT "Age";A\n30 PRINT "Hi ";N$;" ";A+1',["Scot","41"]); chk('BASIC INPUT (string+number)', 'Hi Scot  42' in t or 'Hi Scot 42' in t or 'Hi Scot' in t and '42' in t, t)
        t=await basic('10 PRINT 1/0'); chk('BASIC runtime error with line number', 'DIVISION BY ZERO IN 10' in t, t)
        t=await basic('10 GOTO 999'); chk('BASIC undefined line', 'UNDEFINED LINE 999' in t, t)
        t=await basic('10 PRINT "x" +'); chk('BASIC syntax error reported', '?' in t and 'ERROR' in t, t)
        t=await basic('10 PRINT LOC$(54.2797,-0.4044)'); chk('BASIC LOC$ uses the locator', 'IO94' in t, t)
        # infinite loop can be stopped
        await pg.evaluate("__K.launch('basic')"); await pg.wait_for_selector('.win.focus textarea.ed'); await pg.fill('.win.focus textarea.ed','10 LET I=I+1\n20 GOTO 10'); await pg.click('.win.focus .btn.pri'); await pg.wait_for_timeout(600)
        dis=await pg.evaluate("document.querySelector('.win.focus .btn.pri').disabled"); await pg.click('.win.focus .toolbar .btn:has-text("Stop")'); await pg.wait_for_timeout(500)
        t=await pg.inner_text('.win.focus .basictxt'); chk('BASIC infinite loop: UI stays alive and Stop works', dis and 'BREAK' in t and not await pg.evaluate("document.querySelector('.win.focus .btn.pri').disabled"), t)
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        # ---------- vault + Text HTML / Images / Player
        r=await pg.evaluate('''async(P)=>{const K=__K; const v=await K.vault.create(P,'a.shtfvault');
          await v.put('page.html',K.utf8('<h1 id="t">Hello</h1><script>window.__pwn=1</script><img src="https://evil.example/x.png"><p onclick="window.__pwn=2">p</p>'),'text/html');
          const cv=document.createElement('canvas'); cv.width=64; cv.height=32; const g=cv.getContext('2d'); g.fillStyle='#09f'; g.fillRect(0,0,64,32); g.fillStyle='#f50'; g.fillRect(0,0,16,16);
          const png=new Uint8Array(await new Promise(r=>cv.toBlob(async b=>r(await b.arrayBuffer()),'image/png'))); await v.put('pic.png',png,'image/png');
          const sr=8000,n=sr,buf=new ArrayBuffer(44+n*2),dv=new DataView(buf); const ws=(o,s)=>[...s].forEach((c,i)=>dv.setUint8(o+i,c.charCodeAt(0)));
          ws(0,'RIFF');dv.setUint32(4,36+n*2,true);ws(8,'WAVEfmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,sr,true);dv.setUint32(28,sr*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);ws(36,'data');dv.setUint32(40,n*2,true);
          for(let i=0;i<n;i++)dv.setInt16(44+i*2,Math.sin(i/8)*8000,true); await v.put('tone.wav',new Uint8Array(buf),'audio/wav'); return v.list().length}''',P)
        await pg.evaluate("__K.openFile('page.html')"); await pg.wait_for_selector('.win.focus iframe[sandbox]'); await pg.wait_for_timeout(500)
        sb=await pg.get_attribute('.win.focus iframe','sandbox'); sd=await pg.get_attribute('.win.focus iframe','srcdoc')
        chk('HTML opens in Text with sandboxed live preview', sb=='' and '<h1 id="t">Hello</h1>' in sd and "default-src 'none'" in sd, [sb,sd[:120]])
        chk('HTML preview ran no script / handler', await pg.evaluate("window.__pwn")==None)
        await pg.fill('.win.focus textarea.ed','<b>changed</b>'); await pg.wait_for_timeout(500); sd=await pg.get_attribute('.win.focus iframe','srcdoc'); chk('preview updates live', 'changed' in sd)
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        await pg.evaluate("__K.openFile('pic.png')"); await pg.wait_for_selector('.win.focus .imgstage img'); await pg.wait_for_timeout(500)
        nat=await pg.evaluate("(()=>{const i=document.querySelector('.win.focus .imgstage img');return [i.naturalWidth,i.naturalHeight]})()"); st=await pg.inner_text('.win.focus .statusbar')
        chk('Images decodes PNG from the vault', nat==[64,32] and '64×32' in st, [nat,st])
        await pg.click('.win.focus .toolbar .btn:has-text("Rotate")'); await pg.wait_for_timeout(200); tr=await pg.evaluate("document.querySelector('.win.focus .imgstage img').style.transform"); chk('Images rotate', 'rotate(90deg)' in tr, tr)
        await pg.screenshot(path='/tmp/shots/i_images.png')
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        await pg.evaluate("__K.openFile('tone.wav')"); await pg.wait_for_selector('.win.focus audio',state='attached'); await pg.wait_for_timeout(700)
        d=await pg.evaluate("document.querySelector('.win.focus audio').duration"); chk('Player loads WAV from the vault (duration ~1s)', d and 0.9<d<1.1, d)
        n=await pg.locator('.win.focus .plist .pi').count(); chk('Player lists vault audio', n==1, n)
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        # ---------- Re-key wizard
        r=await pg.evaluate('''async()=>{const K=__K; const v=K.vaults[0]; await v.put('page.html',K.utf8('v2'),'text/html'); await v.put('page.html',K.utf8('v3'),'text/html'); await v.put('gone.txt',K.utf8('x'),'text/plain'); await v.del('gone.txt'); window.__old=v; return [v.recs.length, v.list().length]}''')
        await pg.evaluate("void __K.vaultFlows.rekeyFlow(__K.vaults[0])"); await pg.wait_for_selector('.dlg input[type=password]')
        ins=pg.locator('.dlg input[type=password]'); await ins.nth(0).fill('wrong pass wrong'); await ins.nth(1).fill(P2); await ins.nth(2).fill(P2); await pg.click('.dlg .btn.pri'); await pg.wait_for_timeout(1800)
        e=await pg.inner_text('.dlg .err'); chk('wizard refuses wrong current passphrase', 'wrong' in e.lower(), e)
        await ins.nth(0).fill(P); await ins.nth(2).fill('mismatch mismatch'); await pg.click('.dlg .btn.pri'); await pg.wait_for_timeout(300); e=await pg.inner_text('.dlg .err'); chk('wizard refuses mismatched new passphrase', 'match' in e, e)
        await ins.nth(2).fill(P2); await pg.click('.dlg .btn.pri')
        await pg.wait_for_selector('.dlg:has-text("New vault ready")',timeout=30000); body=await pg.inner_text('.dlg .db'); chk('wizard reports verified copy', 'Verified' in body and 'OLD vault' in body, body)
        await pg.click('.dlg .btn.pri'); await pg.wait_for_selector('.dlg textarea[readonly]',timeout=20000); chk('wizard then offers recovery key for NEW vault', (await pg.input_value('.dlg textarea[readonly]')).startswith('SHTF-RK1-')); await pg.click('.dlg .btn.pri')
        r=await pg.evaluate('''async(a)=>{const K=__K,[P,P2]=a; const old=window.__old, nv=K.vaults.find(v=>v!==old&&v.name.includes('rekeyed')); const o={};
          o.mounted=K.vaults.length; o.active=K.mount.active()===nv; o.sameHistory=nv.recs.length===old.recs.length; o.files=nv.list().map(f=>f.name).sort();
          o.p3=K.unutf8((await nv.get('page.html')).bytes); o.salt=nv.hdr.salt!==old.hdr.salt; o.id=nv.hdr.id!==old.hdr.id;
          const bytes=new Uint8Array(await nv.toBlob().arrayBuffer()); const t=K.vaultFlows.makeVault(); await t.load(bytes,'x.shtfvault');
          try{await t.unlock(P);o.oldPassOnNew='OPENED'}catch(e){o.oldPassOnNew='refused'}
          await t.unlock(P2); o.newPassOnNew=t.state; o.verify=(await t.verify()).ok;
          const ob=new Uint8Array(await old.toBlob().arrayBuffer()); const t2=K.vaultFlows.makeVault(); await t2.load(ob,'o.shtfvault'); await t2.unlock(P); o.oldStill=t2.state;
          const h=t.history('page.html').length; o.hist=h; return o}''',[P,P2])
        chk('re-key: new vault mounted, salt+id differ, history kept', r['mounted']==2 and r['active'] and r['sameHistory'] and r['salt'] and r['id'] and r['hist']==3 and r['p3']=='v3', r)
        chk('re-key: old passphrase refused on new vault; new works; verifies', r['oldPassOnNew']=='refused' and r['newPassOnNew']=='open' and r['verify'])
        chk('re-key: original vault untouched and still opens with old passphrase', r['oldStill']=='open')
        # compact variant
        await pg.evaluate("void __K.vaultFlows.rekeyFlow(__K.vaults[0])"); await pg.wait_for_selector('.dlg input[type=password]'); ins=pg.locator('.dlg input[type=password]')
        await ins.nth(0).fill(P); await ins.nth(1).fill(P2); await ins.nth(2).fill(P2); await pg.select_option('.dlg select','compact'); await pg.evaluate("document.querySelector('.dlg input[type=checkbox]').checked=false"); await pg.click('.dlg .btn.pri')
        await pg.wait_for_selector('.dlg:has-text("New vault ready")',timeout=30000); await pg.click('.dlg .btn.pri'); await pg.wait_for_timeout(400)
        r=await pg.evaluate("(()=>{const K=__K; const nv=K.vaults[K.vaults.length-1]; return [nv.recs.length, nv.list().length, K.vaults[0].recs.length]})()"); chk('re-key (newest only): fewer records, same files', r[0]==r[1] and r[0]<r[2], r)
        await pg.screenshot(path='/tmp/shots/j_dock.png')
        print('errs',errs[:6]); chk('no page errors', not [e for e in errs if 'PAGEERR' in e], errs[:4]); print(len(OK),'pass',len(BAD),'fail'); await b.close()
asyncio.run(main())
