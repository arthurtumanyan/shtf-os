import asyncio, os
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
async def until(pg,expr,timeout=8000):
    for _ in range(timeout//100):
        if await pg.evaluate('()=>!!('+expr+')'): return True
        await pg.wait_for_timeout(100)
    raise Exception('timeout waiting for '+expr)
def rx(): return open('/tmp/aprs_rx.log').read().splitlines() if os.path.exists('/tmp/aprs_rx.log') else []
async def main():
    for f in ('/tmp/aprs_rx.log','/tmp/aprs_login.log'):
        if os.path.exists(f): os.remove(f)
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await b.new_context(viewport={'width':1360,'height':900}); pg=await ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;window.__ws=[];const W=window.WebSocket;window.WebSocket=function(u,p){window.__ws.push(u);return new W(u,p)};window.WebSocket.prototype=W.prototype;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        # pure functions
        r=await pg.evaluate('''()=>{const A=__K.aprs,o={}; o.n0=A.passcode('N0CALL'); o.n0s=A.passcode('n0call-7'); o.c=A.compress(49.5,-72.75,'/','>'); o.u=A.uncompressed(49.5,-72.75,'/','>');
          const pc=A.parse('M0ABC-7>APRS,WIDE1-1:'+A.positionPayload(54.2797,-0.4044,{tbl:'/',code:'-',comment:'hello'})); o.pc=pc;
          const pu=A.parse('M0ABC-7>APRS:'+A.positionPayload(-33.8568,151.2153,{tbl:'/',code:'>',comment:'syd',compact:false,msgcap:false})); o.pu=pu;
          o.msg=A.messagePayload('m0rwv-9','Test hello','12'); o.m=A.parse('X>APRS::M0RWV-9  :Test hello{12'); o.ack=A.parse('X>APRS::M0RWV-9  :ack12'); o.st=A.parse('X>APRS:>on air'); o.bad=A.parse('garbage');
          o.wx=A.parse('X>APRS:!4903.50N/07201.75W_220/004g005t077r000p000P000h50b09900'); o.valid=[A.validCall('M0RWV-7'),A.validCall('M0RWV-16'),A.validCall('XX'),A.validCall('m0rwv')]; return o}''')
        chk('APRS-IS passcode matches known value (N0CALL=13023), SSID ignored', r['n0']==13023 and r['n0s']==13023, r['n0'])
        chk('compressed position matches the APRS spec example', r['c'].startswith('/5L!!<*e7>'), r['c'])
        chk('uncompressed position format', r['u']=='4930.00N/07245.00W>', r['u'])
        chk('compressed round trip (Scarborough)', r['pc']['kind']=='position' and abs(r['pc']['lat']-54.2797)<.001 and abs(r['pc']['lon']+0.4044)<.001 and r['pc']['comment']=='hello', r['pc'])
        chk('uncompressed round trip (southern/eastern)', r['pu']['kind']=='position' and abs(r['pu']['lat']+33.8568)<.001 and abs(r['pu']['lon']-151.2153)<.001, r['pu'])
        chk('message payload padded to 9 and numbered', r['msg']==':M0RWV-9  :Test hello{12', r['msg'])
        chk('message parse: addressee, text, id; ack parse; status; garbage', r['m']['addressee']=='M0RWV-9' and r['m']['text']=='Test hello' and r['m']['id']=='12' and r['ack']['ctl']=='ack' and r['ack']['ctlId']=='12' and r['st']['kind']=='status' and r['bad'] is None, r)
        chk('weather in position packet decoded', 'wind 220' in r['wx']['info'] and '77 °F' in r['wx']['info'], r['wx']['info'])
        chk('callsign validation', r['valid']==[True,False,False,True], r['valid'])
        # open app: nothing connects
        await pg.evaluate("__K.launch('aprs',{})"); await pg.wait_for_selector('input[placeholder^="Your callsign"]')
        chk('opening the app opens no connection', (await pg.evaluate('window.__ws.length'))==0)
        chk('auto-poll defaults to Off', (await pg.evaluate("[...document.querySelectorAll('.win select')].find(s=>[...s.options].some(o=>o.text==='Every 5 min')).value"))=='0')
        call=pg.get_by_placeholder('Your callsign (e.g. M0ABC-7)'); await call.fill('m0rwv-7')
        lab=await pg.evaluate("[...document.querySelectorAll('.win span.mono')].map(e=>e.textContent).join('|')")
        chk('passcode shown for the callsign', 'APRS-IS passcode: '+str(await pg.evaluate("__K.aprs.passcode('M0RWV-7')")) in lab, lab)
        srv=pg.get_by_placeholder('wss://host:port')
        chk('default server is the secure APRS-IS WebSocket', (await srv.input_value())=='wss://ametx.com:8888', await srv.input_value())
        # server allow-list
        await srv.fill('ws://example.org:9'); await srv.dispatch_event('change')
        await pg.get_by_placeholder('To callsign').fill('M0RWV-9'); await pg.get_by_placeholder('Message (max 67 characters)').fill('Test from SHTF OS')
        await pg.locator('.win input[type=checkbox]').first.check()
        await pg.get_by_role('button',name='Send message').click(); await pg.wait_for_timeout(500)
        st=await pg.evaluate("document.querySelector('.win .locbody').innerText")
        chk('server outside the build allow-list is refused, nothing opened', 'not allowed in this build' in st and (await pg.evaluate('window.__ws.length'))==0, st[:300])
        await srv.fill('ws://127.0.0.1:7703'); await srv.dispatch_event('change')
        # licence unticked blocks send
        await pg.locator('.win input[type=checkbox]').first.uncheck()
        await pg.get_by_role('button',name='Send message').click(); await pg.wait_for_timeout(300)
        st=await pg.evaluate("document.querySelector('.win .locbody').innerText")
        chk('send is blocked until the licence box is ticked', 'licence box' in st and len(rx())==0, st[:200])
        await pg.locator('.win input[type=checkbox]').first.check()
        # bad message text
        await pg.get_by_placeholder('Message (max 67 characters)').fill('bad {text}')
        await pg.get_by_role('button',name='Send message').click(); await pg.wait_for_timeout(300)
        st=await pg.evaluate("document.querySelector('.win .locbody').innerText")
        chk('message with { | ~ is rejected', 'cannot contain' in st and len(rx())==0, st[:200])
        # send a message (id 7 so the mock ack matches)
        await pg.evaluate("__K.settings.aprs.n=7")
        await pg.get_by_placeholder('To callsign').fill('M0ABC-1'); await pg.get_by_placeholder('Message (max 67 characters)').fill('Test from SHTF OS')
        await pg.get_by_role('button',name='Send message').click(); await pg.wait_for_selector('.modal, [role=dialog], .mdl', timeout=3000) if False else await pg.wait_for_timeout(400)
        modal=await pg.evaluate("document.body.innerText")
        chk('confirm dialog shows the exact packet before sending', 'M0RWV-7>APZSHT,TCPIP*::M0ABC-1 :Test from SHTF OS{7' in modal and len(rx())==0, modal[-400:])
        await pg.get_by_role('dialog').get_by_role('button',name='Send').click(); await until(pg,"document.body.innerText.includes('Sent via MOCK1')")
        chk('message packet received by server exactly as built', rx()==['M0RWV-7>APZSHT,TCPIP*::M0ABC-1  :Test from SHTF OS{7'], rx())
        lg=open('/tmp/aprs_login.log').read()
        chk('login line: callsign, computed passcode, app name, no filter for send', 'user M0RWV-7 pass '+str(await pg.evaluate("__K.aprs.passcode('M0RWV-7')"))+' vers SHTF-OS 0.10.0' in lg and 'filter' not in lg, lg)
        chk('message counter advanced and sent list updated', (await pg.evaluate('__K.settings.aprs.n'))==8 and 'sent #7' in (await pg.evaluate("document.querySelector('.win .locbody').innerText")))
        # cancel path
        n0=len(rx()); await pg.get_by_role('button',name='Send message').click(); await pg.wait_for_timeout(300)
        await pg.get_by_placeholder('Message (max 67 characters)').fill('second'); await pg.get_by_role('button',name='Send message').click(); await pg.wait_for_timeout(400)
        await pg.get_by_role('dialog').get_by_role('button',name='Cancel').click(); await pg.wait_for_timeout(500)
        chk('cancelling the confirm sends nothing', len(rx())==n0)
        # position
        await pg.get_by_placeholder('Locator (IO94tg), lat,lon, airport or city').fill('IO94tg'); await pg.get_by_placeholder('Comment (max 43)').fill('SHTF OS test')
        await pg.get_by_role('button',name='Send position').click(); await pg.wait_for_timeout(400)
        modal=await pg.evaluate("document.body.innerText")
        chk('position confirm warns that it is public and shows location', 'shows your location' in modal and 'M0RWV-7>APZSHT,TCPIP*:=/' in modal, modal[-300:])
        await pg.get_by_role('dialog').get_by_role('button',name='Send').click(); await until(pg,"document.body.innerText.includes('Sent via MOCK1')")
        pk=[l for l in rx() if ':=/' in l][-1]; pp=await pg.evaluate("(l)=>__K.aprs.parse(l)",pk)
        chk('position packet is compact, decodes near IO94tg, carries comment', pp['kind']=='position' and abs(pp['lat']-54.28)<.1 and abs(pp['lon']+0.4)<.2 and pp['comment']=='SHTF OS test' and len(pk.split(':=')[1])==13+12, pk)
        # send-only style server that never replies (like the real send-only ports may)
        await pg.get_by_role('button',name='Send',exact=True).first.click()
        await call.fill('Q0TEST'); await pg.get_by_placeholder('To callsign').fill('M0ABC-1'); await pg.get_by_placeholder('Message (max 67 characters)').fill('silent server')
        await pg.get_by_role('button',name='Send message').click(); await pg.wait_for_timeout(300)
        await pg.get_by_role('dialog').get_by_role('button',name='Send').click(); await until(pg,"document.body.innerText.includes('did not reply')",9000)
        chk('send works when the server never answers, and says delivery is unconfirmed', any(l.startswith('Q0TEST>APZSHT') and 'silent server' in l for l in rx()), rx()[-2:])
        chk('login and packet go out together in the same session', 'user Q0TEST pass' in open('/tmp/aprs_login.log').read())
        lg=await pg.evaluate("document.querySelector('.win details pre').textContent")
        chk('Server log shows what was sent', '> user Q0TEST pass' in lg and '> Q0TEST>APZSHT' in lg, lg)
        await call.fill('M0RWV-7')
        # poll
        await pg.get_by_role('button',name='Inbox / Poll').click()
        await pg.evaluate("[...document.querySelectorAll('.win input[type=number]')].forEach(i=>{i.value=5;i.dispatchEvent(new Event('change'))})")
        n=len(open('/tmp/aprs_login.log').read().splitlines())
        await pg.get_by_role('button',name='Poll now').click(); await until(pg,"document.body.innerText.includes('new message')",12000)
        body=await pg.evaluate("document.querySelector('.win .locbody').innerText")
        chk('poll lists messages for my callsign only (and not others)', 'Hello from Abc' in body and 'not for you' not in body and 'M0ABC-1' in body, body[:500])
        chk('ack from the other station shown and marks my sent message acked', 'ack of #7' in body, body[:500])
        lg=open('/tmp/aprs_login.log').read().splitlines()
        chk('poll logs in with a message filter for my callsign', len(lg)==n+1 and lg[-1].endswith('filter g/M0RWV-7'), lg[-1])
        await pg.get_by_role('button',name='Poll now').click(); await until(pg,"document.body.innerText.includes('0 new messages')",12000)
        chk('second poll does not duplicate messages', (await pg.evaluate("document.querySelector('.win .locbody').innerText")).count('Hello from Abc')==1)
        # reply button moves to Send tab with callsign filled
        await pg.get_by_role('button',name='Reply').first.click()
        chk('Reply fills the To box on the Send tab', (await pg.get_by_placeholder('To callsign').input_value())=='M0ABC-1')
        chk('sent message flips to acked after the ack arrives', 'acked #7' in (await pg.evaluate("document.querySelector('.win .locbody').innerText")))
        await pg.get_by_role('button',name='Inbox / Poll').click()
        # sent list shows acked
        # auto poll
        await pg.evaluate("(()=>{const s=[...document.querySelectorAll('.win select')].find(s=>[...s.options].some(o=>o.text==='Every 1 min')); s.value='1'; s.dispatchEvent(new Event('change'))})()")
        t=await pg.evaluate("document.querySelector('.win .locbody').innerText")
        chk('auto-poll can be switched on and says when it runs', 'Auto-poll runs while this window is open' in t)
        await pg.evaluate("[...document.querySelectorAll('.win')].forEach(w=>w.querySelector('[aria-label=Close], .wclose, button[title=Close]')&&w.querySelector('[aria-label=Close], .wclose, button[title=Close]').click())")
        # decode tab
        await pg.evaluate("__K.launch('aprs',{})"); await pg.wait_for_timeout(300)
        await pg.get_by_role('button',name='Decode',exact=True).first.click()
        await pg.locator('.win textarea').fill('M0ABC-7>APRS,WIDE1-1:=/5L!!<*e7> !!SHTF\nX>APRS::M0RWV-7  :hi there{3\nnot a packet')
        await pg.get_by_role('button',name='Decode',exact=True).last.click(); await pg.wait_for_timeout(300)
        t=await pg.evaluate("document.querySelector('.win .locbody').innerText")
        chk('decoder shows position, message and flags junk', '49.5000, -72.7500' in t and 'to M0RWV-7: hi there' in t and 'Not an APRS packet' in t, t[-500:])
        await pg.get_by_role('button',name='Use position').first.click()
        chk('Use position sets the shared fix for Weather/Locator', await pg.evaluate("Math.abs(__K.lastFix.lat-49.5)<.001 && __K.lastFix.from.startsWith('APRS')"))
        # settings persisted in memory settings
        chk('settings hold callsign/server but never the passcode', await pg.evaluate("(()=>{const s=JSON.stringify(__K.settings.aprs);return s.includes('M0RWV-7')&&!s.includes('pass')&&!/\\d{5}/.test(s.replace(/\"n\":\\d+/,''))})()"), await pg.evaluate("JSON.stringify(__K.settings.aprs)"))
        chk('no page errors', not errs, errs)
        await b.close()
    print(f'\n{len(OK)} PASS / {len(BAD)} FAIL'); 
asyncio.run(main())
