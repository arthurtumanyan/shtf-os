import asyncio, base64
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x) if x and not c else ''))
PASS='correct horse battery staple'
async def boot(b):
    pg=await b.new_page(viewport={'width':1280,'height':800}, accept_downloads=True)
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('console',lambda m: errs.append(m.text) if m.type=='error' and 'ERR_TUNNEL' not in m.text and 'accounts.google' not in m.text else None)
    await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;")
    await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.win')
    return pg,errs
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg,errs=await boot(b)
        # create vault via UI
        await pg.click('text=Create new vault')
        ins=pg.locator('.dlg input[type=password]'); await ins.nth(0).fill(PASS); await ins.nth(1).fill(PASS+'x')
        await pg.click('.dlg .btn.pri'); chk('mismatched passphrase blocked', await pg.locator('.dlg .err').inner_text()!='' and await pg.locator('.dlg').count()==1)
        await ins.nth(1).fill(PASS); await pg.click('.dlg .btn.pri')
        await pg.wait_for_selector('.tbl tbody tr'); chk('vault created, runbook seeded', 'Recovery runbook' in await pg.inner_text('.tbl'))
        # drop files in
        await pg.evaluate('''()=>{const dt=new DataTransfer(); dt.items.add(new File(['dropped content'],'dropped.txt',{type:'text/plain'})); dt.items.add(new File([new Uint8Array([1,2,3,4])],'bin.dat'));
          const t=document.body; for(const ty of ['dragenter','dragover','drop']) window.dispatchEvent(new DragEvent(ty,{dataTransfer:dt,bubbles:true,cancelable:true}));}''')
        await pg.wait_for_selector('.tbl tr:has-text("dropped.txt")',timeout=5000); chk('drag-drop encrypts files into vault', 'bin.dat' in await pg.inner_text('.tbl'))
        # Text app
        await pg.click('.dk[aria-label="Text"]'); await pg.wait_for_selector('textarea.ed')
        await pg.fill('textarea.ed','SHTF note: backups are in the safe.'); await pg.keyboard.press('Control+s')
        await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','note.txt'); await pg.click('.dlg .btn.pri')
        await pg.wait_for_timeout(500)
        chk('Text app saved into vault', await pg.evaluate("__K.vault.has('note.txt')"))
        t=await pg.evaluate("__K.vault.get('note.txt').then(f=>__K.unutf8(f.bytes))"); chk('Text content round-trips', 'safe' in t, t)
        # Writer
        await pg.evaluate("()=>__K.launch('writer')"); await pg.wait_for_selector('.page')
        await pg.click('.page'); await pg.keyboard.type('Incident report'); await pg.click('button:has-text("H1")'); await pg.keyboard.press('End'); await pg.keyboard.press('Enter')
        await pg.keyboard.type('Bold text ',delay=5); await pg.keyboard.press('Control+b'); await pg.keyboard.type('here'); await pg.keyboard.press('Control+b')
        html=await pg.inner_html('.page'); print('writer html:',html); chk('Writer H1 + bold', '<h1>' in html.lower() and ('<b>' in html.lower() or '<strong>' in html.lower()), html)
        # paste hostile html as plain
        async with pg.expect_download() as dl:
            await pg.select_option('.win:has(.page) select','docx')
        d=await dl.value; await d.save_as('/tmp/ui.docx'); import docx; dd=docx.Document('/tmp/ui.docx'); print([ (p.style.name,p.text) for p in dd.paragraphs]); chk('Writer exports valid .docx', 'Incident report' in dd.paragraphs[0].text and dd.paragraphs[0].style.name=='Heading 1')
        await pg.keyboard.press('Control+s'); await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','report.wdoc'); await pg.click('.dlg .btn.pri'); await pg.wait_for_timeout(400)
        chk('Writer saved .wdoc to vault', await pg.evaluate("__K.vault.has('report.wdoc')"))
        # Mail
        await pg.evaluate('''async()=>{const K=__K;const nl='\\r\\n';const eml=['From: Alice <a@x.org>','To: me@y.org','Subject: Ransom note drill','Date: Mon, 14 Dec 2026 09:00:00 +0000','MIME-Version: 1.0','Content-Type: multipart/alternative; boundary="B"','','--B','Content-Type: text/plain; charset=utf-8','','Plain body here','--B','Content-Type: text/html; charset=utf-8','','<h2>Rich</h2><img src="https://evil.example/p.png"><script>document.title="PWNED"<\\/script>','--B--',''].join(nl);
          await K.vault.put('Inbox/drill.eml',K.utf8(eml),'message/rfc822');}''')
        await pg.evaluate("()=>__K.launch('mail')"); await pg.wait_for_selector('.mitem'); await pg.click('.mitem')
        chk('Mail shows plain text', 'Plain body here' in await pg.inner_text('.mbody'))
        await pg.click('button:has-text("Rich view")'); await pg.wait_for_selector('iframe.mframe'); await pg.wait_for_timeout(500)
        fr=[f for f in pg.frames if f!=pg.main_frame]; chk('Rich view iframe loaded (CSP frame-src ok)', len(fr)==1, [f.url for f in pg.frames])
        title=await pg.title(); chk('script in mail did not run', title!='PWNED', title)
        if fr:
            try: ttxt=await fr[0].evaluate('document.body.innerText'); print('iframe text:',ttxt)
            except Exception as e: print('iframe eval blocked (sandbox, expected):',str(e)[:80])
        # Authenticator
        await pg.click('.dk[aria-label="Authenticator"]'); await pg.wait_for_selector('button:has-text("Add account")'); await pg.click('button:has-text("Add account")')
        await pg.fill('.dlg input[placeholder="Service (e.g. GitHub)"]','Example'); await pg.fill('.dlg input[placeholder="Account"]','me@y.org'); await pg.fill('.dlg input[placeholder^="Secret"]','GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'); await pg.click('.dlg .btn.pri')
        await pg.wait_for_selector('.otp .code'); await pg.wait_for_timeout(1300)
        code=(await pg.inner_text('.otp .code')).replace(' ',''); exp=await pg.evaluate("__K.lib.totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',__K.time.now())")
        chk('Authenticator shows live TOTP', code==exp and len(code)==6, (code,exp)); chk('TOTP secret stored in vault', await pg.evaluate("__K.vault.has('System/authenticator.json')"))
        # Clock manual set
        await pg.click('.dk[aria-label="Clock"]'); await pg.wait_for_selector('.big-time')
        await pg.click('button:has-text("Sync from network")'); await pg.wait_for_selector('text=No network source answered',timeout=15000); chk('Clock sync degrades gracefully offline', True)
        # screenshot full desktop
        await pg.screenshot(path='/tmp/s_multi.png')
        # Save vault (download fallback)
        await pg.click('.win:has-text("Vault") >> button:has-text("Save")') if False else None
        await pg.evaluate("document.querySelectorAll('.win').forEach((w,i)=>{if(i>0)w.classList.add('min')})")
        async with pg.expect_download() as dl:
            await pg.locator('.win:not(.min) .toolbar button:has-text("Save")').first.click()
        d=await dl.value; await d.save_as('/tmp/ui.shtfvault'); size=len(open('/tmp/ui.shtfvault','rb').read()); chk('Vault saved/downloaded', size>1000, size)
        raw=open('/tmp/ui.shtfvault','rb').read(); chk('file begins with magic, no plaintext leaks', raw[:8]==b'SHTFVLT1' and b'backups are in the safe' not in raw and b'Incident report' not in raw and b'Plain body' not in raw)
        # reopen in fresh page via file chooser
        pg2,errs2=await boot(b)
        async with pg2.expect_file_chooser() as fc:
            await pg2.click('button:has-text("Open vault file")')
        await (await fc.value).set_files('/tmp/ui.shtfvault')
        await pg2.wait_for_selector('.dlg input[type=password]'); await pg2.fill('.dlg input','wrong wrong wrong'); await pg2.click('.dlg .btn.pri')
        await pg2.wait_for_selector('.dlg .err:has-text("Wrong")'); chk('wrong passphrase message in UI', True)
        await pg2.fill('.dlg input',PASS); await pg2.click('.dlg .btn.pri'); await pg2.wait_for_selector('.tbl tbody tr')
        names=await pg2.evaluate("__K.vault.list().map(f=>f.name)"); print(names); chk('reopened vault has all files', all(n in names for n in ['note.txt','report.wdoc','dropped.txt','Inbox/drill.eml','System/authenticator.json']), names)
        await pg2.dblclick('.tbl tr:has-text("note.txt")'); await pg2.wait_for_selector('textarea.ed'); await pg2.wait_for_timeout(300)
        chk('double-click opens file in Text', 'safe' in await pg2.input_value('textarea.ed'))
        await pg2.screenshot(path='/tmp/s_reopen.png')
        await pg2.evaluate("document.querySelector('.win:has(.tbl)')")
        # lock via chip + sanity
        await pg2.evaluate("__K.vault.lock()"); await pg2.wait_for_timeout(200); chk('lock hides names', (await pg2.evaluate("__K.vault.list().length"))==0 and await pg2.locator('text=is locked').count()>=0)
        exp=lambda e: ('evil.example' in e) or ('Blocked script execution' in e); un=[e for e in errs+errs2 if not exp(e)]; print('unexpected errors:',un); chk('no unexpected page errors (hostile-mail blocks are expected)', not un); chk('hostile mail: remote image + script were blocked', sum(1 for e in errs if exp(e))>=2)
        print('\nPASS',len(OK),'FAIL',len(BAD),BAD); await b.close()
asyncio.run(main())
