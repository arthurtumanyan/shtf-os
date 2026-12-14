import asyncio, base64, json
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(name,cond,extra=''):
    (OK if cond else BAD).append(name); print(('PASS ' if cond else 'FAIL ')+name+(' '+str(extra) if extra and not cond else ''))

async def boot(b):
    pg=await b.new_page(viewport={'width':1280,'height':800})
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' and 'accounts.google' not in m.text else None)
    await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.win')
    return pg,errs

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg,errs=await boot(b)

        # ---- TOTP vectors (RFC 6238) ----
        r=await pg.evaluate('''async()=>{const L=__K.lib;
          const s1='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
          const a=await L.totp(s1,59000,{digits:8}), b=await L.totp(s1,1111111109000,{digits:8}), c=await L.totp(s1,2000000000000,{digits:8});
          const s256='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA====';
          const d=await L.totp(s256,59000,{digits:8,algo:'SHA256'});
          return [a,b,c,d]}''')
        chk('TOTP SHA1 t=59',r[0]=='94287082',r); chk('TOTP SHA1 t=1111111109',r[1]=='07081804',r); chk('TOTP SHA1 t=2e9',r[2]=='69279037',r); chk('TOTP SHA256 t=59',r[3]=='46119246',r)

        # ---- vault round trip + tamper ----
        r=await pg.evaluate('''async()=>{const K=__K,V=K.vault;
          await V.create('correct horse battery staple');
          await V.put('docs/a.txt',K.utf8('hello vault'),'text/plain');
          await V.put('docs/a.txt',K.utf8('hello vault v2'),'text/plain');
          const dup=await V.put('docs/a.txt',K.utf8('hello vault v2'),'text/plain');
          const big=new Uint8Array(3_000_000); for(let i=0;i<big.length;i+=65536)crypto.getRandomValues(big.subarray(i,Math.min(i+65536,big.length))); await V.put('big.bin',big,'application/octet-stream');
          await V.del('big.bin');
          const blob=V.toBlob(); const buf=new Uint8Array(await blob.arrayBuffer());
          return {b64:K.b64(buf), n:V.list().map(f=>f.name+':'+f.versions), dup:dup.unchanged, head:V.head(), hist:V.history('docs/a.txt').length}}''')
        chk('vault list (deleted hidden, versions counted)', sorted(r['n'])==['README - Recovery runbook.txt:1','docs/a.txt:2'], r['n'])
        chk('identical re-put is skipped', r['dup']==True)
        chk('history has 2 puts', r['hist']==2, r['hist'])
        vb=r['b64']; head=r['head']
        # reload fresh page and open
        pg2,errs2=await boot(b)
        r=await pg2.evaluate('''async(b64)=>{const K=__K,V=K.vault; const u=K.unb64(b64);
          await V.load(u,'t.shtfvault'); let wrong=null; try{await V.unlock('nope nope nope')}catch(e){wrong=e.message}
          await V.unlock('correct horse battery staple'); const f=await V.get('docs/a.txt'); const old=await V.get('docs/a.txt',V.history('docs/a.txt')[0].seq);
          const ver=await V.verify();
          let deleted=null; try{await V.get('big.bin')}catch(e){deleted=e.message}
          return {wrong, txt:K.unutf8(f.bytes), old:K.unutf8(old.bytes), ver, head:V.head(), deleted}}''',vb)
        chk('wrong passphrase rejected', r['wrong']=='Wrong passphrase.', r['wrong'])
        chk('decrypt latest', r['txt']=='hello vault v2', r['txt']); chk('decrypt old version', r['old']=='hello vault', r['old'])
        chk('verify() ok incl. every ciphertext', r['ver']['ok'], r['ver']); chk('head hash stable across reload', r['head']==head)
        chk('deleted file not readable', 'No such file' in (r['deleted'] or ''), r['deleted'])
        # tamper cases
        r=await pg2.evaluate('''async(b64)=>{const K=__K,V=K.vault; const out={};
          const base=K.unb64(b64);
          // flip a byte inside a ciphertext of record ~2 (near middle)
          let t=base.slice(); t[Math.floor(t.length*0.0)+ 400]^=1; try{await V.load(t,'x');out.flipEarly='loaded'}catch(e){out.flipEarly=e.message}
          // flip byte near the end (last record data)
          t=base.slice(); t[t.length-5]^=1; let loaded=false; try{await V.load(t,'x');loaded=true}catch(e){out.flipLate=e.message}
          if(loaded){ try{await V.unlock('correct horse battery staple'); const v=await V.verify(); out.flipLate='loaded; verify ok='+v.ok+' '+v.errors.join(',')}catch(e){out.flipLate='unlock: '+e.message} }
          // truncate mid-record
          try{await V.load(base.slice(0,base.length-100),'x');out.trunc='loaded'}catch(e){out.trunc=e.message}
          // remove a middle record by splicing? emulate: drop header magic
          t=base.slice(); t[0]^=1; try{await V.load(t,'x');out.magic='loaded'}catch(e){out.magic=e.message}
          return out}''',vb)
        print(r)
        chk('flip byte in early record -> load rejects (chain)', 'chain' in r['flipEarly'].lower() or 'damaged' in r['flipEarly'].lower() or 'truncated' in r['flipEarly'].lower() or 'order' in r['flipEarly'].lower(), r['flipEarly'])
        chk('flip byte in last record -> caught by verify/AEAD', 'ok=false' in r['flipLate'] or 'rejected' in r['flipLate'].lower() or 'wrong' in r['flipLate'].lower() or 'chain' in r['flipLate'].lower(), r['flipLate'])
        chk('truncated vault rejected', 'trunc' in r['trunc'].lower() or 'damaged' in r['trunc'].lower(), r['trunc'])
        chk('bad magic rejected', 'Not an SHTF vault' in r['magic'], r['magic'])
        open('/tmp/vault_ok.b64','w').write(vb)

        # ---- MIME ----
        r=await pg2.evaluate('''()=>{const L=__K.lib;
          const nl='\\r\\n';
          const eml=['From: =?UTF-8?B?w4lsb8Ot c2U=?= <e@example.com>','To: a@b.c','Subject: =?UTF-8?Q?Caf=C3=A9_=E2=82=AC5?=','Date: Mon, 14 Dec 2026 10:00:00 +0000','MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="XX"','',
          '--XX','Content-Type: multipart/alternative; boundary="YY"','','--YY','Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: quoted-printable','','Caf=C3=A9 line one=','  continued',"R=C3=A9sum=C3=A9",'--YY','Content-Type: text/html; charset=utf-8','','<p>Hello <b>html</b></p><script>alert(1)<\\/script>','--YY--',
          '--XX','Content-Type: application/pdf; name="r.pdf"','Content-Disposition: attachment; filename="r.pdf"','Content-Transfer-Encoding: base64','',btoa('%PDF-fake-data'),'--XX--',''].join(nl);
          const m=L.parseMessage(eml);
          const mbox='From a@b Mon Dec 14 10:00:00 2026\\nSubject: one\\n\\nbody one\\n\\nFrom c@d Mon Dec 14 11:00:00 2026\\nSubject: two\\n\\n>From escaped\\nbody two\\n';
          const sp=L.splitMbox(mbox);
          const dr=L.buildEml({from:'me@x.y',to:'you@x.y',subject:'Héllo',body:'line1\\nline2'});
          const back=L.parseMessage(String.fromCharCode(...dr));
          return {subject:m.subject,from:m.from,text:m.text,att:m.attachments.map(a=>a.name+':'+a.bytes.length),html:m.html.slice(0,20),n:sp.length,two:L.parseMessage(sp[1]).text, back:[back.subject,back.text.trim()]}}''')
        print(r)
        chk('MIME: encoded-word subject', r['subject']=='Café €5', r['subject']); chk('MIME: QP body + soft break', 'Café line one  continued' in r['text'] and 'Résumé' in r['text'], repr(r['text']))
        chk('MIME: attachment decoded', r['att']==['r.pdf:14'], r['att']); chk('MIME: mbox split + unescape', r['n']==2 and 'From escaped' in r['two'], r['two'])
        chk('MIME: composed eml round-trips', r['back'][0]=='Héllo' , r['back'])

        # ---- docx + sanitiser ----
        r=await pg2.evaluate('''async()=>{const K=__K,L=K.lib; const root=document.createElement('div');
          L.sanitizeHtml('<h1>Title</h1><p>Hello <b>bold</b> <i>it</i> <u>un</u></p><ul><li>one</li><li>two <b>b</b></li></ul><ol><li>x</li></ol><blockquote>q</blockquote><p onclick="x()">evil<img src=x onerror="alert(1)"><script>alert(2)</scr'+'ipt><a href="javascript:alert(3)">link</a><iframe src=//e></iframe><style>*{}</style></p><div>div para</div>',root);
          const html=root.innerHTML; const blob=L.toDocx(root); const b=new Uint8Array(await blob.arrayBuffer());
          return {html,b64:K.b64(b),txt:L.toText(root)}}''')
        print(r['html'])
        h=r['html']
        chk('sanitiser strips script/img/onclick/iframe/style/javascript:', not any(x in h.lower() for x in ['<script','<img','onclick','onerror','<iframe','<style','javascript:','href']), h)
        chk('sanitiser keeps wanted markup', '<h1>Title</h1>' in h and '<b>bold</b>' in h and '<ul><li>one</li>' in h and '<p>div para</p>' in h, h)
        open('/tmp/t.docx','wb').write(base64.b64decode(r['b64']))
        print(r['txt'])

        # ---- clock manual offset + failed network sync is graceful ----
        r=await pg2.evaluate('''async()=>{const K=__K; const target=Date.now()+90*60*1000; K.time.offset=target-Date.now(); const d=K.time.now()-Date.now();
          const res=await K.time.sync(); return {d, ok:res.map(x=>x.ok), errs:res.map(x=>x.err||'')}}''')
        print(r); chk('manual offset applies', abs(r['d']-5400000)<50)
        chk('network sync fails gracefully offline (no throw)', isinstance(r['ok'],list))
        chk('no page errors (pg1)', not errs, errs); e2=[e for e in errs2 if 'inline event handler' not in e and 'ERR_TUNNEL' not in e]; chk('no page errors (pg2) [expected: CSP blocks inline handlers in hostile test input]', not e2, e2); chk('CSP blocked the hostile inline handlers', any('inline event handler' in e for e in errs2))
        print('\nPASS',len(OK),'FAIL',len(BAD),BAD)
        await b.close()
asyncio.run(main())
