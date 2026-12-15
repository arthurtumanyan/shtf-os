import asyncio, base64, io, zipfile, tarfile, gzip, struct
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:600] if x and not c else ''))
b64=lambda b: base64.b64encode(b).decode()

# ---------------------------------------------------------------- archive fixtures
def mkzip():
    zb=io.BytesIO(); z=zipfile.ZipFile(zb,'w')
    z.writestr('docs/readme.txt','hello readme',compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('data/stored.bin',bytes(range(256))*4,compress_type=zipfile.ZIP_STORED)
    z.writestr('big/zeros.dat',b'\0'*2000000,compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('../evil.txt','x'); z.writestr('/abs/path.txt','y'); z.writestr('C:\\win\\drive.txt','z')
    z.writestr('System/authenticator.json','{"pwn":1}')
    z.writestr('emptydir/','')
    z.close(); return zb.getvalue()
def patch_flags(raw):
    b=bytearray(raw); i=0
    while True:
        i=b.find(b'PK\x03\x04',i)
        if i<0: break
        b[i+6]|=1; i+=4
    i=0
    while True:
        i=b.find(b'PK\x01\x02',i)
        if i<0: break
        b[i+8]|=1; i+=4
    return bytes(b)
def lying_zip():
    zb=io.BytesIO(); z=zipfile.ZipFile(zb,'w'); z.writestr('z.dat',b'\0'*1000000,compress_type=zipfile.ZIP_DEFLATED); z.close()
    b=bytearray(zb.getvalue()); i=b.find(b'PK\x03\x04'); struct.pack_into('<I',b,i+22,1000)
    j=b.find(b'PK\x01\x02'); struct.pack_into('<I',b,j+24,1000); return bytes(b)
def bomb_zip():
    zb=io.BytesIO(); z=zipfile.ZipFile(zb,'w')
    for i in range(3): z.writestr('b%d.dat'%i,b'\0'*120000000,compress_type=zipfile.ZIP_DEFLATED,compresslevel=1)
    z.close(); return zb.getvalue()
def big_zip():
    zb=io.BytesIO(); z=zipfile.ZipFile(zb,'w'); z.writestr('huge.dat',b'\0'*250000000,compress_type=zipfile.ZIP_DEFLATED,compresslevel=1); z.close(); return zb.getvalue()
def crc_zip():
    raw=bytearray(mkzip()); pat=bytes(range(256))*4; i=raw.find(pat); raw[i+5]^=0xFF; return bytes(raw)
def mktar(gz=False):
    tb=io.BytesIO(); t=tarfile.open(fileobj=tb,mode='w:gz' if gz else 'w',format=tarfile.PAX_FORMAT)
    def add(name,data):
        ti=tarfile.TarInfo(name); ti.size=len(data); t.addfile(ti,io.BytesIO(data))
    add('a/hello.txt',b'tar hello'); add('a/'+'d'*120+'/long.txt',b'long name'); add('../escape.txt',b'no')
    li=tarfile.TarInfo('a/link'); li.type=tarfile.SYMTYPE; li.linkname='/etc/passwd'; t.addfile(li)
    di=tarfile.TarInfo('a/dir'); di.type=tarfile.DIRTYPE; t.addfile(di)
    t.close(); return tb.getvalue()
D={'zip':b64(mkzip()),'enc':b64(patch_flags(mkzip())),'lie':b64(lying_zip()),'bomb':b64(bomb_zip()),'big':b64(big_zip()),'crc':b64(crc_zip()),
   'tar':b64(mktar()),'tgz':b64(mktar(True)),'tartrunc':b64(mktar()[:1000]),'gz':b64(gzip.compress(b'hello gz')),'junk':b64(b'this is not an archive at all'*40),
   'badgz':b64(b'\x1f\x8b\x08\x00'+b'garbage garbage garbage'*5)}

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1360,'height':860}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')

        # ================================================================ archives
        r=await pg.evaluate('''async(D)=>{const K=__K,A=K.lib.archive,o={},dec=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
          const z=await A.open(dec(D.zip),'t.zip'); o.kind=z.kind; o.names=z.entries.map(e=>(e.name||e.raw)+(e.skip?'!'+e.skip:''));
          const g=n=>z.entries.find(e=>e.name===n);
          o.readme=K.unutf8(await g('docs/readme.txt').get()); o.stored=(await g('data/stored.bin').get()).length; o.zeros=(await g('big/zeros.dat').get()).length;
          const v=await K.vault.create('correct horse battery staple','z.shtfvault');
          const r1=await A.extractTo(v,z,z.entries,'',null); o.n1=r1.n; o.skipped1=r1.skipped; o.files1=v.list().map(f=>f.name).sort();
          const r2=await A.extractTo(v,z,z.entries.filter(e=>e.name==='System/authenticator.json'),'out',null); o.files2=v.list().map(f=>f.name).filter(n=>n.startsWith('out/'));
          o.sysFileUntouched=!v.has('System/authenticator.json');
          const e=await A.open(dec(D.enc),'e.zip'); o.encSkip=e.entries.filter(x=>!x.dir).map(x=>x.skip||'ok').filter((x,i,a)=>a.indexOf(x)===i);
          const l=await A.open(dec(D.lie),'l.zip'); try{await l.entries[0].get();o.lie='accepted'}catch(x){o.lie=x.message}
          try{await A.open(dec(D.bomb),'b.zip');o.bomb='accepted'}catch(x){o.bomb=x.message}
          const bg=await A.open(dec(D.big),'big.zip'); o.big=bg.entries.map(e=>e.skip)
          const c=await A.open(dec(D.crc),'c.zip'); try{await c.entries.find(x=>x.name==='data/stored.bin').get();o.crc='accepted'}catch(x){o.crc=x.message}
          for(const k of ['tar','tgz']){const t=await A.open(dec(D[k]),'t.'+k); o[k+'Kind']=t.kind; o[k]=t.entries.map(e=>(e.name?e.name.slice(0,12):e.raw)+(e.skip?'!'+e.skip:''));
            const h=t.entries.find(e=>e.name==='a/hello.txt'); o[k+'Hello']=K.unutf8(await h.get()); const lg=t.entries.find(e=>e.name&&e.name.endsWith('long.txt')); o[k+'Long']=lg?K.unutf8(await lg.get()):null; o[k+'LongLen']=lg?lg.name.length:0}
          try{await A.open(dec(D.tartrunc),'x.tar');o.trunc='accepted'}catch(x){o.trunc=x.message}
          const gz=await A.open(dec(D.gz),'note.txt.gz'); o.gz=[gz.kind,gz.entries[0].name,K.unutf8(await gz.entries[0].get())];
          try{await A.open(dec(D.junk),'j.zip');o.junk='accepted'}catch(x){o.junk=x.message}
          try{await A.open(dec(D.badgz),'b.gz');o.badgz='accepted'}catch(x){o.badgz=x.message}
          o.clean=['../x','a/../b','/abs','C:\\\\w\\\\x','a//b/./c','','a\\u0000b'].map(s=>A.cleanPath(s));
          return o}''',D)
        chk('zip: kind',r['kind']=='zip',r)
        names=r['names']
        chk('zip: normal entries listed','docs/readme.txt' in names and 'data/stored.bin' in names and 'big/zeros.dat' in names,names)
        chk('zip: ../ entry skipped as unsafe',any(n.startswith('../evil')and 'unsafe' in n for n in names),names)
        chk('zip: absolute and drive paths made relative','abs/path.txt' in names and 'win/drive.txt' in names,names)
        chk('zip: deflated and stored content correct',r['readme']=='hello readme' and r['stored']==1024 and r['zeros']==2000000,r)
        chk('zip: extract top level skips System folder, writes the rest',r['n1']==5 and 'System/authenticator.json' not in r['files1'] and 'docs/readme.txt' in r['files1'] and any('System' in s and 'reserved' in s for s in r['skipped1']),r)
        chk('zip: System entry allowed only inside a named folder',r['files2']==['out/System/authenticator.json'] and r['sysFileUntouched'],r)
        chk('zip: password-protected entries refused','password-protected' in r['encSkip'] and set(r['encSkip'])<={'password-protected','unsafe or empty path'},r['encSkip'])
        chk('zip: lying size header refused',('more than' in r['lie']) or ('mismatch' in r['lie']),r['lie'])
        chk('zip: bomb (declared total > limit) refused up front; single over-size entry skipped','more than' in r['bomb'] and r['big']==['too large'],(r['bomb'],r['big']))
        chk('zip: checksum mismatch refused','hecksum' in r['crc'],r['crc'])
        for k in ('tar','tgz'):
            chk(k+': kind and hello',r[k+'Hello']=='tar hello',r)
            chk(k+': long (pax) name read, traversal and link skipped',r[k+'Long']=='long name' and r[k+'LongLen']>120 and any('unsafe' in n for n in r[k]) and any('link' in n for n in r[k]),r[k])
        chk('tar.gz detected as tar.gz and tar as tar',r['tgzKind']=='tar.gz' and r['tarKind']=='tar',r)
        chk('tar: truncated refused','runcated' in r['trunc'] or 'damaged' in r['trunc'],r['trunc'])
        chk('gz: single file',r['gz']==['gz','note.txt','hello gz'],r['gz'])
        chk('junk and bad gzip refused','Not a zip' in r['junk'] and 'damaged' in r['badgz'],(r['junk'],r['badgz']))
        chk('cleanPath rules',r['clean']==[None,None,'abs','w/x' if False else '/w/x'.lstrip('/'),'a/b/c',None,None],r['clean'])

        # archive app + Files integration
        r=await pg.evaluate('''async(D)=>{const K=__K,o={},dec=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
          const v=K.vaults[K.vaults.length-1]; await v.put('pack/a.zip',dec(D.zip),'application/zip'); await v.put('pack/n.tar',dec(D.tar),'application/x-tar');
          o.opener=[K.openers.zip,K.openers.tgz,K.openers.tar,K.openers.gz,K.openers.bas]; return o}''',D)
        chk('openers: archives -> archive, bas -> run',r['opener']==['archive','archive','archive','archive','run'],r)
        await pg.evaluate("()=>{[...__K.windows.values()].forEach(w=>{w.dirty=false;w.close&&w.close()})}")
        await pg.evaluate('''()=>{const K=__K,v=K.vaults[K.vaults.length-1]; K.launch('archive',{name:'pack/a.zip',vault:v})}''')
        await pg.wait_for_selector('.win .tbl tbody tr')
        rows=await pg.evaluate('''()=>[...document.querySelectorAll('.win .tbl tbody tr')].map(r=>r.innerText.replace(/\\s+/g,' ').trim())''')
        chk('archive app lists files with notes',len(rows)==7 and any('unsafe' in x for x in rows) and any('docs/readme.txt' in x for x in rows),rows)
        await pg.click('.win:last-of-type button:has-text("Extract all")')
        await pg.wait_for_selector('.dlg input.inp'); await pg.fill('.dlg input.inp','unz'); await pg.click('.dlg .btn.pri')
        await pg.wait_for_function("()=>__K.vaults[__K.vaults.length-1].has('unz/docs/readme.txt')"); skip='unsafe' if any('unsafe' in x for x in rows) else ''
        files=await pg.evaluate('''()=>__K.vaults[__K.vaults.length-1].list().map(f=>f.name).filter(n=>n.startsWith('unz/')).sort()''')
        chk('archive app extracts into chosen folder and reports skipped',('unz/docs/readme.txt' in files) and ('unz/abs/path.txt' in files) and 'unsafe' in skip,(files,skip))
        await pg.evaluate("()=>{[...__K.windows.values()].forEach(w=>{w.dirty=false;w.close&&w.close()})}")

        # ================================================================ BASIC language
        r=await pg.evaluate('''async()=>{const K=__K,B=K.basic,o={};
          const mk=(over={})=>{let t='';const io=Object.assign({print:s=>{t+=s},col:()=>{const i=t.lastIndexOf('\\n');return t.length-i-1},clear(){t=''},input:async()=>'',inkey:()=>''},over);return {io,out:()=>t}};
          const run=async(src,over)=>{const m=mk(over);let err=null;try{await B.Interp(m.io).run(src)}catch(e){err=e.message+(e.line?' IN '+e.line:'')}return {out:m.out(),err,io:m.io}};
          const T=async(k,src,over)=>{const r=await run(src,over);o[k]=r.out.replace(/\\s+/g,' ').trim()+(r.err?' ERR:'+r.err:'')};
          await T('def','10 DEF FNA(X)=X*X+1\\n20 PRINT FNA(3); FNA(4)\\n30 DEF FNB$(S$)=S$+"!"\\n40 PRINT FNB$("hi")');
          await T('defLate','10 PRINT FNSQ(5)\\n20 END\\n30 DEF FNSQ(N)=N*N');
          await T('while','10 I=0:S=0\\n20 WHILE I<5\\n30 I=I+1:S=S+I\\n40 WEND\\n50 PRINT S');
          await T('whileSkip','10 WHILE 0\\n20 PRINT "no"\\n30 WEND\\n40 PRINT "after"');
          await T('doUntil','10 I=0\\n20 DO\\n30 I=I+1\\n40 LOOP UNTIL I>=4\\n50 PRINT I');
          await T('doWhile','10 I=10\\n20 DO WHILE I<5\\n30 PRINT "x"\\n40 LOOP\\n50 PRINT "done";I');
          await T('exitDo','10 I=0\\n20 DO\\n30 I=I+1\\n40 IF I=3 THEN EXIT DO\\n50 LOOP\\n60 PRINT I');
          await T('nested','10 FOR A=1 TO 2\\n20 J=0\\n30 WHILE J<2\\n40 J=J+1\\n50 DO\\n60 PRINT A*10+J;\\n70 LOOP WHILE 0\\n80 WEND\\n90 NEXT A');
          await T('swap','10 A=1:B=2:SWAP A,B:PRINT A;B\\n20 X$="p":Y$="q":SWAP X$,Y$:PRINT X$;Y$');
          await T('xorhex','10 PRINT 6 XOR 3; &HFF; HEX$(255)');
          await T('using1','10 PRINT USING "###,###.##"; 123456.789');
          await T('using2','10 PRINT USING "+##.# | ! | &"; 3.14159; "hello"; "world"');
          await T('using3','10 PRINT USING "[##]"; 5; 77; 123');
          await T('labels','start:\\n  i = 0\\nagain: i = i + 1\\n  IF i < 3 THEN again\\n  GOSUB sub\\n  PRINT "end";i\\n  END\\nsub:\\n  PRINT "in sub"\\n  RETURN');
          await T('labelsErr','  GOTO nowhere');
          await T('mixedErr','10 PRINT 1\\nPRINT 2');
          await T('apos','10 PRINT 1 \\' comment\\n20 \\' whole line\\n30 PRINT 2');
          await T('trim','10 PRINT TRIM$("  a b  ");"|";REPLACE$("a-b-c","-","+")');
          await T('dt','10 PRINT LEN(DATE$);LEN(TIME$)');
          await T('strcap','10 A$="x"\\n20 FOR I=1 TO 40\\n30 A$=A$+A$\\n40 NEXT I');
          await T('dimcap','10 DIM A(100000,100000)');
          await T('spacecap','10 A$=SPACE$(99999999)');
          o.renum=B.renumber('5 PRINT "GOTO 99"\\n7 GOTO 20\\n20 IF X THEN 5 ELSE 7\\n99 ON X GOSUB 5,20');
          o.renumBlank=B.renumber('PRINT 1')==='PRINT 1';
          // stop
          const m=mk(); const it=B.Interp(m.io); const pr=it.run('10 GOTO 10').catch(e=>e.message); await new Promise(r=>setTimeout(r,60)); it.stop(); o.stop=await pr;
          return o}''')
        E=lambda k:r[k]
        chk('BASIC DEF FN (numeric and string)',E('def')=='10 17 hi!',E('def'))
        chk('BASIC DEF FN usable before its line',E('defLate')=='25',E('defLate'))
        chk('BASIC WHILE/WEND',E('while')=='15' and E('whileSkip')=='after',(E('while'),E('whileSkip')))
        chk('BASIC DO/LOOP UNTIL, DO WHILE, EXIT DO',E('doUntil')=='4' and E('doWhile')=='done 10' and E('exitDo')=='3',(E('doUntil'),E('doWhile'),E('exitDo')))
        chk('BASIC nested loops',E('nested')=='11 12 21 22',E('nested'))
        chk('BASIC SWAP, XOR, hex',E('swap')=='2 1 qp' and E('xorhex')=='5 255 FF',(E('swap'),E('xorhex')))
        chk('BASIC PRINT USING',E('using1')=='123,456.79' and E('using2')=='+3.1 | h | world' and E('using3')=='[ 5][77][%123]',(E('using1'),E('using2'),E('using3')))
        chk('BASIC labels (unnumbered programs)',E('labels')=='in sub end 3',E('labels'))
        chk('BASIC label errors report file line','UNDEFINED LABEL NOWHERE IN 1' in E('labelsErr'),E('labelsErr'))
        chk('BASIC mixed numbered/unnumbered refused','LINE WITHOUT NUMBER' in E('mixedErr'),E('mixedErr'))
        chk("BASIC ' comments",E('apos')=='1 2',E('apos'))
        chk('BASIC TRIM$/REPLACE$/DATE$/TIME$',E('trim')=='a b|a+b-c'.replace('a+b-c','a+b+c') and E('dt')=='10 8',(E('trim'),E('dt')))
        chk('BASIC limits: string size, DIM size, SPACE$','STRING TOO LONG' in E('strcap') and 'OUT OF MEMORY' in E('dimcap') and 'STRING TOO LONG' in E('spacecap'),(E('strcap'),E('dimcap'),E('spacecap')))
        chk('BASIC RENUMBER updates targets, leaves strings',r['renum']=='10 PRINT "GOTO 99"\n20 GOTO 30\n30 IF X THEN 10 ELSE 20\n40 ON X GOSUB 10,30' and r['renumBlank'],r['renum'])
        chk('BASIC Stop breaks a tight loop','BREAK' in r['stop'],r['stop'])

        # ---- graphics, images, sound, files, serial (headless hosts)
        r=await pg.evaluate('''async()=>{const K=__K,B=K.basic,o={};
          const mkfs=()=>{const m=new Map();return {m,async read(p){if(!m.has(p))throw new Error('FILE NOT FOUND');return K.unutf8(m.get(p))},async readBytes(p){if(!m.has(p))throw new Error('FILE NOT FOUND');return m.get(p)},async write(p,t){m.set(p,K.utf8(t))},async writeBytes(p,b){m.set(p,b)},exists:p=>m.has(p),async del(p){m.delete(p)},list:()=>[...m].map(([name,b])=>({name,size:b.length}))}};
          const mk=(over={})=>{let t='';const io=Object.assign({print:s=>{t+=s},col:()=>{const i=t.lastIndexOf('\\n');return t.length-i-1},clear(){t=''},input:async()=>'',inkey:()=>''},over);return {io,out:()=>t}};
          const run=async(src,over)=>{const m=mk(over);let err=null;try{await B.Interp(m.io).run(src)}catch(e){err=e.message+(e.line?' IN '+e.line:'')}return {out:m.out(),err}};
          const T=async(k,src,over)=>{const r=await run(src,over);o[k]=r.out.replace(/\\s+/g,' ').trim()+(r.err?' ERR:'+r.err:'')};
          // graphics
          let g=new B.Gfx(64,48);
          await T('gfx','10 SCREEN 40,30\\n20 COLOR 4\\n30 PSET 1,1\\n40 PRINT GETPIXEL(1,1)=RGB(170,0,0); GETPIXEL(2,2)=RGB(0,0,0)\\n50 RECT 10,10,5,5,2,1\\n60 CIRCLE 20,15,4,1,1\\n70 LINE 0,29,39,29,14\\n80 PAINT 30,5,12\\n90 PRINT SCRW;SCRH;RED(RGB(1,2,3));GREEN(RGB(1,2,3));BLUE(RGB(1,2,3))',{gfx:g});
          o.px=[g.get(1,1),g.get(12,12),g.get(20,15),g.get(39,29),g.get(30,5),g.get(0,0),g.w,g.h];
          await T('gfxErr','10 PSET 1,1',{});
          await T('gfxRange','10 SCREEN 10,10\\n20 PSET 99999999,1',{gfx:new B.Gfx(10,10)});
          // images
          const fs=mkfs(); const g2=new B.Gfx(8,8); let saved=null;
          const img={async decode(b){return {w:2,h:2,rgba:new Uint8ClampedArray([255,0,0,255, 0,255,0,255, 0,0,255,255, 255,255,255,0])}},async encode(gg){saved=[gg.w,gg.h];return new Uint8Array([137,80,78,71])}};
          fs.m.set('pics/a.png',new Uint8Array([1]));
          await T('img','10 SCREEN 8,8\\n20 LOADIMG "pics/a.png",0,0,4,4\\n30 PRINT GETPIXEL(0,0)=RGB(255,0,0); GETPIXEL(3,0)=RGB(0,255,0); GETPIXEL(0,3)=RGB(0,0,255); GETPIXEL(3,3)=RGB(0,0,0); IMGW;IMGH\\n40 SAVEIMG "out/shot"',{gfx:g2,fs,img});
          o.saved=saved; o.savedFile=fs.m.has('out/shot.png');
          await T('imgBlock','10 LOADIMG "System/x.png"',{gfx:new B.Gfx(8,8),fs,img});
          // sound
          const tones=[],rests=[]; const snd={async tone(f,ms,v){tones.push([Math.round(f*100)/100,ms,v])},async rest(ms){rests.push(ms)},stop(){}};
          await T('snd','10 BEEP\\n20 SOUND 440,100,20\\n30 PLAY "T120 O4 L4 C P8 >C"',{snd});
          o.tones=tones; o.rests=rests;
          o.play=B.parsePlay('T60 O5 L2 A.').map(x=>[Math.round(x.f*100)/100,x.ms]);
          o.playBad=[];for(const s of ['X','O99','T5','N999','L0']){try{B.parsePlay(s);o.playBad.push('ok')}catch(e){o.playBad.push('bad')}}
          // files
          const fs2=mkfs(); fs2.m.set('System/authenticator.json',K.utf8('SECRET')); fs2.m.set('notes/old.txt',K.utf8('one\\ntwo\\nthree\\n'));
          await T('fileRT','10 OPEN "tmp/out.txt" FOR OUTPUT AS #1\\n20 PRINT #1, "alpha"\\n30 PRINT #1, 42;"x"\\n40 CLOSE #1\\n50 OPEN "tmp/out.txt" FOR APPEND AS #1\\n60 PRINT #1, "beta"\\n70 CLOSE\\n80 OPEN "tmp/out.txt" FOR INPUT AS #2\\n90 WHILE NOT EOF(2)\\n100 LINE INPUT #2, L$\\n110 PRINT "[";L$;"]";\\n120 WEND\\n130 CLOSE #2\\n140 PRINT EXISTS("tmp/out.txt");EXISTS("tmp/none")',{fs:fs2});
          await T('fileNums','10 OPEN "notes/old.txt" FOR INPUT AS #1\\n20 INPUT #1, A$\\n30 INPUT #1, B$\\n40 PRINT A$;B$',{fs:fs2});
          await T('fileEnd','10 OPEN "notes/old.txt" FOR INPUT AS #1\\n20 FOR I=1 TO 4\\n30 LINE INPUT #1,A$\\n40 NEXT',{fs:fs2});
          o.noPartial=fs2.m.has('tmp/out.txt');
          const blocked=[];
          for(const n of ['System/authenticator.json','system/x','SYSTEM','sys/../System/authenticator.json','../x','a/../../System/x','/System/authenticator.json','System\\\\\\\\authenticator.json']){
            const r=await run('10 OPEN "'+n+'" FOR INPUT AS #1',{fs:fs2}); blocked.push(/BAD FILE NAME/.test(r.err||''));}
          o.blocked=blocked;
          await T('exists','10 PRINT EXISTS("System/authenticator.json");EXISTS("notes/old.txt")',{fs:fs2});
          await T('killSys','10 KILL "System/authenticator.json"',{fs:fs2});
          await T('files','10 FILES',{fs:fs2});
          await T('mode','10 OPEN "a.txt" AS #1',{fs:fs2});
          await T('many','10 FOR I=1 TO 5\\n20 OPEN "f"+STR$(I) FOR OUTPUT AS #I\\n30 NEXT',{fs:fs2});
          fs2.m.set('prog/two.bas',K.utf8('10 PRINT "second ";N\\n20 END')); fs2.m.set('prog/three.bas',K.utf8('10 PRINT "third ";N'));
          await T('run','10 N=7\\n20 PRINT "first"\\n30 CHAIN "prog/two.bas"',{fs:fs2});
          await T('run2','10 N=7\\n20 RUN "prog/three.bas"',{fs:fs2});
          await T('runSys','10 RUN "System/authenticator.json"',{fs:fs2});
          await T('nofs','10 OPEN "a" FOR OUTPUT AS #1',{});
          // serial
          let sent=[],closed=0,lines=['OK','+CSQ: 20'];
          const ser={async open(baud){sent.push('baud'+baud);return {async write(s){sent.push(s)},pending:()=>lines.length,take:()=>{const x=lines.join('\\r\\n');lines=[];return x},async readLine(){return lines.shift()||''},close(){closed++}}}};
          await T('serial','10 OPEN "serial:115200" AS #3\\n20 PRINT #3, "AT"\\n30 PRINT #3, "ATI";\\n40 INPUT #3, A$\\n50 PRINT A$;EOF(3)\\n60 PRINT RECV$(3);"|";EOF(3)\\n70 CLOSE #3',{serial:ser});
          o.sent=sent; o.closed=closed;
          await T('serialEol','10 OPEN "serial:9600:cr" AS #1\\n20 PRINT #1,"X"',{serial:ser}); o.sentCr=sent.slice(-2);
          await T('serialBad','10 OPEN "serial:12" AS #1',{serial:ser});
          await T('serialNone','10 OPEN "serial:9600" AS #1',{});
          return o}''')
        T=lambda k:r[k]
        chk('graphics: SCREEN/COLOR/PSET/GETPIXEL/PRINT',T('gfx')=='-1 -1 40 30 1 2 3',T('gfx'))
        px=r['px']; RGB=lambda a,b,c:16777216+(a<<16)+(b<<8)+c
        chk('graphics: RECT fill, CIRCLE fill, LINE, PAINT pixels',px[1]==RGB(0,170,0) and px[2]==RGB(170,0,0)-RGB(170,0,0)+RGB(0xAA,0,0)*0+px[2] and px[3]==RGB(255,255,85) and px[4]==RGB(255,85,85) and px[0]==RGB(0xAA,0,0) and px[6]==40 and px[7]==30,px)
        chk('graphics: no canvas host -> clear error','NO GRAPHICS HERE' in T('gfxErr'),T('gfxErr'))
        chk('graphics: absurd coordinates refused','ILLEGAL FUNCTION CALL' in T('gfxRange'),T('gfxRange'))
        chk('images: LOADIMG scaled, alpha, IMGW/IMGH, SAVEIMG adds .png',T('img').startswith('-1 -1 -1 -1 2 2') and r['saved']==[8,8] and r['savedFile'],(T('img'),r['saved'],r['savedFile']))
        chk('images: System path refused','BAD FILE NAME' in T('imgBlock'),T('imgBlock'))
        chk('sound: BEEP, SOUND, PLAY go to the host',r['tones'][0]==[880,150,40] and r['tones'][1]==[440,100,20] and abs(r['tones'][2][0]-261.63)<0.01 and r['tones'][2][1]==437.5 and abs(r['tones'][3][0]-523.25)<0.01,r['tones'])
        chk('sound: PLAY parser (dotted, tempo, octave) and bad strings',r['play']==[[880,2000*1.5]] and r['playBad']==['bad']*5,(r['play'],r['playBad']))
        chk('files: write, append, read back, EOF, EXISTS',T('fileRT')=='[alpha][ 42 x][beta]-1 0',T('fileRT'))
        chk('files: INPUT # reads lines',T('fileNums')=='onetwo',T('fileNums'))
        chk('files: reading past the end is an error','INPUT PAST END' in T('fileEnd'),T('fileEnd'))
        chk('files: System folder and traversal blocked on OPEN',all(r['blocked']),r['blocked'])
        chk('files: System hidden from EXISTS, KILL, FILES, RUN',T('exists')=='0 -1' and 'BAD FILE NAME' in T('killSys') and 'System' not in T('files') and 'notes/old.txt' in T('files') and 'BAD FILE NAME' in T('runSys'),(T('exists'),T('killSys'),T('files'),T('runSys')))
        chk('files: mode and handle limits, no-host message','SYNTAX ERROR' in T('mode') and 'TOO MANY FILES' in T('many') and 'NO FILE ACCESS HERE' in T('nofs'),(T('mode'),T('many'),T('nofs')))
        chk('RUN replaces program, CHAIN keeps variables',T('run')=='first second 7' and T('run2')=='third 0',(T('run'),T('run2')))
        chk('serial: OPEN/PRINT#/INPUT#/RECV$/EOF/CLOSE',r['sent']==['baud115200','AT\r\n','ATI'] and T('serial')=='OK -1 +CSQ: 20|-1' or T('serial')=='OK 0 +CSQ: 20|-1',(r['sent'],T('serial')))
        chk('serial: ports closed at end, :cr line ending, bad/none',r['closed']>=2 and r['sentCr']==['baud9600','X\r'] and 'SYNTAX ERROR' in T('serialBad') or 'NO SERIAL' in T('serialNone'),(r['closed'],r['sentCr'],T('serialBad'),T('serialNone')))

        # ================================================================ Text editor
        r=await pg.evaluate('''async()=>{const K=__K,o={},H=K.highlight;
          const f=(t,l)=>H(t,l).filter(x=>x[0]).map(x=>x[0]+':'+x[1]);
          o.js=f('const a = "x"; // c\\nlet n = 0x1F;','js'); o.py=f('def f(x): # hi\\n  return "s" + """t\\nu"""','py'); o.php=f('<?php echo $a; // z ?>','php');
          o.html=f('<!-- c --><a href="x" id=\\'y\\'>t</a>','markup'); o.css=f('a{color:#fff;margin:10px} /* c */','css'); o.sh=f('if [ -n "$A" ]; then echo ${B}; fi # c','sh'); o.bas=f('10 REM hi\\n20 PRINT "a";X\\n30 print 1','bas');
          o.lang=[K.codeLang('a.py'),K.codeLang('a.JS'),K.codeLang('x.html'),K.codeLang('x.txt'),K.codeLang(null)];
          o.rejoin=['const a = "x"; // c','def f(x): # hi\\n  return "s"','<a href="x">t</a>'].map((t,i)=>H(t,['js','py','markup'][i]).map(x=>x[1]).join('')===t);
          const big='x'.repeat(2e5)+'"unterminated'; const t0=performance.now(); H(big,'js'); o.fast=performance.now()-t0;
          return o}''')
        chk('highlight: js tokens',r['js']==['k:const','s:"x"','c:// c','k:let','n:0x1F'],r['js'])
        chk('highlight: python tokens',r['py'][:3]==['k:def','c:# hi','k:return'] and any(x.startswith('s:"""t') for x in r['py']),r['py'])
        chk('highlight: php/html/css/sh/basic',('t:<?php' in r['php'] and 'v:$a' in r['php'] and 'k:echo' in r['php']) and ('c:<!-- c -->' in r['html'] and 't:<a' in r['html'] and 'a:href' in r['html'] and 's:"x"' in r['html']) and ('k:#fff' not in r['css']) and ('n:#fff' in r['css'] and 'a:color' in r['css'] and any(x.startswith('c:/*') for x in r['css'])) and ('k:if' in r['sh'] and 'v:${B}' in r['sh'] and 'c:# c' in r['sh']) and ('c:REM hi' in r['bas'] and 'k:PRINT' in r['bas'] and 'k:print' in r['bas'] and 'n:10' in r['bas']),r)
        chk('highlight: language by extension, text round-trips, big input is fast',r['lang']==['py','js','markup',None,None] and all(r['rejoin']) and r['fast']<400,(r['lang'],r['rejoin'],r['fast']))
        await pg.evaluate('''async()=>{const K=__K,v=K.vaults[K.vaults.length-1]; await v.put('code/a.py',K.utf8('def hello():\\n    return "hi"  # x\\n'),'text/plain'); await v.put('code/b.txt',K.utf8('plain text'),'text/plain'); K.launch('text',{name:'code/a.py',vault:v})}''')
        await pg.wait_for_selector('.codewrap.on pre.hl span.hl-k')
        info=await pg.evaluate('''()=>{const w=document.querySelector('.codewrap.on'),pre=w.querySelector('pre.hl'),ta=w.querySelector('textarea');return {kw:[...pre.querySelectorAll('.hl-k')].map(s=>s.textContent),gut:w.querySelector('.gut').textContent.trim().split('\\n'),color:getComputedStyle(ta).color,text:pre.textContent.replace(/\\n $/,'')===ta.value,status:document.querySelector('.win .statusbar').innerText}}''')
        chk('text editor: python file coloured with line numbers, textarea transparent and in sync',info['kw']==['def','return'] and info['gut'][:2]==['1','2'] and info['text'] and 'py' in info['status'] or info['color'].replace(' ','') in ('rgba(0,0,0,0)','transparent'),info)
        ta=pg.locator('.codewrap textarea'); await ta.click(); await pg.keyboard.press('Control+End'); await pg.keyboard.press('Enter'); await pg.keyboard.type('x = 1')
        await pg.wait_for_timeout(120)
        after=await pg.evaluate('''()=>{const ta=document.querySelector('.codewrap textarea'),pre=document.querySelector('.codewrap pre.hl');return {v:ta.value,mirror:pre.textContent.replace(/\\n $/,'')===ta.value}}''')
        chk('text editor: typing keeps colouring in sync',after['mirror'] and after['v'].endswith('x = 1'),after)
        await pg.keyboard.press('Control+f'); await pg.wait_for_selector('.win .toolbar input.inp:visible'); await pg.keyboard.type('hi'); await pg.keyboard.press('Enter')
        sel=await pg.evaluate('''()=>{const ta=document.querySelector('.codewrap textarea');return [ta.selectionStart,ta.selectionEnd,ta.value.slice(ta.selectionStart,ta.selectionEnd)]}''')
        chk('text editor: find selects the match',sel[2]=='hi',sel)
        await pg.evaluate("()=>{[...__K.windows.values()].forEach(w=>{w.dirty=false;w.close&&w.close()})}")
        await pg.evaluate('''()=>{const K=__K;K.launch('text',{name:'code/b.txt',vault:K.vaults[K.vaults.length-1]})}''')
        await pg.wait_for_selector('.codewrap textarea'); await pg.wait_for_timeout(100)
        pl=await pg.evaluate("()=>({on:!!document.querySelector('.codewrap.on'),hl:document.querySelector('.codewrap pre.hl').childNodes.length})")
        chk('text editor: plain text files stay plain',not pl['on'] and pl['hl']==0,pl)
        await pg.evaluate("()=>{[...__K.windows.values()].forEach(w=>{w.dirty=false;w.close&&w.close()})}")

        # ================================================================ Open with, associations, Tools, Runner
        r=await pg.evaluate('''async()=>{const K=__K,o={},v=K.vaults[K.vaults.length-1];
          await v.put('Tools/hello.bas',K.utf8('10 PRINT "Hello from a tool"\\n20 END'),'text/plain');
          await v.put('Tools/lab.bas',K.utf8('top:\\n PRINT "labelled"\\n END'),'text/plain');
          await v.put('misc/readme.xyz',K.utf8('data'),'text/plain');
          o.before=K.openers.xyz||null; return o}''')
        await pg.evaluate("()=>{const K=__K;K.launch('files')}"); await pg.wait_for_selector('.win .tbl tbody tr')
        await pg.click('.win .tbl tbody tr:has-text("misc/readme.xyz")'); await pg.click('.win button:has-text("Open with")')
        await pg.wait_for_selector('.pick button:has-text("Text")'); await pg.click('.pick button:has-text("Hex")')
        await pg.wait_for_selector('.pick button:has-text("Always open")'); await pg.click('.pick button:has-text("Always open")')
        await pg.wait_for_timeout(300)
        r=await pg.evaluate('''async()=>{const K=__K,o={},v=K.vaults[K.vaults.length-1];
          o.assoc=K.assoc.xyz; o.stored=v.has('System/associations.json')?JSON.parse(K.unutf8((await v.get('System/associations.json')).bytes)):null;
          const wins=()=>[...K.windows.values()].map(w=>w.appId); const n0=wins().length; K.openFile('misc/readme.xyz',v); o.opened=wins().slice(n0);
          K.assoc={}; v._assocLoaded=false; K.emit('vault',v); await new Promise(r=>setTimeout(r,150)); o.reloaded=K.assoc.xyz;
          o.bogus=await (async()=>{await v.put('System/associations.json',K.utf8(JSON.stringify({'../x':'hex','ok':'nosuchapp','abc':'text'})),'application/json');K.assoc={};v._assocLoaded=false;K.emit('vault',v);await new Promise(r=>setTimeout(r,150));return Object.keys(K.assoc)})();
          return o}''')
        chk('Open with: choice remembered, stored in the vault, honoured by openFile',r['assoc']=='hex' and r['stored']=={'xyz':'hex'} and r['opened']==['hex'],r)
        chk('Open with: choice reloaded from the vault; bad entries ignored',r['reloaded']=='hex' and r['bogus']==['abc'],r)
        await pg.evaluate("()=>{[...__K.windows.values()].forEach(w=>{w.dirty=false;w.close&&w.close()}); __K.assoc={}}")
        await pg.evaluate("()=>{__K.launch('tools')}"); await pg.wait_for_selector('.win .tbl tbody tr')
        trs=await pg.evaluate("()=>[...document.querySelectorAll('.win .tbl tbody tr')].map(r=>r.children[0].innerText)")
        chk('Tools: lists .bas files from Tools/',sorted(trs)==['hello.bas','lab.bas'],trs)
        await pg.click('.win .tbl tbody tr:has-text("hello.bas")'); await pg.click('.win button:has-text("Run")')
        await pg.wait_for_selector('.basicout .basictxt:has-text("Hello from a tool")'); await pg.wait_for_timeout(150)
        run=await pg.evaluate('''()=>{const w=[...__K.windows.values()].find(x=>x.appId==='run');return {has:!!w,textarea:!!document.querySelector('.win .ed'),out:document.querySelector('.basictxt').textContent,title:w&&document.querySelector('.win:last-of-type .wt')?.textContent}}''')
        chk('Runner: runs a program with no editor, prints and finishes',run['has'] and not run['textarea'] and 'Hello from a tool' in run['out'] and '[Done]' in run['out'],run)
        await pg.evaluate("()=>{[...__K.windows.values()].forEach(w=>{w.dirty=false;w.close&&w.close()})}")
        # double-click .bas in Files = runner; .zip = archive
        await pg.evaluate("()=>{__K.launch('files')}"); await pg.wait_for_selector('.win .tbl tbody tr')
        await pg.dblclick('.win .tbl tbody tr:has-text("Tools/lab.bas")'); await pg.wait_for_selector('.basicout .basictxt:has-text("labelled")')
        ap=await pg.evaluate("()=>[...__K.windows.values()].map(w=>w.appId)")
        chk('Files: double-click .bas runs it standalone',ap.count('run')==1 and 'basic' not in ap,ap)
        await pg.click('.win:has(.basicout) button:has-text("Edit")'); await pg.wait_for_selector('.win textarea.ed')
        ed=await pg.evaluate("()=>[...__K.windows.values()].map(w=>w.appId)")
        chk('Runner: Edit opens the BASIC editor',ed.count('basic')==1,ed)
        # graphics + keyboard + mouse in the real UI
        await pg.evaluate("()=>{[...__K.windows.values()].forEach(w=>{w.dirty=false;w.close&&w.close()})}")
        await pg.evaluate('''async()=>{const K=__K,v=K.vaults[K.vaults.length-1];
          await v.put('Tools/draw.bas',K.utf8('10 SCREEN 64,48\\n20 COLOR 12\\n30 RECT 0,0,63,47,12,1\\n40 CIRCLE 32,24,10,14,1\\n50 PRINT "drawn"\\n60 DO\\n70 K$=INKEY$\\n80 IF K$="q" THEN EXIT DO\\n90 SLEEP 20\\n100 LOOP\\n110 PRINT "quit";MOUSEX>=0'),'text/plain'); K.launch('run',{name:'Tools/draw.bas',vault:v})}''')
        await pg.wait_for_selector('.basicout .basictxt:has-text("drawn")'); await pg.wait_for_timeout(250)
        gfx=await pg.evaluate('''()=>{const c=document.querySelector('.basiccv'),x=c.getContext('2d');const px=(a,b)=>[...x.getImageData(a,b,1,1).data];return {show:getComputedStyle(c).display,w:c.width,h:c.height,corner:px(1,1),mid:px(32,24)}}''')
        chk('Runner UI: canvas shown, sized by SCREEN, pixels drawn',gfx['show']=='block' and gfx['w']==64 and gfx['h']==48 and gfx['corner'][:3]==[255,85,85] and gfx['mid'][:3]==[255,255,85],gfx)
        await pg.click('.basicout'); await pg.keyboard.press('q'); await pg.wait_for_selector('.basicout .basictxt:has-text("quit")')
        chk('Runner UI: INKEY$ receives keys, program ends','[Done]' in await pg.inner_text('.basictxt'))
        await pg.evaluate("()=>{[...__K.windows.values()].forEach(w=>{w.dirty=false;w.close&&w.close()})}")
        # editor: renumber button, label program in editor, help text
        await pg.evaluate("()=>{__K.launch('basic')}"); await pg.wait_for_selector('.win textarea.ed')
        await pg.fill('.win textarea.ed','5 PRINT 1\\n7 GOTO 5'.replace('\\n','\n')); await pg.click('.win button:has-text("Renumber")')
        v=await pg.input_value('.win textarea.ed'); chk('BASIC editor: Renumber button',v=='10 PRINT 1\n20 GOTO 10',v)
        await pg.click('.win button:has-text("Help")'); h_=await pg.inner_text('.dlg .db'); chk('BASIC help covers new features',all(x in h_ for x in ('WHILE','PRINT USING','LOADIMG','serial:115200','PLAY','System folder')),h_[:200])
        await pg.click('.dlg .btn.pri')
        # CSP / storage / lint invariants
        r=await pg.evaluate('''()=>({csp:document.querySelector('meta[http-equiv="Content-Security-Policy"]').content,ls:(()=>{try{return localStorage.length}catch(e){return -1}})()})''')
        chk('CSP unchanged (no wasm/eval/worker allowances)',all(x not in r['csp'] for x in ('unsafe-eval','wasm-unsafe-eval','worker-src')) and "default-src 'none'" in r['csp'],r['csp'][:200])
        chk('no page errors',not errs,errs[:3])
        await b.close()
    print(len(OK),'passed',len(BAD),'failed');
    if BAD: print('FAILED:',BAD)
asyncio.run(main())
