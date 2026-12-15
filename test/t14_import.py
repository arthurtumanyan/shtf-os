import asyncio, base64, urllib.parse, json
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
def varint(n):
    o=b''
    while True:
        b=n&127; n>>=7
        if n: o+=bytes([b|128])
        else: return o+bytes([b])
def ld(f,data): return varint(f<<3|2)+varint(len(data))+data
def vi(f,n): return varint(f<<3)+varint(n)
def otp(secret,name,issuer,algo=1,digits=1,typ=2):
    return ld(1,secret)+ld(2,name.encode())+ld(3,issuer.encode())+vi(4,algo)+vi(5,digits)+vi(6,typ)
def link(params,batch=(1,0)):
    p=b''.join(ld(1,x) for x in params)+vi(2,1)+vi(3,batch[0])+vi(4,batch[1])+vi(5,987654)
    return 'otpauth-migration://offline?data='+urllib.parse.quote(base64.b64encode(p).decode(),safe='')
HELLO=b'Hello!\xde\xad\xbe\xef'  # JBSWY3DPEHPK3PXP-style well known test secret
RFC=b'12345678901234567890123456789012'
L1=link([otp(HELLO,'alice@example.com','GitHub'),otp(RFC,'GitLab:bob','',algo=2,digits=2),otp(b'\x01\x02\x03\x04\x05','counter-acct','Bank',typ=1),otp(b'abcdefghij','md5-acct','Old',algo=4)])
L2=link([otp(b'second-batch-key!!','carol','Cloud')],batch=(2,1))
AEGIS=json.dumps({"version":1,"header":{"slots":None,"params":None},"db":{"version":2,"entries":[{"type":"totp","uuid":"x","name":"dave","issuer":"Mail","info":{"secret":"JBSWY3DPEHPK3PXP","algo":"SHA1","digits":6,"period":30}},{"type":"steam","name":"s","issuer":"Steam","info":{"secret":"AAAA"}}]}})
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1300,'height':800}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        r=await pg.evaluate('''async([L1,L2,AEGIS])=>{const I=__K.authImport,o={};
          const a=I.parseMigration(L1); o.a=a;
          const m=I.parseImport(L1+'\\n'+L2+'\\notpauth://totp/Acme:eve?secret=JBSWY3DPEHPK3PXP&issuer=Acme\\notpauth://hotp/x?secret=AAAA&counter=1\\nhello'); o.mCount=m.items.length; o.mSkip=m.skipped;
          const g=I.parseImport(AEGIS); o.aegis=g;
          for(const [n,t] of [['empty',''],['badjson','{oops'],['encrypted','{"db":"abcd"}'],['otherjson','{"x":1}']]){try{I.parseImport(t);o[n]='accepted'}catch(e){o[n]=e.message}}
          for(const [n,t] of [['nodata','otpauth-migration://offline'],['baddata','otpauth-migration://offline?data=!!!'],['trunc','otpauth-migration://offline?data=CjEK']]){try{I.parseMigration(t);o[n]='accepted'}catch(e){o[n]=e.message}}
          // plus-sign tolerance: space instead of + in data
          o.spacePlus=I.parseMigration(L1.replace(/%2B/g,' ')).items.length;
          // generated code for imported RFC secret (SHA256 8 digit) at t=59: RFC6238 vector 46119246
          o.rfcCode=await __K.lib.totp(a.items[1].secret,59000,a.items[1]);
          return o}''',[L1,L2,AEGIS])
        a=r['a']
        chk('Google export: 2 usable accounts, counter-based and MD5 skipped', len(a['items'])==2 and len(a['skipped'])==2, a)
        chk('secret decoded to the right Base32 (Hello! test secret)', a['items'][0]['secret']=='JBSWY3DPEHPK3PXP' and a['items'][0]['issuer']=='GitHub' and a['items'][0]['account']=='alice@example.com', a['items'][0])
        chk('SHA256 + 8 digits + "Issuer:name" split', a['items'][1]['algo']=='SHA256' and a['items'][1]['digits']==8 and a['items'][1]['issuer']=='GitLab' and a['items'][1]['account']=='bob', a['items'][1])
        chk('imported secret produces the RFC 6238 test code (SHA256, t=59)', r['rfcCode']=='46119246', r['rfcCode'])
        chk('several batches and otpauth lines in one paste; HOTP and junk skipped', r['mCount']==4 and len(r['mSkip'])==4, (r['mCount'],r['mSkip']))
        chk('Aegis plain JSON: totp imported, steam skipped', len(r['aegis']['items'])==1 and r['aegis']['items'][0]['issuer']=='Mail' and len(r['aegis']['skipped'])==1, r['aegis'])
        chk('bad inputs give clear errors, never accepted', all(r[k]!='accepted' for k in ('empty','badjson','encrypted','otherjson','nodata','baddata','trunc')), r)
        chk('encrypted export explained', 'encrypted' in r['encrypted'].lower(), r['encrypted'])
        chk('"+" turned into a space is tolerated', r['spacePlus']==2, r['spacePlus'])
        # UI flow
        await pg.evaluate("async()=>{const K=__K;await K.vault.create('correct horse battery staple');K.launch('auth')}")
        await pg.wait_for_selector('.win .toolbar')
        await pg.get_by_role('button',name='Import…').click()
        await pg.wait_for_selector('.dlg textarea')
        await pg.fill('.dlg textarea', L1+'\n'+L2)
        await pg.wait_for_timeout(300)
        txt=await pg.inner_text('.dlg')
        chk('preview lists accounts and skipped items before import', '3 new accounts' in txt and 'GitHub' in txt and 'Skipped' in txt, txt[:400])
        await pg.get_by_role('dialog').get_by_role('button',name='Import').click()
        await pg.wait_for_timeout(700)
        n=await pg.evaluate("document.querySelectorAll('.win .otp').length")
        chk('three accounts now listed with live codes', n==3, n)
        saved=await pg.evaluate("async()=>{const K=__K,v=K.vaults[0]||K.vault;const f=await v.get('System/authenticator.json');return JSON.parse(K.unutf8(f.bytes)).length}")
        chk('accounts stored in the vault file', saved==3, saved)
        # re-import same -> nothing new
        await pg.get_by_role('button',name='Import…').click(); await pg.wait_for_selector('.dlg textarea'); await pg.fill('.dlg textarea', L1); await pg.wait_for_timeout(300)
        txt=await pg.inner_text('.dlg'); chk('importing again finds nothing new (no duplicates)', '0 new accounts' in txt and 'already here' in txt, txt[:300])
        await pg.get_by_role('dialog').get_by_role('button',name='Cancel').click()
        chk('no page errors', not errs, errs)
        await b.close()
    print(f'\n{len(OK)} PASS / {len(BAD)} FAIL')
asyncio.run(main())
