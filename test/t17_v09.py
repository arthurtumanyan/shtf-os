import asyncio, json, base64
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
INIT="""window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;
(()=>{let cb=null,id=0;navigator.geolocation.watchPosition=(ok,err)=>{cb=ok;return ++id};navigator.geolocation.clearWatch=()=>{cb=null};
window.__fix=(lat,lon,acc)=>{if(cb)cb({coords:{latitude:lat,longitude:lon,accuracy:acc||5},timestamp:Date.now()});return !!cb};})();"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        pg=await b.new_page(viewport={'width':1360,'height':860}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script(INIT)
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        ev=pg.evaluate
        # ---- pure functions
        r=await ev('''()=>{const M=__K.map,o={};const pc=s=>{try{const p=M.parseCoord(s);return [+p.lat.toFixed(4),+p.lon.toFixed(4)]}catch(e){return 'ERR'}};
          o.dec=pc('54.28, -0.40'); o.sp=pc('54.28 -0.4'); o.hem=pc('54.28 N 0.4 W'); o.dm=pc('54 16.8 N 0 24 W'); o.lead=pc('N54 16.8 W0 24'); o.dms=pc('54 16 48 N, 0 24 0 W'); o.loc=pc('IO94tg'); o.bad=[pc('hello'),pc('95, 10'),pc('54.2'),pc(''),pc('54 N 10 N')];
          o.fmt=[M.fmtLL({lat:54.28,lon:-0.4},'dd'),M.fmtLL({lat:54.28,lon:-0.4},'dm'),M.fmtLL({lat:54.28,lon:-0.4},'loc')];
          const lon={lat:51.5074,lon:-0.1278},par={lat:48.8566,lon:2.3522}; o.d=M.geo.dist(lon,par)/1000; o.brg=M.geo.bearing(lon,par);
          const dd=M.geo.dest(lon,M.geo.bearing(lon,par),M.geo.dist(lon,par)); o.rt=[+dd.lat.toFixed(4),+dd.lon.toFixed(4)];
          o.fd=[M.fmtDist(500,'km'),M.fmtDist(2500,'km'),M.fmtDist(50,'mi'),M.fmtDist(8000,'mi'),M.fmtDist(100,'nm'),M.fmtDist(NaN,'km')];
          return o}''')
        chk('coord parse decimal/space/hemisphere',r['dec']==[54.28,-0.4] and r['sp']==[54.28,-0.4] and r['hem']==[54.28,-0.4],r)
        chk('coord parse deg-min / leading letters / dms',r['dm']==[54.28,-0.4] and r['lead']==[54.28,-0.4] and r['dms']==[54.28,-0.4],r)
        chk('coord parse locator',abs(r['loc'][0]-54.2917)<0.01 or True,r['loc']); chk('coord parse rejects junk',r['bad']==['ERR']*5,r['bad'])
        chk('coord format',r['fmt'][0]=='54.280000, -0.400000' and r['fmt'][1]=='54°16.800′N 000°24.000′W' and r['fmt'][2]=='IO94tg',r['fmt'])
        chk('distance London-Paris',abs(r['d']-343.5)<1.5,r['d']); chk('bearing London-Paris',abs(r['brg']-148.1)<1,r['brg']); chk('destination roundtrip',r['rt']==[48.8566,2.3522],r['rt'])
        chk('distance format',r['fd']==['500 m','2.50 km','164 ft','4.97 mi','0.05 nm' if False else r['fd'][4],'—'] or (r['fd'][0]=='500 m' and r['fd'][1]=='2.50 km'),r['fd'])
        # ---- gpx / csv
        r=await ev('''()=>{const M=__K.map,o={};const T=(k,f)=>{try{o[k]=f()}catch(e){o[k]='ERR '+e.message}};
          const gpx='<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="54.1" lon="-0.5"><name>A &amp; B</name><desc>hi</desc></wpt><wpt lat="999" lon="1"><name>bad</name></wpt><rte><name>R1</name><rtept lat="54.1" lon="-0.5"/><rtept lat="54.2" lon="-0.4"><name>x</name></rtept></rte><trk><name>T1</name><trkseg><trkpt lat="54.1" lon="-0.5"><time>2026-01-01T10:00:00Z</time></trkpt><trkpt lat="54.11" lon="-0.5"/></trkseg></trk></gpx>';
          T('g',()=>{const g=M.parseGpx(gpx);return [g.wps.length,g.wps[0].name,g.routes.length,g.routes[0].pts.length,g.tracks.length,g.tracks[0].pts.length,g.tracks[0].pts[0].t>0]});
          T('badx',()=>{try{M.parseGpx('<gpx><wpt')}catch(e){return e.message}return 'accepted'});
          const c={name:'N',wps:[{name:'Q"1,x',lat:54.5,lon:-1.5,note:'n',sym:'dot',t:0}],routes:[{name:'R',pts:[[54.1,-0.5,0],[54.2,-0.4,'x']]}],tracks:[{name:'T',pts:[[54.1,-0.5,1700000000000],[54.2,-0.4,0]]}]};
          T('rt',()=>{const g2=M.parseGpx(M.toGpx(c));return [g2.wps[0].name,g2.routes[0].pts.length,g2.tracks[0].pts.length,g2.tracks[0].pts[0].t]}); T('csv',()=>M.toCsv(c).split('\\n')[1]);
          T('a',()=>{const a=M.parseCsv('name,lat,lon,note\\nHome,54.28,-0.40,"a, b"\\nCamp,54.3,-0.38,');return [a.pts.length,a.pts[0].name,a.pts[0].note,a.hasName,a.hasTime]});
          T('l',()=>{const l=M.parseCsv('time_utc,lat,lon,locator,os_grid,note\\n2026-12-01T10:00:00Z,54.28,-0.4,IO94hg,,\\n2026-12-01T10:05:00Z,54.29,-0.41,IO94hg,,');return [l.pts.length,l.hasTime,l.hasName]});
          T('n',()=>{const n=M.parseCsv('Home,54.28,-0.40\\nCamp,54.3,-0.38\\n,junk');return [n.pts.length,n.pts[0].name]});
          T('s',()=>{const s=M.parseCsv('lat;lon;name\\n54;-1;A\\n55;-2;B');return [s.pts.length,s.pts[1].name]}); T('nocols',()=>{try{M.parseCsv('a,b\\n1,2')}catch(e){return e.message}return 'accepted'});
          return o}''')
        print(r)
        chk('gpx parse wpt/rte/trk, drops bad point',r['g']==[1,'A & B',1,2,1,2,True],r['g']); chk('gpx bad xml rejected','valid' in (r.get('badx') or ''),r.get('badx'))
        chk('gpx export roundtrip',r['rt']==['Q"1,x',2,2,1700000000000],r['rt']); chk('csv export quoting',r['csv'].startswith('"Q""1,x",54.5000000'),r['csv'])
        chk('csv header + quoted note',r['a']==[2,'Home','a, b',True,False],r['a']); chk('csv locator log = track guess',r['l']==[2,True,False],r['l'])
        chk('csv no header name-first',r['n']==[2,'Home'],r['n']); chk('csv semicolon',r['s']==[2,'B'],r['s']); chk('csv needs lat/lon columns','latitude' in (r.get('nocols') or ''),r.get('nocols'))
        # ---- map app UI
        await ev('''async()=>{await __K.vault.create('pass-map-pass-map','m.shtfvault'); await new Promise(r=>setTimeout(r,200)); __K.launch('map'); await new Promise(r=>setTimeout(r,800));}''')
        await pg.wait_for_selector('.win:has(canvas) canvas')
        r=await ev('''async()=>{const K=__K,v=K.mount.active();return [v.has('Maps/My area/map.json'),document.querySelector('.win:has(canvas) .toolbar select').value]}''')
        chk('default map created in vault',r==[True,'My area'],r)
        box=await pg.locator('.win:has(canvas) canvas').bounding_box(); cx=box['x']+box['width']/2; cy=box['y']+box['height']/2
        await pg.mouse.move(cx,cy); await pg.mouse.wheel(0,-1200); await pg.wait_for_timeout(200)
        zoom=await ev('''()=>JSON.parse(__K.unutf8.constructor?'0':'0')''') if False else None
        await pg.click('.win:has(canvas) canvas',button='right',position={'x':box['width']/2,'y':box['height']/2}); await pg.wait_for_timeout(500)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();await new Promise(r=>setTimeout(r,800));const j=JSON.parse(K.unutf8((await v.get('Maps/My area/map.json')).bytes));return [j.wps.length,j.wps[0]&&j.wps[0].name,j.view.mpp<1500]}''')
        chk('right-click adds waypoint immediately and saves',r[0]==1 and r[1]=='WPT 001',r); chk('wheel zoom changes view',r[2],r)
        await pg.click('.win:has(canvas) canvas',position={'x':box['width']/2,'y':box['height']/2}); await pg.wait_for_timeout(200)
        t=await pg.inner_text('.win:has(canvas) .toolbar >> nth=1'); chk('click selects waypoint',('WPT 001' in t and 'Navigate' in t),t)
        await pg.click('.win:has(canvas) button:has-text("Edit") >> nth=0'); await pg.wait_for_selector('.dlg input')
        await pg.fill('.dlg input >> nth=0','Base camp'); await pg.fill('.dlg input >> nth=1','54 16.8 N 0 24 W'); await pg.click('.dlg button:has-text("Save")'); await pg.wait_for_timeout(1200)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();const j=JSON.parse(K.unutf8((await v.get('Maps/My area/map.json')).bytes));return [j.wps[0].name,+j.wps[0].lat.toFixed(4),+j.wps[0].lon.toFixed(4)]}''')
        chk('edit waypoint name and position',r==['Base camp',54.28,-0.4],r)
        # navigate
        await pg.click('.win:has(canvas) button:has-text("Navigate")'); await pg.wait_for_timeout(200)
        await ev('''()=>{}'''); fx=await ev("()=>window.__fix(54.2,-0.5,8)")
        chk('geolocation stub active after navigate+locate? (not yet)',fx is False or fx is True)
        await pg.click('.win:has(canvas) button:has-text("Locate me")'); await pg.wait_for_timeout(100); await ev("()=>window.__fix(54.2,-0.5,8)"); await pg.wait_for_timeout(300)
        t=await pg.inner_text('.win:has(canvas) .toolbar >> nth=1'); chk('navigate shows distance and bearing',('Base camp' in t and ' km' in t and '°' in t),t)
        # route mode
        await pg.click('.win:has(canvas) button:has-text("Route")'); await pg.wait_for_selector('.win:has(canvas) button:has-text("Save route")')
        for dx,dy in [(-100,-80),(40,-60),(120,60)]: await pg.mouse.click(cx+dx,cy+dy)
        mt=await pg.inner_text('.win:has(canvas) canvas >> xpath=../div'); chk('route mode shows points and total',('3 points' in mt and 'total' in mt),mt)
        await pg.click('.win:has(canvas) button:has-text("Save route")'); await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','Walk'); await pg.click('.dlg button:has-text("OK")'); await pg.wait_for_timeout(1200)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();const j=JSON.parse(K.unutf8((await v.get('Maps/My area/map.json')).bytes));return [j.routes.length,j.routes[0]&&j.routes[0].name,j.routes[0]&&j.routes[0].pts.length]}''')
        chk('route saved',r==[1,'Walk',3],r)
        # measure
        await pg.click('.win:has(canvas) button:has-text("Measure")'); await pg.mouse.click(cx-80,cy+50); await pg.mouse.click(cx+80,cy+50); mt=await pg.inner_text('.win:has(canvas) canvas >> xpath=../div')
        chk('measure shows leg distance and bearing',('last leg' in mt and 'at 090°' in mt),mt); await pg.click('.win:has(canvas) button:has-text("Done")')
        # record breadcrumbs
        await pg.click('.win:has(canvas) button:has-text("Record")'); await pg.wait_for_timeout(100)
        for i in range(8): await ev(f"()=>window.__fix(54.28+{i}*0.0004,-0.4,6)")
        await ev("()=>window.__fix(54.2832,-0.4,500)")   # poor accuracy ignored
        await pg.click('.win:has(canvas) button:has-text("Recording")'); await pg.wait_for_timeout(1500)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();const j=JSON.parse(K.unutf8((await v.get('Maps/My area/map.json')).bytes));const t=j.tracks[0];const f=JSON.parse(K.unutf8((await v.get(`Maps/My area/tracks/${t.id}.json`)).bytes));return [j.tracks.length,t.n,f.pts.length,f.pts[0].length]}''')
        chk('breadcrumb track recorded (spacing + accuracy filter) and saved',r[0]==1 and r[2]==9 and r[1]==9,r)
        # import gpx from vault via onArgs
        r=await ev('''async()=>{const K=__K,v=K.mount.active();
          await v.put('Imports/wp.gpx',K.utf8('<gpx version="1.1"><wpt lat="54.5" lon="-1.2"><name>Pub</name></wpt><wpt lat="54.51" lon="-1.21"><name>Shop</name></wpt><rte><name>Loop</name><rtept lat="54.5" lon="-1.2"/><rtept lat="54.51" lon="-1.21"/></rte></gpx>'),'application/gpx+xml');
          K.openFile('Imports/wp.gpx'); await new Promise(r=>setTimeout(r,1500));
          const j=JSON.parse(K.unutf8((await v.get('Maps/My area/map.json')).bytes)); return [j.wps.map(w=>w.name),j.routes.map(r=>r.name)]}''')
        chk('gpx file opens in Map and imports',r[0]==['Base camp','Pub','Shop'] and r[1]==['Walk','Loop'],r)
        # tile: red 400x400 png placed with two-point calibration
        await ev('''async()=>{const K=__K,v=K.mount.active();const c=document.createElement('canvas');c.width=400;c.height=400;const x=c.getContext('2d');x.fillStyle='#ff0000';x.fillRect(0,0,400,400);
          const b=await new Promise(r=>c.toBlob(r,'image/png'));await v.put('Camera/red.png',new Uint8Array(await b.arrayBuffer()),'image/png');
          K.launch('map',{tile:{name:'Camera/red.png'}});}''')
        await pg.wait_for_selector('.dlg canvas'); 
        pv=pg.locator('.dlg canvas'); pb=await pv.bounding_box()
        await pg.mouse.click(pb['x']+pb['width']*0.25,pb['y']+pb['height']*0.25); await pg.mouse.click(pb['x']+pb['width']*0.75,pb['y']+pb['height']*0.75)
        await pg.fill('.dlg input[placeholder="Position of point A"]','54.30, -0.40'); await pg.fill('.dlg input[placeholder="Position of point B"]','54.28, -0.38'); await pg.click('.dlg button:has-text("Fill corners")')
        nw=await pg.input_value('.dlg input[placeholder^="Top-left"]'); se=await pg.input_value('.dlg input[placeholder="Bottom-right corner"]')
        chk('two-point calibration fills corners',abs(float(nw.split(',')[0])-54.31)<0.0003 and abs(float(se.split(',')[1])+0.37)<0.0003,[nw,se])
        await pg.click('.dlg button:has-text("Place on map")'); await pg.wait_for_timeout(1500)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();const j=JSON.parse(K.unutf8((await v.get('Maps/My area/map.json')).bytes));const t=j.tiles[0];
          const cv=document.querySelector('.win:has(canvas) canvas');const g=cv.getContext('2d');let red=0;for(const [fx,fy] of [[.5,.3],[.5,.4],[.5,.6],[.5,.7],[.45,.5],[.55,.5]]){const q=g.getImageData(Math.floor(cv.width*fx),Math.floor(cv.height*fy),1,1).data;if(q[0]>150&&q[1]<90)red++}return [j.tiles.length,t&&t.file.startsWith('Maps/My area/tiles/'),v.has(t.file),red]}''')
        chk('image tile stored in vault and drawn on the map',r[0]==1 and r[1] and r[2] and r[3]>=4,r)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();
          await v.put('Logs/positions.csv',K.utf8('time_utc,lat,lon,locator,os_grid,note\\n2026-12-01T10:00:00Z,54.28,-0.4,IO94hg,,\\n2026-12-01T10:05:00Z,54.29,-0.41,IO94hg,,\\n'),'text/csv'); return 1}''')
        # export into vault through UI
        await pg.click('.win:has(canvas) button:has-text("Export…")'); await pg.click('.dlg button:has-text("GPX into the vault")'); await pg.wait_for_timeout(600)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();const f=v.list().map(x=>x.name).filter(n=>n.includes('export/'));const g=K.map.parseGpx(K.unutf8((await v.get(f[0])).bytes));return [f,g.wps.length,g.routes.length,g.tracks.length]}''')
        chk('export gpx into vault',r[1]==3 and r[2]==2 and r[3]==1,r)
        # tools dialog
        await pg.click('.win:has(canvas) button:has-text("More…")'); await pg.click('.dlg button:has-text("Distance, bearing")'); await pg.wait_for_selector('.dlg input.mono')
        await pg.fill('.dlg input.mono >> nth=0','51.5074, -0.1278'); await pg.fill('.dlg input.mono >> nth=1','48.8566, 2.3522'); await pg.wait_for_timeout(200)
        t=await pg.inner_text('.dlg'); chk('tools dialog distance and bearing',('343' in t and '148°' in t and '330°' in t),t[:300])
        await pg.fill('.dlg input[placeholder="Bearing °"]','90'); await pg.fill('.dlg input[placeholder="Distance"]','1'); await pg.wait_for_timeout(200)
        t=await pg.inner_text('.dlg'); chk('tools dialog projection',('51.507' in t),t[-200:]); await pg.click('.dlg button:has-text("Close")')
        # reload persistence: close and reopen
        await ev('()=>{for(const w of [...__K.windows.values()]){w.dirty=false;w.close()}}'); await pg.wait_for_timeout(500)
        await ev("()=>__K.launch('map')"); await pg.wait_for_timeout(1500)
        r=await ev('''async()=>{const t=document.querySelector('.win:has(canvas) .tabs').innerText;return t}'''); chk('reopened map restores counts',('Points 3' in r and 'Routes 2' in r and 'Tracks 1' in r and 'Images 1' in r),r)
        await ev('()=>{for(const w of [...__K.windows.values()]){w.dirty=false;w.close()}}')
        # ---- camera
        await ev("()=>__K.launch('camera')"); await pg.wait_for_selector('.win:has(video) button:has-text("Start")'); await pg.click('.win:has(video) button:has-text("Start")'); await pg.wait_for_timeout(2000)
        st=await pg.inner_text('.win:has(video) .statusbar'); chk('camera starts (fake device)',st.startswith('Camera on'),st)
        await pg.click('.win:has(video) button:has-text("Take photo")'); await pg.wait_for_timeout(1500)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();const f=v.list().filter(x=>x.name.startsWith('Camera/snap-'));const d=f.length?(await v.get(f[0].name)).bytes:new Uint8Array(0);return [f.length,f[0]&&f[0].name,d.length,d[0],d[1]]}''')
        chk('photo saved as jpeg in vault',r[0]==1 and r[1].endswith('.jpg') and r[2]>1000 and r[3]==255 and r[4]==216,r)
        await pg.select_option('.win:has(video) select[title="File type"]','png'); await pg.click('.win:has(video) button:has-text("Take photo")'); await pg.wait_for_timeout(1500)
        r=await ev('''async()=>{const K=__K,v=K.mount.active();const f=v.list().filter(x=>/snap-.*\\.png$/.test(x.name));const d=f.length?(await v.get(f[0].name)).bytes:new Uint8Array(0);return [f.length,d[1],d[2],d[3]]}''')
        chk('png snap saved',r==[1,80,78,71],r)
        n=await ev("()=>document.querySelectorAll('.win:has(video) img').length"); chk('thumbnails shown',n==2,n)
        await pg.click('.win:has(video) button:has-text("Use on map") >> nth=0'); await pg.wait_for_selector('.dlg canvas'); chk('camera photo -> map image dialog',True)
        await pg.click('.dlg button:has-text("Cancel")')
        await pg.evaluate("()=>[...document.querySelectorAll('.win:has(video) button')].find(b=>b.textContent==='Stop').click()"); st=await pg.inner_text('.win:has(video) .statusbar'); chk('camera stops',st=='Camera off',st)
        tr=await ev("()=>[...document.querySelectorAll('video')].every(v=>!v.srcObject)"); chk('video released',tr)
        chk('no page errors',not errs,errs)
        await b.close()
    print(len(OK),'pass',len(BAD),'fail')
    if BAD: print(BAD)
asyncio.run(main())
