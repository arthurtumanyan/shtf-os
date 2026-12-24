# Host app: appears only when the USB image's host bridge answers; talks to it correctly; hides itself elsewhere.
# Needs: playwright, google-chrome, busybox (httpd), jq, and the shtf-os-usb kit.
#   SHTF_KIT=/path/to/shtf-os-usb python3 test/t19_host.py          (run from the shtf-os repo root, after: node build.mjs --test)
import asyncio, os, shutil, subprocess, sys, time, http.server, threading, pathlib
from playwright.async_api import async_playwright
ROOT=pathlib.Path(__file__).resolve().parent.parent
KIT=pathlib.Path(os.environ.get('SHTF_KIT','/home/claude/shtf-os-usb'))/'config/overlay'
BUNDLE=ROOT/'dist/shtf-os.test.html'
W=pathlib.Path('/tmp/t19'); OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
INIT="window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;"
def harness(with_cgi=True):
    shutil.rmtree(W,ignore_errors=True); (W/'doc/cgi-bin').mkdir(parents=True); (W/'state').mkdir()
    shutil.copy(BUNDLE,W/'doc/index.html')
    if with_cgi: shutil.copy(KIT/'opt/shtf-os/cgi-bin/host',W/'doc/cgi-bin/host')
    (W/'state/token').write_text('ab'*32)
    (W/'fakedoas').write_text('#!/bin/sh\necho "doas $*" >> /tmp/t19/doas.log\ncase "$1" in */power) exit 0;; esac\nexec "$@"\n'); (W/'doas.log').write_text('')
    os.chmod(W/'fakedoas',0o755); os.chmod(W/'doas.log',0o666)
    subprocess.run(['chmod','-R','a+rX',str(W/'doc'),str(KIT/'usr/local/libexec')])
    subprocess.run(['chown','-R','nobody',str(W/'state')]); os.chmod(W/'state',0o700)
    env=dict(os.environ,SHTF_HOST_LIB=str(KIT/'usr/local/libexec/shtf-host'),SHTF_HOST_STATE=str(W/'state'),SHTF_HOST_DOAS=str(W/'fakedoas'))
    return subprocess.Popen(['busybox','httpd','-f','-p','127.0.0.1:8080','-h',str(W/'doc'),'-u','nobody'],env=env)
async def until(pg,expr,t=25):
    end=time.time()+t
    while time.time()<end:
        if await pg.evaluate(expr): return True
        await asyncio.sleep(0.2)
    raise TimeoutError(expr)
async def boot(b,url):
    pg=await b.new_page(viewport={'width':1360,'height':900}); errs=[]
    pg.on('pageerror',lambda e:errs.append('pageerror '+str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    await pg.add_init_script(INIT); await pg.goto(url); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
    return pg,errs
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        # ---- A: bridge present
        srv=harness(); time.sleep(1)
        try:
            pg,errs=await boot(b,'http://127.0.0.1:8080/index.html')
            chk('Host app registered when the bridge answers', await pg.evaluate('__K.apps.has("host")'))
            await pg.evaluate('__K.launch("host")'); await pg.wait_for_selector('.win:has(.sys) .kv')
            await pg.wait_for_selector('.win:has(.sys) table.tbl tbody tr')
            txt=await pg.inner_text('.win:has(.sys)')
            chk('status card shows image version and interfaces', 'Image' in txt and 'Gateway' in txt and ('eth0' in txt or 'lo' not in txt), txt[:300])
            # ping validation in the page
            await pg.fill('.win:has(.sys) input[placeholder^="Host name"]','1.1.1.1;id'); await pg.click('.win:has(.sys) button:text-is("Ping")')
            await until(pg,'document.querySelector(".win:has(.sys) pre").textContent.includes("Enter a host name")')
            chk('ping rejects bad input before sending', 'ping' not in open(W/'doas.log').read())
            await pg.fill('.win:has(.sys) input[placeholder^="Host name"]','127.0.0.1'); await pg.click('.win:has(.sys) button:text-is("Ping")')
            await until(pg,'document.querySelector(".win:has(.sys) pre").textContent.length>0 && !document.querySelector(".win:has(.sys) pre").textContent.startsWith("Pinging")')
            chk('ping reaches the helper through doas', '/ping 127.0.0.1 3' in open(W/'doas.log').read(), open(W/'doas.log').read())
            await pg.click('.win:has(.sys) button:text-is("Run diagnostics")')
            await until(pg,'document.body.innerText.includes("SHTF OS host diagnostics")')
            chk('diagnostics report shown with Copy/Download/Save buttons', await pg.locator('.win:has(.sys) button:text-is("Download")').count()==1)
            # power with an unsaved vault: warns, Cancel does nothing
            await pg.evaluate('__K.vault.create("correct horse battery staple")')
            chk('test vault is dirty', await pg.evaluate('__K.vaults.some(v=>v.dirty)'))
            await pg.click('.win:has(.sys) button:text-is("Power off")'); await pg.wait_for_selector('.modal, .dlg, [class*=modal]')
            mt=await pg.inner_text('body')
            chk('power off warns about unsaved vault', 'Unsaved changes' in mt, mt[-300:])
            await pg.click('button:text-is("Cancel")')
            chk('cancel sends no power request', 'power' not in open(W/'doas.log').read())
            await pg.close()
            # clean power off
            pg,errs=await boot(b,'http://127.0.0.1:8080/index.html'); await pg.evaluate('__K.launch("host")'); await pg.wait_for_selector('.win:has(.sys) button:text-is("Power off")')
            await pg.click('.win:has(.sys) button:text-is("Power off")'); await pg.wait_for_selector('button:text-is("Power off") >> nth=-1')
            btns=pg.locator('button:text-is("Power off")'); await btns.last.click()
            await until(pg,'document.body.innerText.includes("Powering off")')
            time.sleep(1.5)
            chk('power off request reached the bridge', 'power poweroff' in open(W/'doas.log').read(), open(W/'doas.log').read())
            chk('no CSP or page errors (bridge present)', not [e for e in errs if 'Content Security' in e or 'pageerror' in e], errs)
            await pg.close()
            # taskbar power off
            open(W/'doas.log','w').write('')
            pg,errs=await boot(b,'http://127.0.0.1:8080/index.html')
            chk('taskbar has a power off button with the bridge', await pg.locator('.dock button[aria-label="Power off"]').count()==1)
            await pg.click('.dock button[aria-label="Power off"]'); await pg.wait_for_selector('.modal, .dlg, [class*=modal]')
            chk('taskbar power off asks first', 'Power off this computer now?' in await pg.inner_text('body'))
            await pg.click('button:text-is("Cancel")'); time.sleep(0.5)
            chk('cancel from the taskbar sends no power request', 'power' not in open(W/'doas.log').read())
            await pg.click('.dock button[aria-label="Power off"]'); await pg.wait_for_selector('.modal, .dlg, [class*=modal]')
            await pg.locator('button:text-is("Power off")').last.click()
            await until(pg,'document.body.innerText.includes("Powering off")'); time.sleep(1.5)
            chk('taskbar power off reached the bridge', 'power poweroff' in open(W/'doas.log').read(), open(W/'doas.log').read())
            await pg.close()
        finally: srv.terminate(); srv.wait()
        # ---- B: opened as a file
        pg,errs=await boot(b,'file://'+str(BUNDLE))
        chk('no Host app from file://', not await pg.evaluate('__K.apps.has("host")'))
        chk('no taskbar power button from file://', await pg.locator('.dock button[aria-label="Power off"]').count()==0); await pg.close()
        # ---- C: served on 8080 without the bridge (plain static server)
        class H(http.server.SimpleHTTPRequestHandler):
            def __init__(s,*a,**k): super().__init__(*a,directory=str(W/'doc'),**k)
            def log_message(s,*a): pass
        srv=harness(with_cgi=False); srv.terminate(); srv.wait()
        hs=http.server.ThreadingHTTPServer(('127.0.0.1',8080),H); threading.Thread(target=hs.serve_forever,daemon=True).start()
        pg,errs=await boot(b,'http://127.0.0.1:8080/index.html')
        chk('no Host app when the bridge is absent (404)', not await pg.evaluate('__K.apps.has("host")'))
        chk('no taskbar power button without the bridge', await pg.locator('.dock button[aria-label="Power off"]').count()==0)
        chk('desktop still boots without the bridge', await pg.locator('.dock').count()==1); await pg.close(); hs.shutdown()
        await b.close()
    print(f'\n{len(OK)} passed, {len(BAD)} failed'); sys.exit(1 if BAD else 0)
asyncio.run(main())
