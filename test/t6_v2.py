import asyncio
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1360,'height':820})
        errs=[]; pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e)))
        pg.on('console',lambda m: errs.append(m.text) if m.type=='error' and 'ERR_TUNNEL' not in m.text and 'Content Security' not in m.text else None)
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn')
        await pg.wait_for_timeout(1200)
        await pg.screenshot(path='/tmp/shots/a_boot_dark.png')
        print('errs',errs[:8])
        await b.close()
asyncio.run(main())
