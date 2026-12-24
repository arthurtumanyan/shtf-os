# Host app: appears only when the USB image's host bridge answers; talks to it correctly; hides itself elsewhere.
# Needs: playwright, google-chrome, busybox (httpd), jq, and the shtf-os-usb kit.
#   SHTF_KIT=/path/to/shtf-os-usb python3 test/t19_host.py          (run from the shtf-os repo root, after: node build.mjs --test)
import asyncio, os, shutil, subprocess, sys, time, http.server, threading, pathlib
from playwright.async_api import async_playwright
ROOT=pathlib.Path(__file__).resolve().parent.parent
KIT=pathlib.Path(os.environ.get('SHTF_KIT','/home/claude/shtf-os-usb'))/'config/overlay'
BUNDLE=ROOT/'dist/shtf-os.test.html'
W=pathlib.Path('/tmp/t19'); OK=[];BAD=[]
TTYD=os.environ.get('SHTF_TTYD') or shutil.which('ttyd') or ''
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
INIT="window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;"
def harness(with_cgi=True):
    shutil.rmtree(W,ignore_errors=True); (W/'doc/cgi-bin').mkdir(parents=True); (W/'state').mkdir()
    shutil.copy(BUNDLE,W/'doc/index.html')
    if with_cgi: shutil.copy(KIT/'opt/shtf-os/cgi-bin/host',W/'doc/cgi-bin/host')
    (W/'state/token').write_text('ab'*32)
    (W/'state/scan').write_text('bssid / frequency / signal level / flags / ssid\naa:aa\t2412\t-50\t[WPA2-PSK-CCMP][ESS]\tHome\naa:ab\t2437\t-70\t[ESS]\tCafe\n')
    (W/'fakedoas').write_text('#!/bin/sh\necho "doas $*" >> /tmp/t19/doas.log\ncase "$1" in */power) exit 0;; esac\nexec "$@"\n'); (W/'doas.log').write_text('')
    (W/'fakessh').write_text('#!/bin/sh\necho "$@" > /tmp/t19/state/ssh.args\nprintf "Password: "\nread -r x\necho "$x" > /tmp/t19/state/ssh.got\necho done\nsleep 1\n')
    os.chmod(W/'fakessh',0o755); os.chmod(W/'fakedoas',0o755); os.chmod(W/'doas.log',0o666)
    subprocess.run(['chmod','-R','a+rX',str(W/'doc'),str(KIT/'usr/local/libexec')])
    subprocess.run(['chown','-R','nobody',str(W/'state')]); os.chmod(W/'state',0o700)
    env=dict(os.environ,SHTF_HOST_LIB=str(KIT/'usr/local/libexec/shtf-host'),SHTF_HOST_STATE=str(W/'state'),SHTF_HOST_DOAS=str(W/'fakedoas'),
             SHTF_HOST_FAKE_WIFI='1',SHTF_WIFI_CONF=str(W/'state/wifi.conf'),SHTF_WIFI_NOAPPLY='1',SHTF_WIFI_SCANFILE=str(W/'state/scan'),SHTF_WIFI_SCANKIND='wpa',SHTF_HOST_TTYD=TTYD or 'ttyd',SHTF_HOST_SSH=str(W/'fakessh'))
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
            # Wi-Fi card
            open(W/'doas.log','w').write('')
            pg,errs=await boot(b,'http://127.0.0.1:8080/index.html'); await pg.evaluate('__K.launch("host")')
            await pg.wait_for_selector('.win:has(.sys) h4:text-is("Wi-Fi")')
            chk('Wi-Fi card shows when the bridge offers wifi actions', True)
            await until(pg,'document.body.innerText.includes("No saved networks")')
            await pg.click('.win:has(.sys) button:text-is("Scan for networks")')
            await until(pg,'document.body.innerText.includes("secured")')
            bt=await pg.inner_text('body')
            chk('scan lists nearby networks with signal and security', 'Home' in bt and 'Cafe' in bt and '-50 dBm' in bt and 'open' in bt, bt[-400:])
            await pg.click('.win:has(.sys) .row:has-text("Home") button:text-is("Connect")')
            await pg.wait_for_selector('.win:has(.sys) input[type=password]')
            await pg.fill('.win:has(.sys) input[type=password]','short')
            await pg.click('.win:has(.sys) .card .card button:text-is("Connect")')
            chk('short passphrase is refused before sending', 'must be 8 to 63' in await pg.inner_text('body') and not os.path.exists(W/'state/wifi.conf'))
            await pg.fill('.win:has(.sys) input[type=password]','testpass99')
            await pg.click('.win:has(.sys) .card .card button:text-is("Connect")')
            time.sleep(1.5)
            conf=open(W/'state/wifi.conf').read() if os.path.exists(W/'state/wifi.conf') else ''
            chk('connect writes the network to wifi.conf', 'ssid=Home' in conf and 'psk=testpass99' in conf, conf)
            chk('passphrase never reached the doas command line', 'testpass99' not in open(W/'doas.log').read())
            chk('passphrase not kept in the page', 'testpass99' not in await pg.evaluate('document.body.innerHTML'))
            await until(pg,'document.body.innerText.includes("Could not join Home")',45)
            chk('failed join is reported honestly', True)
            await until(pg,'document.body.innerText.includes("1. Home")')
            chk('saved list shows the network', True)
            await pg.click('.win:has(.sys) button:text-is("Forget")'); await pg.wait_for_selector('.modal, .dlg, [class*=modal]')
            await pg.locator('button:text-is("Forget")').last.click()
            await until(pg,'document.body.innerText.includes("No saved networks")')
            chk('forget removes it', 'ssid=Home' not in (open(W/'state/wifi.conf').read()))
            if TTYD:
                await pg.evaluate('__K.launch("terminal")'); await pg.wait_for_selector('.win:has(.toolbar) button:text-is("SSH…")')
                await pg.click('.win:has(.toolbar) button:text-is("SSH…")')
                await pg.wait_for_selector('input[placeholder="pi"]')
                await pg.fill('input[placeholder="pi"]','scot'); await pg.fill('input[placeholder^="192.168"]','192.168.1.9')
                await pg.locator('button:text-is("Connect")').last.click()
                await until(pg,'1',5)
                for _ in range(40):
                    if os.path.exists(W/'state/ssh.args'): break
                    time.sleep(0.25)
                args=open(W/'state/ssh.args').read() if os.path.exists(W/'state/ssh.args') else ''
                chk('SSH starts ssh with the user, host and port', '-l scot -p 22 192.168.1.9' in args and 'StrictHostKeyChecking=ask' in args, args)
                await pg.keyboard.type('hunter2\n'); time.sleep(1.5)
                got=open(W/'state/ssh.got').read() if os.path.exists(W/'state/ssh.got') else ''
                chk('typed text reaches ssh through the gateway', got.strip()=='hunter2', got)
                chk('SSH needs no root helper', 'ssh' not in open(W/'doas.log').read())
                chk('gateway exits after the session', subprocess.run(['pgrep','-f','ttyd.*127.0.0.1'],capture_output=True).returncode!=0)
                await pg.evaluate('document.querySelectorAll(".win").forEach(w=>w.querySelector(".x,.close,[aria-label=Close]")&&w.querySelector(".x,.close,[aria-label=Close]").click())')
            chk('no page errors in the Wi-Fi flow', not [e for e in errs if 'pageerror' in e or 'Content Security' in e], errs)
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
        await pg.evaluate('__K.launch("terminal")'); await pg.wait_for_selector('.win:has(.toolbar) button:text-is("SSH…")')
        await pg.click('.win:has(.toolbar) button:text-is("SSH…")')
        await until(pg,'document.body.innerText.includes("cannot open raw TCP")',5); chk('SSH shows help without the bridge', True)
        chk('desktop still boots without the bridge', await pg.locator('.dock').count()==1); await pg.close(); hs.shutdown()
        await b.close()
    print(f'\n{len(OK)} passed, {len(BAD)} failed'); sys.exit(1 if BAD else 0)
asyncio.run(main())
