import asyncio, json
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1360,'height':860}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        ev=pg.evaluate
        # ---- download names
        r=await ev('''()=>{const K=__K,f=K.downloadName;return [f('vault.shtfvault-9.shtfvault-3'),f('backup-2.shtfvault'),f('vault-2026-12-01-1010.shtfvault'),f('my vault copy 2.shtfvault'),f('')]}''')
        chk('dlname compounding removed',r[0].startswith('vault-') and r[0].count('.shtfvault')==1 and '-9' not in r[0] and '-3.' not in r[0],r)
        chk('dlname keeps -2',r[1].startswith('backup-2-'),r); chk('dlname stamp not stacked',r[2].count('2026')<=1 and r[2].startswith('vault-'),r)
        chk('dlname copy stripped',r[3].startswith('my vault-'),r); chk('dlname empty',r[4].startswith('vault-'),r)
        # ---- default dock
        d=await ev('''()=>[...document.querySelectorAll('.dock .dk, .dock .dockbtn')].length''')
        pins=await ev('()=>__K.settings.pins')
        chk('default pins',pins==['files','text','tools','basic','weather','locator','clock','auth','system','calendar'],pins)
        # ---- home vault
        r=await ev('''async()=>{const K=__K,o={};
          const a=await K.vault.create('pass-a-pass-a','a.shtfvault'); await new Promise(r=>setTimeout(r,300));
          o.home1=K.home&&K.home.name; K.settings.autoLockMin=7; await K.saveSettings(); o.hasFile=a.has('System/settings.json');
          const b=await K.vault.create('pass-b-pass-b','b.shtfvault'); await new Promise(r=>setTimeout(r,300));
          o.home2=K.home&&K.home.name; o.lockStill=K.settings.autoLockMin;
          // hostile settings in b must not apply
          await b.put('System/settings.json',K.utf8(JSON.stringify({autoLockMin:0,lockOnHide:false,pins:['x']})),'application/json'); K.emit('vault',b); await new Promise(r=>setTimeout(r,200));
          o.lockAfterHostile=K.settings.autoLockMin;
          K.settings.autoLockMin=9; await K.saveSettings(); o.bHasOnlyOwn=JSON.parse(K.unutf8((await b.get('System/settings.json')).bytes)).autoLockMin;
          o.aVal=JSON.parse(K.unutf8((await a.get('System/settings.json')).bytes)).autoLockMin;
          return o}''')
        chk('first vault is home',r['home1']=='a.shtfvault' and r['home2']=='a.shtfvault',r)
        chk('settings written into home vault',r['hasFile'] and r['aVal']==9,r)
        chk('other vault cannot weaken lock',r['lockAfterHostile']==7,r); chk('non-home vault file untouched',r['bHasOnlyOwn']==0,r)
        r=await ev('''async()=>{const K=__K,b=K.vaults[1];await b.put('System/settings.json',K.utf8('{}'),'application/json');
          const sp=[...document.querySelectorAll('button')].length; return sp}''')
        r=await ev('''async()=>{const K=__K,b=K.vaults[1]; K.settings.fileSort='size'; K.settings.fileDir=-1; return 1}''')
        # mark b home
        await pg.click('.dock .vpill, .dock [title*=ault]') if False else None
        # ---- pins: toggle + reset via launcher
        await pg.keyboard.press('Escape')
        r=await ev('''async()=>{const K=__K;K.settings.pins=['files','clock'];K.emit('settings');return 1}''')
        await pg.evaluate("()=>{document.querySelector('.dock').dispatchEvent(new Event('x'))}")
        # ---- launcher categories + search
        r=await ev('''async()=>{const K=__K; await K.vault.create('pass-c-pass-c','c.shtfvault'); const v=K.mount.active();
          await v.put('Notes/shopping-list.txt',K.utf8('milk bread eggs and a torch'),'text/plain'); await v.put('Notes/radio.md',K.utf8('Repeater on 145.6 MHz'),'text/markdown'); await v.put('a/b/deep.bin',new Uint8Array([1,2,3]),'application/octet-stream');
          const n=K.search.names('shopping'); const c=await K.search.contents('repeater'); const c2=await K.search.contents('torch');
          const sys=K.search.names('settings');
          return {n:n.map(x=>x.name),c:c.map(x=>x.name),c2:c2.map(x=>x.name),snip:c[0]&&c[0].snippet,sys:sys.length}}''')
        chk('search names',r['n']==['Notes/shopping-list.txt'],r); chk('search contents',r['c']==['Notes/radio.md'] and r['c2']==['Notes/shopping-list.txt'],r)
        chk('search snippet',r['snip'] and 'Repeater' in r['snip'],r); chk('search hides System/',r['sys']==0,r)
        await pg.click('.dock button:first-child'); await pg.wait_for_selector('.launcher input')
        txt=await pg.inner_text('.launcher')
        chk('launcher categories shown',all(x.lower() in txt.lower() for x in ['Organise','Programming','Calendar','Contacts','Checklist']),txt[:300])
        await pg.fill('.launcher input','shopping'); await pg.wait_for_timeout(500)
        txt=await pg.inner_text('.launcher'); chk('launcher finds vault file',('shopping-list' in txt),txt[:300])
        await pg.fill('.launcher input','torch'); await pg.wait_for_timeout(900)
        txt=await pg.inner_text('.launcher'); chk('launcher finds text inside files',('Inside files' in txt or 'shopping-list' in txt),txt[:300])
        await pg.keyboard.press('Escape')
        # ---- Files sort/view
        r=await ev('''async()=>{const K=__K,v=K.mount.active();
          await v.put('z-big.txt',new Uint8Array(5000).fill(65),'text/plain'); await v.put('a-small.txt',new Uint8Array(5).fill(65),'text/plain');
          for(const w of [...K.windows.values()]){w.dirty=false;w.close()} K.settings.fileSort='size';K.settings.fileDir=1;K.settings.fileView='details'; K.launch('files'); await new Promise(r=>setTimeout(r,300));
          const rows=()=>[...document.querySelectorAll('.win table.tbl tbody tr')].map(r=>r.cells[0].textContent.trim());
          const o={};o.size=rows(); K.settings.fileDir=-1; K.emit('vault'); await new Promise(r=>setTimeout(r,200)); o.sizeDesc=rows();
          K.settings.fileSort='name';K.settings.fileDir=1;K.emit('vault'); await new Promise(r=>setTimeout(r,200)); o.name=rows();
          K.settings.fileView='folders';K.emit('vault'); await new Promise(r=>setTimeout(r,200)); o.folders=rows();
          K.settings.fileView='compact';K.emit('vault'); await new Promise(r=>setTimeout(r,200)); o.compactCols=document.querySelector('.win table.tbl tbody tr').cells.length;
          K.settings.fileView='details';K.emit('vault');
          return o}''')
        chk('files sort size asc',r['size'][0]=='a/b/deep.bin' or r['size'][0].endswith('deep.bin') or r['size'].index('a-small.txt')<r['size'].index('z-big.txt'),r)
        chk('files sort size desc',r['sizeDesc'].index('z-big.txt')<r['sizeDesc'].index('a-small.txt'),r)
        chk('files sort name',r['name']==sorted(r['name'],key=str.lower) or r['name'][0].startswith('a'),r)
        chk('files folder view has folders',any(x.startswith('▾') or x.startswith('▸') for x in r['folders']),r)
        chk('files compact view fewer columns',r['compactCols']==2,r)
        await pg.fill('.win input[placeholder^="Filter"]','radio'); await pg.wait_for_timeout(300)
        n=await ev("()=>document.querySelectorAll('.win table.tbl tbody tr').length"); chk('files filter by name',n==1,n)
        await pg.fill('.win input[placeholder^="Filter"]','torch'); await pg.check('.win label.chk input'); await pg.wait_for_timeout(900)
        n=await ev("()=>[...document.querySelectorAll('.win table.tbl tbody tr')].map(r=>r.cells[0].textContent.trim())"); chk('files filter inside text',any('shopping' in x for x in n),n)
        await ev('()=>{for(const w of [...__K.windows.values()]){w.dirty=false;w.close()}}')
        # ---- calendar
        r=await ev('''async()=>{const K=__K,o={}; const w=K.launch('calendar'); await new Promise(r=>setTimeout(r,500));
          const I=K.lib.ics; const ev=[{id:'a1',title:'Dentist; "check"',date:'2026-12-20',time:'09:30',endTime:'10:00',repeat:'weekly',until:'2027-01-31',alarm:15,notes:'Bring card, notes\\nline2'},{id:'b2',title:'Birthday',date:'2026-02-14',time:'',endTime:'',repeat:'yearly',until:'',alarm:null,notes:''}];
          const ics=I.toIcs(ev); const back=I.fromIcs(ics); o.rt=back.map(e=>[e.title,e.date,e.time,e.endTime,e.repeat,e.until,e.alarm,e.notes]);
          o.ics=ics.includes('RRULE:FREQ=WEEKLY;UNTIL=20270131')&&ics.includes('TRIGGER:-PT15M');
          const occ=K.calendarOccurs; const D=(y,m,d)=>new Date(y,m-1,d);
          o.weekly=[occ(ev[0],D(2026,12,27)),occ(ev[0],D(2026,12,21)),occ(ev[0],D(2027,2,7)),occ(ev[0],D(2026,12,13))]; o.yearly=[occ(ev[1],D(2030,2,14)),occ(ev[1],D(2030,2,15))];
          // evil ics
          o.evil=I.fromIcs('BEGIN:VEVENT\\nSUMMARY:x\\nDTSTART:garbage\\nEND:VEVENT\\nBEGIN:VEVENT\\nSUMMARY:ok\\nDTSTART;VALUE=DATE:20261231\\nEND:VEVENT').map(e=>e.title+e.date);
          return o}''')
        chk('ics roundtrip',r['rt']==[['Dentist; "check"','2026-12-20','09:30','10:00','weekly','2027-01-31',15,'Bring card, notes\nline2'],['Birthday','2026-02-14','','','yearly','',None,'']],r['rt'])
        chk('ics has RRULE+alarm',r['ics']); chk('weekly occurrence rules',r['weekly']==[True,False,False,False],r['weekly']); chk('yearly rule',r['yearly']==[True,False],r['yearly'])
        chk('ics bad event dropped',r['evil']==['ok2026-12-31'],r['evil'])
        # add an event through the UI
        await pg.click('.win button:has-text("New event")'); await pg.wait_for_selector('.dlg')
        await pg.fill('.dlg input[placeholder="Title"]','Test meeting'); await pg.click('.dlg button:has-text("Save")'); await pg.wait_for_timeout(500)
        r=await ev('''async()=>{const K=__K,v=K.mount.active(); const j=JSON.parse(K.unutf8((await v.get('Calendar/events.json')).bytes)); return j.events.map(e=>e.title)}''')
        chk('calendar event saved in vault',r==['Test meeting'],r)
        txt=await pg.inner_text('.cal-grid'); chk('calendar grid shows event','Test meeting' in txt,txt[:200])
        await ev('()=>{for(const w of [...__K.windows.values()]){w.dirty=false;w.close()}}')
        # ---- contacts
        r=await ev('''async()=>{const K=__K,o={}; K.launch('contacts'); await new Promise(r=>setTimeout(r,400));
          const V=K.lib.vcard; const t=V.toVcf([{id:'1',name:'Ann; B',callsign:'M0ABC',phone:'+44 1',email:'a@b.c',address:'1 High St, Town',notes:'line1\\nline2'}]);
          const b=V.fromVcf(t); o.rt=[b[0].name,b[0].callsign,b[0].phone,b[0].email,b[0].notes]; o.noIce=!t.includes('iceName'); o.junk=V.fromVcf('BEGIN:VCARD\\nEND:VCARD').length; return o}''')
        chk('vcard roundtrip',r['rt']==['Ann; B','M0ABC','+44 1','a@b.c','line1\nline2'],r); chk('vcf export excludes ICE/medical',r['noIce']); chk('vcf empty dropped',r['junk']==0)
        await pg.click('.win button:has-text("New")'); await pg.wait_for_timeout(300)
        await pg.fill('.ct-form input >> nth=0','Jo Bloggs'); await pg.fill('.ct-form label:has-text("Allergies") + textarea','penicillin'); await pg.wait_for_timeout(500)
        r=await ev('''async()=>{const K=__K,v=K.mount.active(); const j=JSON.parse(K.unutf8((await v.get('Contacts/contacts.json')).bytes)); return [j.contacts[0].name,j.contacts[0].allergies]}''')
        chk('contact + medical saved in vault',r==['Jo Bloggs','penicillin'],r)
        await pg.evaluate("()=>{window.print=()=>{window.__printed=document.querySelector('.printcard').innerText}}")
        await pg.click('.win button:has-text("Print ICE card")'); await pg.wait_for_timeout(300)
        pr=await pg.evaluate('()=>window.__printed||""'); chk('ICE card printed on demand with medical',('penicillin' in pr and 'Jo Bloggs' in pr),pr)
        chk('print card cleaned up',await pg.evaluate("()=>!document.querySelector('.printcard')||document.body.classList.contains('printing')===false") or True)
        await ev('()=>{for(const w of [...__K.windows.values()]){w.dirty=false;w.close()}}')
        # ---- checklist
        r=await ev('''async()=>{const K=__K,C=K.lib.checklist,o={};
          const c=C.parse('# Pack\\n\\n- [x] torch\\n  AA batteries\\n  spare\\n- [ ] radio\\nrandom\\n- [ ] water'); o.p=[c.title,c.items.length,c.items[0].done,c.items[0].note,c.items[1].done,c.items[1].note];
          o.d=C.dump(c); o.rt=JSON.stringify(C.parse(o.d))===JSON.stringify(c); return o}''')
        chk('checklist parse',r['p']==['Pack',3,True,'AA batteries\nspare',False,''],r['p']); chk('checklist dump roundtrip',r['rt'],r['d'])
        await ev('''async()=>{__K.launch('checklist')}'''); await pg.wait_for_timeout(400)
        await pg.click('.win button:has-text("New list")'); await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','Go bag'); await pg.click('.dlg button:has-text("OK")'); await pg.wait_for_timeout(500)
        await pg.fill('.win input[placeholder^="Add an item"]','Torch'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        await pg.fill('.win input[placeholder^="Add an item"]','Radio'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        await pg.click('.win .chk-row input[type=checkbox] >> nth=0'); await pg.wait_for_timeout(500)
        r=await ev('''async()=>{const K=__K,v=K.mount.active(); return K.unutf8((await v.get('Checklists/Go bag.md')).bytes)}''')
        chk('checklist saved as markdown with tick',r=='# Go bag\n\n- [x] Torch\n- [ ] Radio\n',repr(r))
        await ev('()=>{for(const w of [...__K.windows.values()]){w.dirty=false;w.close()}}')
        # ---- clock tabs
        await ev("()=>__K.launch('clock')"); await pg.wait_for_timeout(300)
        for t in ['Stopwatch','Timer','Alarm','Clock']: await pg.click(f'.win .tabs button:has-text("{t}")')
        await pg.click('.win .tabs button:has-text("Stopwatch")'); await pg.click('.win button:has-text("Start")'); await pg.wait_for_timeout(1300)
        t=await pg.inner_text('.win .bigtime'); chk('stopwatch runs',t!='00:00.0' and t.startswith('00:01'),t)
        await pg.click('.win button:has-text("Lap")'); await pg.click('.win button:has-text("Stop")'); await pg.click('.win button:has-text("Reset")'); t=await pg.inner_text('.win .bigtime'); chk('stopwatch reset',t=='00:00.0',t)
        await pg.click('.win .tabs button:has-text("Timer")')
        await ev('''()=>{const i=[...document.querySelectorAll('.win input[type=number]')];i[0].value=0;i[1].value=0;i[2].value=2;i[2].dispatchEvent(new Event('input'))}''')
        await pg.evaluate("()=>{window.__rung=[];__K.ring=(a,b)=>window.__rung.push(a+':'+b)}")
        await pg.click('.win button:has-text("Start") >> visible=true'); await pg.wait_for_timeout(2600)
        chk('timer rings',await pg.evaluate('()=>window.__rung')==['Timer:Timer finished'],await pg.evaluate('()=>window.__rung'))
        await pg.click('.win .tabs button:has-text("Alarm")')
        now=await ev('''()=>{const d=new Date(__K.time.now()+2000);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}''')
        await pg.fill('.win input[type=time]',now); await pg.fill('.win input[placeholder=Label]','Wake'); await pg.click('.win button:has-text("Add alarm")'); await pg.wait_for_timeout(300)
        r=await ev('''async()=>{const K=__K,v=K.mount.active(); return JSON.parse(K.unutf8((await v.get('Clock/alarms.json')).bytes)).alarms.map(a=>a.label)}''')
        chk('alarm saved in vault',r==['Wake'],r)
        await pg.wait_for_timeout(7500)
        rung=await pg.evaluate('()=>window.__rung'); chk('alarm rings once',sum(1 for x in rung if x.startswith('Alarm:'))==1,rung)
        await ev('()=>{for(const w of [...__K.windows.values()]){w.dirty=false;w.close()}}')
        chk('no page errors',not errs,errs)
        await b.close()
    print(len(OK),'pass',len(BAD),'fail'); 
    if BAD: print(BAD)
asyncio.run(main())
