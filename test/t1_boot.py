import asyncio, sys
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1280,'height':800})
        logs=[]
        pg.on('console',lambda m:logs.append((m.type,m.text)))
        pg.on('pageerror',lambda e:logs.append(('pageerror',str(e))))
        await pg.goto(F)
        await pg.wait_for_selector('#boot .btn, .bootfail',timeout=8000)
        print('BOOT LOG:\n'+await pg.inner_text('.bootlog'))
        print('fail?',await pg.locator('.bootfail').count())
        await pg.screenshot(path='/tmp/s_boot.png')
        await pg.click('#boot .btn')
        await pg.wait_for_selector('.win',timeout=5000)
        await pg.wait_for_timeout(400)
        await pg.screenshot(path='/tmp/s_desktop.png')
        print('windows:',await pg.locator('.win').count())
        for l in logs: print(l)
        await b.close()
asyncio.run(main())
