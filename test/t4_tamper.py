import asyncio, re, shutil
from playwright.async_api import async_playwright
SRC='/home/claude/shtf-os/dist/shtf-os.html'
html=open(SRC).read()
cases={}
# 1 edit a module (one char) leaving manifest alone
cases['edited kernel module']=html.replace("K.fmtSize = n =>","K.fmtSize = n =>  ",1) if "K.fmtSize = n =>" in html else html
# 2 swap a manifest hash to match an edited module but leave signature (signature must fail)
m=re.search(r'<script type="application/json" id="manifest">(.*?)</script>',html,re.S).group(1)
cases['edited manifest (sig invalid)']=html.replace(m,re.sub(r'"version":"[^"]*"','"version":"9.9.9"',m,count=1),1)
# 3 injected extra script element
_i=html.rindex('</body>'); cases['extra script injected']=html[:_i]+'<script>window.pwn=1</script>'+html[_i:]
# 4 CSP removed + module edited to try to run anyway
cases['edited module + CSP stripped']=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',cases['edited kernel module'],count=1)
# 5 control
cases['untouched']=html
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        for name,h in cases.items():
            f='/tmp/tamper.html'; open(f,'w').write(h)
            pg=await b.new_page(); await pg.goto('file://'+f); await pg.wait_for_timeout(1200)
            fail=await pg.locator('.bootfail').count(); btn=await pg.locator('#boot .btn.pri').count(); pwn=await pg.evaluate('window.pwn||0')
            log=(await pg.inner_text('.bootlog')).split('\n'); bad=[l for l in log if l.startswith('✗')]
            print(f'{name:34s} -> boot refused={bool(fail)} boot-button={bool(btn)} injected-script-ran={bool(pwn)}  {bad[:1]}')
            await pg.close()
        await b.close()
asyncio.run(main())
