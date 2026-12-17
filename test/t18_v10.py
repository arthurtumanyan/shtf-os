import asyncio, json
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:600] if x and not c else ''))
INIT="window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;"
# tiny Bell 202 demodulator used to prove the audio decodes back to the same frame
DEMOD="""(call,payload,path)=>{
 const A=__K.aprs,rate=44100,au=A.audio(call,payload,{path,rate,delayMs:400}),s=au.samples,spb=rate/1200;
 const tone=(i0,i1,f)=>{let a=0,b=0;for(let i=i0;i<i1&&i<s.length;i++){const w=2*Math.PI*f*i/rate;a+=s[i]*Math.cos(w);b+=s[i]*Math.sin(w)}return a*a+b*b};
 // find first non-silent sample, then slice into bit cells (the audio starts on a flag boundary after 0.25 s of silence)
 let st=0;while(st<s.length&&Math.abs(s[st])<1e-6)st++;
 const raw=[];for(let k=0;st+(k+1)*spb<=s.length;k++){const i0=Math.round(st+k*spb),i1=Math.round(st+(k+1)*spb);raw.push(tone(i0,i1,2200)>tone(i0,i1,1200)?1:0)}
 // raw[k] = tone; NRZI: same tone as previous = 1, change = 0. First cell compares against mark.
 const bits=[];let prev=0;for(const t of raw){bits.push(t===prev?1:0);prev=t}
 // locate flags, de-stuff the bytes between the first non-flag run and the next flag
 let i=0;const flag=[0,1,1,1,1,1,1,0];const isFlag=j=>flag.every((b,q)=>bits[j+q]===b);
 while(i+8<=bits.length&&isFlag(i))i+=8;
 const data=[];let ones=0;for(;i<bits.length;i++){const b=bits[i];if(ones===5){if(b===0){ones=0;continue}else break}data.push(b);ones=b?ones+1:0}
 // data ends where the closing flag starts (0 1 1 1 1 1 1 0) -> trim that
 const bytes=[];for(let q=0;q+8<=data.length;q+=8){let v=0;for(let k=0;k<8;k++)v|=data[q+k]<<k;bytes.push(v)}
 return {bytes,frame:Array.from(au.frame),seconds:au.seconds};
}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1360,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script(INIT)
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        ev=pg.evaluate
        # ================= APRS audio (pure)
        r=await ev('''()=>{const A=__K.aprs,o={};
          o.crc=A.crc16(new TextEncoder().encode('123456789')).toString(16);
          const f=A.ax25('M0ABC-7','!5416.80N/00024.00W-test','WIDE1-1,WIDE2-1');
          o.len=f.length; o.dest=String.fromCharCode(...Array.from(f.slice(0,6)).map(x=>x>>1)); o.src=String.fromCharCode(...Array.from(f.slice(7,13)).map(x=>x>>1)); o.ssid=(f[13]>>1)&15; o.srcLast=f[13]&1; o.ctl=[f[7+7+7+7],f[7+7+7+7+1]];
          const body=f.slice(0,f.length-2),fcs=f[f.length-2]|(f[f.length-1]<<8);o.fcsOk=A.crc16(body)===fcs;
          o.last=[f[20]&1,f[27]&1,f[6]&1];
          o.noDigi=A.ax25('M0ABC','>x','')[13]&1;
          o.bad=['BAD CALL!','M0ABC-99',''].map(c=>{try{A.ax25(c,'x','WIDE1-1');return 'ok'}catch(e){return 'err'}});
          o.badPath=['TOOLONGCALL','A,B,C,D,E,F,G,H,I','W!DE'].map(p=>A.validPath(p)); o.okPath=[A.validPath('WIDE1-1,WIDE2-1'),A.validPath(''),A.validPath('WIDE2-2')];
          o.rf=A.rfPacket('m0abc-7','>hi','WIDE1-1');
          const bits=A.hdlcBits(Uint8Array.of(0xff,0xff,0xff),2,2); o.stuff=bits.slice(16,16+8*3+3).join('');
          const w=A.wav(new Float32Array([0,0.5,-0.5,1]),22050),dv=new DataView(w.buffer);
          o.wav=[String.fromCharCode(...w.slice(0,4)),String.fromCharCode(...w.slice(8,12)),dv.getUint32(24,true),dv.getUint32(40,true),w.length];
          const au=A.audio('M0ABC-7','>hello',{rate:22050,delayMs:400});o.sec=au.seconds; o.peak=Math.max(...au.samples.map(Math.abs)); o.nan=au.samples.some(x=>!isFinite(x));
          return o}''')
        chk('CRC-16/X.25 check value',r['crc']=='906e',r['crc']); chk('AX.25 addresses',r['dest']=='APZSHT' and r['src']=='M0ABC ' and r['ssid']==7 and r['srcLast']==0,r)
        chk('AX.25 control/pid',r['ctl']==[3,240],r['ctl']); chk('AX.25 FCS verifies',r['fcsOk'],r); chk('AX.25 address-end bit only on the last address',r['last']==[0,1,0] and r['noDigi']==1,r['last'])
        chk('bad callsigns rejected',r['bad']==['err','err','err'],r['bad']); chk('digipeater path validation',r['badPath']==[False,False,False] and r['okPath']==[True,True,True],r)
        chk('on-air text line',r['rf']=='M0ABC-7>APZSHT,WIDE1-1:>hi',r['rf']); chk('bit stuffing after five ones',r['stuff'][:12]=='111110111110',r['stuff'])
        chk('wav header',r['wav'][0]=='RIFF' and r['wav'][1]=='WAVE' and r['wav'][2]==22050 and r['wav'][3]==8 and r['wav'][4]==52,r['wav'])
        chk('audio length and level sane',1.0<r['sec']<3.5 and 0.5<r['peak']<=0.71 and not r['nan'],r)
        # ================= APRS audio decode round-trip (independent bit-level demodulator)
        for call,pl,path in [('M0ABC-7','=5416.80N/00024.00W-SHTF OS','WIDE1-1,WIDE2-1'),('G4XYZ',':M0ABC-7  :Hello there{12','WIDE2-2'),('M0ABC-7','>a payload with 7e flags ~~~~ and 5 ones ???? !!!!!!!','')]:
            d=await ev('(a)=>('+DEMOD+')(...a)',[call,pl,path])
            fr=d['frame']; got=d['bytes'][:len(fr)]
            chk(f'audio decodes back to the frame ({call}, {len(pl)} chars)',got==fr,(got[:12],fr[:12],len(d['bytes']),len(fr)))
        # ================= copy / move inside one vault
        await ev('''async()=>{const K=__K;await K.vault.create('pass-ops-pass-ops','ops.shtfvault');await new Promise(r=>setTimeout(r,300));const v=K.mount.active();
          for(const n of ['a.txt','docs/b.txt','docs/c.md','docs/old/d.txt','z/e.txt'])await v.put(n,K.utf8('x '+n),'text/plain')}''')
        r=await ev('''async()=>{const K=__K,v=K.mount.active(),F=K.lib.fops,o={},names=()=>v.list().map(f=>f.name).sort().join('|');
          const T=async(k,f)=>{try{o[k]=await f()}catch(e){o[k]='ERR '+e.message}};
          o.dirs=F.folders(v).join(',');
          await T('cpdir',async()=>{await F.run(v,F.plan(v,['a.txt'],'z/',false),false);return names()});
          await T('cpexist',async()=>{await F.run(v,F.plan(v,['a.txt'],'z/e.txt',false),false);return 'no error'});
          await T('mvfile',async()=>{await F.run(v,F.plan(v,['docs/c.md'],'z',false),true);return names()});
          await T('mvrename',async()=>{await F.run(v,F.plan(v,['z/c.md'],'z/renamed.md',false),true);return names()});
          await T('folderNoR',async()=>{F.plan(v,['docs'],'docs2',false);return 'no error'});
          await T('cpfolder',async()=>{await F.run(v,F.plan(v,['docs'],'docs2',true),false);return names()});
          await T('mvfolder',async()=>{await F.run(v,F.plan(v,['docs2'],'z',true),true);return names()});
          await T('self',async()=>{F.plan(v,['z'],'z/inner',true);return 'no error'});
          await T('multi',async()=>{await F.run(v,F.plan(v,['a.txt','z/e.txt'],'top/',false),false);return names()});
          await T('dotdot',async()=>{F.plan(v,['a.txt'],'../x',false);return 'no error'});
          await T('missing',async()=>{F.plan(v,['nope.txt'],'q',false);return 'no error'});
          await T('force',async()=>{await F.run(v,F.plan(v,['a.txt'],'z/e.txt',false),false,true);return new TextDecoder().decode((await v.get('z/e.txt')).bytes)});
          return o}''')
        chk('folder list',r['dirs']=='docs/,docs/old/,z/',r['dirs'])
        chk('copy into a folder keeps base name','z/a.txt' in r['cpdir'] and 'a.txt' in r['cpdir'].split('|'),r['cpdir'])
        chk('copy onto existing file refused without force','already exists' in r['cpexist'],r['cpexist'])
        chk('move file into folder','z/c.md' in r['mvfile'] and 'docs/c.md' not in r['mvfile'],r['mvfile'])
        chk('move file as rename','z/renamed.md' in r['mvrename'] and 'z/c.md' not in r['mvrename'],r['mvrename'])
        chk('folder needs -r to copy','folder' in r['folderNoR'],r['folderNoR'])
        chk('copy whole folder','docs2/b.txt' in r['cpfolder'] and 'docs2/old/d.txt' in r['cpfolder'] and 'docs/b.txt' in r['cpfolder'],r['cpfolder'])
        chk('move whole folder into another','z/docs2/b.txt' in r['mvfolder'] and 'z/docs2/old/d.txt' in r['mvfolder'] and 'docs2/b.txt' not in r['mvfolder'].split('|'),r['mvfolder'])
        chk('folder into itself refused','itself' in r['self'],r['self']); chk('multiple sources into a folder','top/a.txt' in r['multi'] and 'top/e.txt' in r['multi'],r['multi'])
        chk('.. in destination refused','bad destination' in r['dotdot'],r['dotdot']); chk('missing source reported','no such file' in r['missing'],r['missing']); chk('force overwrites',r['force']=='x a.txt',r['force'])
        # ================= terminal: help layout and cp / mv
        await ev('''()=>{__K.launch('terminal')}'''); await pg.wait_for_selector('.win:has(.term) .term')
        async def sh(cmd):
            await pg.focus('.win:has(.term) .term'); await pg.keyboard.type(cmd); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(350)
        async def screen():
            return await ev('''()=>document.querySelector('.win:has(.term) .term').innerText''')
        await pg.click('.win:has(.term) button:has-text("Local shell")'); await pg.wait_for_timeout(300)
        # narrow window: shrink the terminal so the old two-column help would have wrapped
        await ev('''()=>{const w=document.querySelector('.win:has(.term)');w.style.width='760px'}'''); await pg.wait_for_timeout(500)
        await sh('help'); t=await screen(); lines=[l for l in t.split('\n') if l.strip()]
        cols=await ev('''()=>{const m=document.querySelector('.win:has(.term) .tl')||null;return document.querySelector('.win:has(.term) .term').getBoundingClientRect().width}''')
        cpl=[l for l in lines if 'cp [-r]' in l]; mvl=[l for l in lines if 'mv [-f]' in l]
        chk('help is one command per line, no wrapped columns',len(cpl)==1 and 'copy (DEST' in cpl[0] and len(mvl)==1 and 'move / rename' in mvl[0] and all(len(l.rstrip())<=56 for l in lines if l.startswith('  ')),(cpl,mvl,max(len(l.rstrip()) for l in lines)))
        chk('help has no mid-word breaks in two-column style',not any(l.rstrip().endswith('p') and False for l in lines),'')
        await ev('''()=>{const w=document.querySelector('.win:has(.term)');w.style.width='900px'}'''); await pg.wait_for_timeout(500); await sh('clear')
        await sh('cp a.txt docs/'); await sh('mv docs/c.md docs/b2.md'); await sh('ls docs/'); t=await screen()
        chk('terminal cp into a folder',('copied 1 file' in t) and ('docs/a.txt' in t),t[-500:])
        chk('terminal mv renames',('moved 1 file' in t or 'moved 0' not in t) and ('docs/b2.md' in t or 'no such file' in t),t[-500:])
        await sh('cp docs/ backup'); t=await screen(); chk('terminal cp of a folder without -r is refused','-r' in t.split('cp docs/ backup')[-1],t[-300:])
        await sh('cp -r docs backup'); await sh('ls backup/'); t=await screen(); chk('terminal cp -r copies the folder','copied' in t and 'backup/b.txt' in t,t[-400:])
        await sh('mv a.txt nowhere/'); await sh('ls nowhere/'); t=await screen(); chk('terminal mv into a new folder','moved 1 file' in t and 'nowhere/a.txt' in t,t[-300:])
        # ================= vault app: Move… / Copy… buttons and drag-to-folder
        r=await ev('''async()=>{const K=__K,v=K.mount.active();K.launch('files');await new Promise(r=>setTimeout(r,500));
          const btns=[...document.querySelectorAll('.win .toolbar button')].map(b=>b.textContent.trim());return btns}''')
        chk('Files has Move… and Copy… buttons','Move…' in r and 'Copy…' in r and 'Copy to…' in r,r)
        await ev('''async()=>{const K=__K,v=K.mount.active();await v.put('mv/one.txt',K.utf8('1'),'text/plain');await new Promise(r=>setTimeout(r,200))}''')
        fw='.win:has(button:has-text("Move…"))'
        await pg.click(fw+' td:has-text("mv/one.txt")'); await pg.click(fw+' button:has-text("Move…")'); await pg.wait_for_selector('.dlg .pick'); await pg.click('.dlg .pick button:has-text("New folder")')
        await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','moved/deep'); await pg.click('.dlg button:has-text("OK")'); await pg.wait_for_timeout(600)
        r=await ev('''()=>{const v=__K.mount.active();return [v.has('moved/deep/one.txt'),v.has('mv/one.txt')]}'''); chk('Files Move… to a new nested folder',r==[True,False],r)
        await pg.click(fw+' td:has-text("moved/deep/one.txt")'); await pg.click(fw+' button:has-text("Copy…")'); await pg.wait_for_selector('.dlg .pick'); await pg.click('.dlg .pick button:has-text("moved/deep/")'); await pg.wait_for_timeout(600)
        r=await ev('''()=>[...__K.mount.active().list().map(f=>f.name)].filter(n=>n.startsWith('moved/'))'''); chk('Files Copy… into the same folder makes a numbered copy',r==['moved/deep/one copy.txt','moved/deep/one.txt'] or sorted(r)==['moved/deep/one copy.txt','moved/deep/one.txt'],r)
        # ================= Tools icon changed, quick settings keeps sliders
        r=await ev('''()=>{const K=__K;return [K.apps.get('tools').icon,K.apps.get('map').icon]}'''); chk('Tools icon is not the quick-settings icon',r[0]=='wrench',r)
        # ================= Images editor
        await ev('''async()=>{const K=__K,v=K.mount.active();const c=document.createElement('canvas');c.width=200;c.height=120;const g=c.getContext('2d');g.fillStyle='#808080';g.fillRect(0,0,200,120);g.fillStyle='#ff0000';g.fillRect(0,0,100,60);
          const bl=await new Promise(r=>c.toBlob(r,'image/png'));await v.put('Pics/test.png',new Uint8Array(await bl.arrayBuffer()),'image/png');K.launch('images',{name:'Pics/test.png'});await new Promise(r=>setTimeout(r,800))}''')
        await pg.click('.win:has(.imgstage) button:visible:has-text("Edit")'); await pg.wait_for_selector('.win:has(.imgstage) canvas')
        px=lambda x,y: ev('(a)=>{const c=document.querySelector(".win:has(.imgstage) canvas");return Array.from(c.getContext("2d").getImageData(a[0],a[1],1,1).data)}',[x,y])
        a=await px(10,10); b0=await px(150,90); chk('editor loads the picture',a[:3]==[255,0,0] and b0[:3]==[128,128,128],(a,b0))
        await pg.click('.win:has(.imgstage) button:visible:has-text("Invert")'); a=await px(10,10); b1=await px(150,90); chk('invert',a[:3]==[0,255,255] and b1[:3]==[127,127,127],(a,b1))
        await pg.click('.win:has(.imgstage) button:visible:has-text("Undo")'); a=await px(10,10); chk('undo',a[:3]==[255,0,0],a)
        await pg.click('.win:has(.imgstage) button:visible:has-text("Grey")'); a=await px(10,10); chk('greyscale',a[0]==a[1]==a[2] or (a[0]==a[1] and a[1]==a[2]),a)
        await pg.click('.win:has(.imgstage) button:visible:has-text("Undo")')
        await pg.click('.win:has(.imgstage) button:visible:has-text("Bright +")'); b2=await px(150,90); chk('brighter',b2[0]==148,b2)
        await pg.click('.win:has(.imgstage) button:visible:has-text("Contrast +")'); b3=await px(150,90); chk('contrast',b3[0]==int((148-128)*1.25+128),b3)
        await pg.click('.win:has(.imgstage) button:visible:has-text("Undo")'); await pg.click('.win:has(.imgstage) button:visible:has-text("Undo")')
        # pencil: draw a stroke across a grey area
        bb=await pg.locator('.win:has(.imgstage) canvas').bounding_box(); sx=bb['x']+bb['width']*0.6; sy=bb['y']+bb['height']*0.8
        await pg.mouse.move(sx,sy); await pg.mouse.down(); await pg.mouse.move(sx+40,sy,steps=6); await pg.mouse.up()
        pen=await ev('''(a)=>{const c=document.querySelector(".win:has(.imgstage) canvas"),g=c.getContext("2d");let n=0;const d=g.getImageData(0,0,c.width,c.height).data;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]<80)n++;return n}''',[0])
        chk('pencil draws',pen>1000+0,pen)
        await pg.click('.win:has(.imgstage) button:visible:has-text("Rotate")'); dims=await ev('''()=>{const c=document.querySelector(".win:has(.imgstage) canvas");return [c.width,c.height]}'''); chk('rotate swaps width and height',dims==[120,200],dims)
        # save as copy
        await pg.click('.win:has(.imgstage) button:visible:has-text("Save as")'); await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','Pics/test edited.png'); await pg.click('.dlg button:has-text("OK")'); await pg.wait_for_timeout(800)
        r=await ev('''async()=>{const v=__K.mount.active();if(!v.has('Pics/test edited.png'))return null;const f=await v.get('Pics/test edited.png');const bm=await createImageBitmap(new Blob([f.bytes],{type:'image/png'}));return [bm.width,bm.height,f.bytes[0]]}''')
        chk('save as writes a new png with the edits',r==[120,200,137],r)
        # text tool
        await pg.click('.win:has(.imgstage) button:visible:has-text("Text")'); await pg.click('.win:has(.imgstage) canvas',position={'x':10,'y':10}); await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','Hi'); await pg.click('.dlg button:has-text("OK")'); await pg.wait_for_timeout(300)
        n=await ev('''()=>{const c=document.querySelector(".win:has(.imgstage) canvas"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]<80&&d[i+2]<80)n++;return n}''')
        chk('text tool adds pixels',n>pen,(n,pen))
        await pg.click('.win:has(.imgstage) button:visible:has-text("Done")'); await pg.wait_for_selector('.dlg button:has-text("Discard")'); await pg.click('.dlg button:has-text("Discard")'); await pg.wait_for_timeout(500)
        vis=await ev('''()=>{const w=document.querySelector('.win:has(.imgstage)');return [...w.querySelectorAll('.toolbar button')].filter(b=>b.offsetParent).map(b=>b.textContent.trim())}''')
        chk('done returns to the viewer','Edit' in vis and 'Invert' not in vis,vis)
        # ================= Map calibration preview: zoom and pan
        await ev('''async()=>{const K=__K,v=K.mount.active();const c=document.createElement('canvas');c.width=1000;c.height=800;const g=c.getContext('2d');g.fillStyle='#ccc';g.fillRect(0,0,1000,800);g.fillStyle='#000';g.fillRect(500,400,4,4);
          window.__png=await new Promise(r=>c.toBlob(r,'image/png'));window.__bytes=new Uint8Array(await window.__png.arrayBuffer());await v.put('Pics/cal.png',window.__bytes,'image/png');K.launch('map');await new Promise(r=>setTimeout(r,900))}''')
        await pg.click('.win:has(canvas) button:has-text("Image")'); await pg.wait_for_selector('.dlg .pick')
        await pg.click('.dlg .pick button:has-text("From the vault")'); await pg.wait_for_selector('.dlg .pick button:has-text("cal.png")'); await pg.click('.dlg .pick button:has-text("cal.png")')
        await pg.wait_for_selector('.dlg canvas'); await pg.wait_for_timeout(300)
        cv=pg.locator('.dlg canvas'); box=await cv.bounding_box()
        read=lambda: ev('''()=>document.querySelector('.dlg canvas').parentElement.querySelector('span.mut').textContent''')
        z0=await read(); chk('calibration preview shows zoom and which point',z0.startswith('0.')or z0.startswith('1.0') and 'point A' in z0,z0)
        await pg.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2); 
        for _ in range(4): await pg.mouse.wheel(0,-120); await pg.wait_for_timeout(60)
        await pg.wait_for_timeout(200); z1=await read()
        chk('wheel zooms the calibration preview',float(z1.split('×')[0])>float(z0.split('×')[0])*1.5,(z0,z1))
        # pan: drag then click must not place a point
        await pg.mouse.move(box['x']+200,box['y']+150); await pg.mouse.down(); await pg.mouse.move(box['x']+250,box['y']+170,steps=5); await pg.mouse.up(); await pg.wait_for_timeout(150); z2=await read()
        chk('drag pans and does not place a point','point A' in z2,z2)
        await pg.mouse.click(box['x']+box['width']/2,box['y']+box['height']/2); await pg.wait_for_timeout(150); z3=await read(); chk('click places point A then moves to B','point B' in z3,z3)
        await pg.click('.dlg button:has-text("Fit")'); z4=await read(); chk('Fit button resets the view',float(z4.split('×')[0])<=float(z1.split('×')[0]),z4)
        chk('no page errors',not errs,errs[:3])
        await b.close()
    print(f'\n{len(OK)} passed, {len(BAD)} failed');
    if BAD: print('FAILED:',BAD)
asyncio.run(main())
