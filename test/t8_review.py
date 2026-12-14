import asyncio
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=await b.new_page()
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        r=await pg.evaluate('''async()=>{const K=__K; const v=await K.vault.create('correct horse battery staple','t.shtfvault'); const o={};
          for(const n of ['../../System/settings.json','a/../b','a/./b','','dir/','a//b','/lead.txt','x\\\\y.txt']){ try{ await v.put(n,K.utf8('x'),'text/plain'); o[n]='ok'; }catch(e){ o[n]='rejected'; } }
          o.names=v.list().map(f=>f.name).sort(); return o}''')
        print(r)
        ok = all(r[k]=='rejected' for k in ['../../System/settings.json','a/../b','a/./b','','dir/']) and 'a/b' in r['names'] and 'lead.txt' in r['names'] and 'x/y.txt' in r['names']
        print('PASS path validation' if ok else 'FAIL path validation')
        r=await pg.evaluate('''()=>{const K=__K; const t=document.createElement('div'); const h=K.lib.sanitizeHtml('<p style="x:y" class="z" onclick="a()">hi<script>1</script><b>b</b></p>',t); return t.innerHTML}''')
        print('PASS sanitise strips attrs' if 'onclick' not in r and 'style' not in r and 'script' not in r else 'FAIL '+r)
        r=await pg.evaluate('''()=>{const T=null; return 1}''')
        print('errs',errs); await b.close()
asyncio.run(main())
