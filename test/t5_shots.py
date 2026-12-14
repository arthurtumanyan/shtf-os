import asyncio
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1280,'height':800})
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.win')
        await pg.evaluate('''async()=>{const K=__K,V=K.vault; await V.create('correct horse battery staple');
          await V.put('Evidence/ransom-note.txt',K.utf8('Your files are encrypted...'),'text/plain');
          await V.put('Contracts/lease-2026.pdf',new Uint8Array(482113),'application/pdf');
          await V.put('Finance/accounts.csv',K.utf8('a,b\\n1,2'),'text/csv');
          await V.put('System/authenticator.json',K.utf8(JSON.stringify([{id:'a1',issuer:'GitHub',account:'scot',secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',digits:6,period:30,algo:'SHA1'},{id:'a2',issuer:'Microsoft 365',account:'scot@toridion.com',secret:'JBSWY3DPEHPK3PXP',digits:6,period:30,algo:'SHA1'}])),'application/json');
          const eml=['From: Peter <peter@aro.example>','To: scot@toridion.com','Subject: Restore plan for Monday','Date: Mon, 14 Dec 2026 09:00:00 +0000','Content-Type: text/plain; charset=utf-8','','Scot,','','Restore order is identity, then finance, then customer data.','Backups are on the offline NAS in the comms room.','','Peter'].join('\\r\\n');
          await V.put('Inbox/restore-plan.eml',K.utf8(eml),'message/rfc822');
          await V.put('Notes/runbook-draft.wdoc',K.utf8('<h1>Recovery plan</h1><p>Step one: <b>isolate</b> the network.</p><ul><li>Pull cables</li><li>Photograph screens</li></ul>'),'text/html');}''')
        await pg.evaluate("document.querySelectorAll('.win').forEach(w=>w.remove())")
        async def shot(app,args,name,w=None,h=None):
            await pg.evaluate("document.querySelectorAll('.win').forEach(w=>w.remove());__K.windows.clear()")
            await pg.evaluate(f"__K.launch('{app}',{args})")
            await pg.wait_for_timeout(700)
            win=pg.locator('.win').last
            await win.screenshot(path=f'/tmp/w_{name}.png')
        await shot('files','{}','files'); await shot('writer','{name:"Notes/runbook-draft.wdoc"}','writer'); 
        await shot('mail','{}','mail')
        await pg.click('.mitem'); await pg.wait_for_timeout(300); await pg.locator('.win').last.screenshot(path='/tmp/w_mail.png')
        await shot('auth','{}','auth'); await shot('system','{}','system')
        await b.close()
asyncio.run(main())
