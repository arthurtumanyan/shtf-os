import asyncio, json
from playwright.async_api import async_playwright
F='file:///home/claude/shtf-os/dist/shtf-os.test.html'
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
MOCK='''()=>{ window.__calls=[]; window.fetch=async(u,o)=>{ window.__calls.push(String(u)); const U=new URL(u);
  if(U.hostname==='geocoding-api.open-meteo.com'){ const n=U.searchParams.get('name');
    if(n==='Scarborough') return new Response(JSON.stringify({results:[{name:'Scarborough',admin1:'England',country_code:'GB',latitude:54.28,longitude:-0.4},{name:'Scarborough',admin1:'Ontario',country_code:'CA',latitude:43.77,longitude:-79.26}]}));
    if(n==='Whitby') return new Response(JSON.stringify({results:[{name:'Whitby',admin1:'England',country_code:'GB',latitude:54.486,longitude:-0.613}]}));
    return new Response(JSON.stringify({generationtime_ms:1}));}
  if(U.hostname==='api.open-meteo.com'){ if(window.__fail) return new Response('{}',{status:500});
    const t=[...Array(168)].map((_,i)=>{const d=new Date(Date.UTC(2026,11,14,0,0)+i*3600e3);return d.toISOString().slice(0,13)+':00'});
    const mk=f=>t.map((_,i)=>f(i)); const days=[...Array(7)].map((_,i)=>'2026-12-'+String(14+i).padStart(2,'0'));
    return new Response(JSON.stringify({timezone:'Europe/London',current:{time:'2026-12-14T17:15',temperature_2m:6.4,apparent_temperature:3.1,relative_humidity_2m:81,precipitation:0.2,weather_code:61,cloud_cover:90,pressure_msl:1004.6,wind_speed_10m:14.2,wind_direction_10m:225,wind_gusts_10m:28.9,is_day:0},
      hourly:{time:t,temperature_2m:mk(i=>5+i%4),precipitation_probability:mk(i=>i%100),weather_code:mk(i=>i%3?3:61),is_day:mk(i=>0)},
      daily:{time:days,weather_code:[61,3,0,2,71,95,45],temperature_2m_max:[8,9,10,7,2,6,5],temperature_2m_min:[3,4,2,1,-2,0,1],precipitation_sum:[2.1,0,0,0,3,9,0],precipitation_probability_max:[80,10,0,5,70,95,20],sunrise:days.map(d=>d+'T07:50'),sunset:days.map(d=>d+'T15:50'),wind_speed_10m_max:[20,10,8,9,30,40,5]}}))}
  throw new TypeError('Failed to fetch') } }'''
async def until(pg,expr,timeout=5000):
    for _ in range(timeout//100):
        if await pg.evaluate('()=>!!('+expr+')'): return True
        await pg.wait_for_timeout(100)
    raise Exception('timeout waiting for '+expr)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await b.new_context(viewport={'width':1360,'height':820}); pg=await ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;window.showDirectoryPicker=undefined;")
        await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        await pg.evaluate(MOCK)
        # offline resolution
        r=await pg.evaluate('''()=>{const W=__K.weather,o={}; o.lhr=W.resolveLocal('lhr'); o.egll=W.resolveLocal('EGLL'); o.ll=W.resolveLocal('54.28, -0.40'); o.loc=W.resolveLocal('IO94tg'); o.city=W.resolveLocal('Scarborough'); o.badll=W.resolveLocal('91,10'); o.zzz=W.resolveLocal('ZZZ'); o.lba=W.resolveLocal('LBA'); o.man=W.resolveLocal('Man'); return o}''')
        chk('airport IATA/ICAO resolve offline', r['lhr'] and r['lhr']['kind']=='airport' and abs(r['lhr']['lat']-51.47)<.01 and r['egll']['name']==r['lhr']['name'], r)
        chk('lat,lon and locator resolve offline', r['ll']['kind']=='coordinates' and r['loc']['kind']=='locator' and abs(r['loc']['lat']-54.28)<.1 and r['badll'] is None, r)
        chk('plain city names and unknown codes fall through to search', r['city'] is None and r['zzz'] is None, r)
        # request URL
        u=await pg.evaluate("__K.weather.forecastUrl({lat:54.2797,lon:-0.4044})")
        chk('forecast URL: Open-Meteo host, rounded coords, units, no extra data', u.startswith('https://api.open-meteo.com/v1/forecast?') and 'latitude=54.28' in u and 'longitude=-0.40' in u and 'wind_speed_unit=' in u and 'name' not in u.split('?')[1].replace('weather_code','').replace('temperature_unit',''), u)
        # UI: airport code -> forecast
        await pg.evaluate("__K.launch('weather')"); await pg.wait_for_selector('.win.focus .wxout'); await pg.wait_for_timeout(200)
        calls0=await pg.evaluate('window.__calls.length'); chk('nothing fetched on open', calls0==0)
        await pg.fill('.win.focus input.inp >> nth=0','LBA'); await pg.press('.win.focus input.inp >> nth=0','Enter'); await pg.wait_for_selector('.win.focus .wxcur',timeout=5000)
        t=await pg.inner_text('.win.focus .wxout')
        chk('renders current conditions (temp, condition, wind, pressure)', '6°C' in t.replace(' ','') or '6' in t and 'Light rain' in t, t[:300])
        chk('wind compass + gusts + pressure shown', 'SW' in t and '29' in t and '1005' in t, t[:400])
        chk('7 day rows and hourly strip', await pg.locator('.win.focus .wxd').count()==7 and await pg.locator('.win.focus .wxh').count()>=8)
        calls=await pg.evaluate('window.__calls'); chk('only the forecast host contacted for an airport code', len(calls)==1 and calls[0].startswith('https://api.open-meteo.com/'), calls)
        chk('first hour in strip is the current hour (17:00)', '17:00' in await pg.inner_text('.win.focus .wxhours'))
        # city search with several matches
        await pg.fill('.win.focus input.inp >> nth=0','Scarborough'); await pg.press('.win.focus input.inp >> nth=0','Enter'); await pg.wait_for_selector('.win.focus .wxcands button',timeout=4000)
        n=await pg.locator('.win.focus .wxcands button').count(); chk('ambiguous city offers a pick list', n==2, n)
        await pg.click('.win.focus .wxcands button >> nth=0'); await until(pg,"document.querySelector('.win.focus .wxout').textContent.includes('Light rain')"); 
        calls=await pg.evaluate('window.__calls'); chk('forecast requested for the chosen place', 'latitude=54.28' in calls[-1] and 'longitude=-0.40' in calls[-1], calls[-1])
        # single city result loads directly
        await pg.fill('.win.focus input.inp >> nth=0','Whitby'); await pg.press('.win.focus input.inp >> nth=0','Enter'); await until(pg,"window.__calls.some(c=>c.includes('latitude=54.49'))"); chk('single match loads straight away', True)
        # save place + persisted in settings
        await pg.click('.win.focus >> text=Save place'); await pg.wait_for_timeout(200)
        st=await pg.evaluate("__K.settings.weather"); chk('saved place + last place stored in settings', st and st['places'][0]['name'].startswith('Whitby') and st['last']['name'].startswith('Whitby'), st)
        chk('chip shown for saved place', await pg.locator('.win.focus .wxchip').count()==1)
        # units switch re-fetches
        await pg.select_option('.win.focus details select >> nth=0','imperial') if False else None
        await pg.evaluate("document.querySelector('.win.focus details').open=true"); await pg.select_option('.win.focus details select >> nth=0','imperial'); await pg.wait_for_timeout(400)
        calls=await pg.evaluate('window.__calls'); chk('units change re-requests with imperial units', 'temperature_unit=fahrenheit' in calls[-1] and 'precipitation_unit=inch' in calls[-1], calls[-1])
        # host setting: allowed vs refused
        await pg.fill('.win.focus details input >> nth=0','evil.example.com'); await pg.click('.win.focus >> text=Apply hosts'); await pg.wait_for_timeout(150)
        m=await pg.inner_text('.win.focus details'); st=await pg.evaluate("__K.settings.weather.host")
        chk('host outside the signed CSP list is refused', 'only allows' in m and st=='api.open-meteo.com', [m[-300:],st])
        # error path
        await pg.evaluate("window.__fail=true"); await pg.click('.win.focus >> text=Refresh'); await pg.wait_for_selector('.win.focus .bad',timeout=4000)
        chk('provider error is shown plainly', 'HTTP 500' in await pg.inner_text('.win.focus .wxout'))
        await pg.evaluate("window.__fail=false")
        # From Locator
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        await pg.evaluate("__K.launch('locator')"); await pg.wait_for_selector('.locgrid'); await pg.fill('.win.focus .locgrid input >> nth=2','IO94tg'); await pg.wait_for_timeout(200)
        lf=await pg.evaluate('__K.lastFix'); chk('Locator publishes its last position', lf and abs(lf['lat']-54.2)<.5, lf)
        await pg.evaluate("[...__K.windows.values()].forEach(w=>w.close(true))")
        await pg.evaluate("__K.launch('weather')"); await pg.wait_for_selector('.win.focus .wxout')
        await pg.click('.win.focus >> text=From Locator'); await until(pg,"document.querySelector('.win.focus .wxout').textContent.includes('Light rain')")
        chk('From Locator loads weather for that position', 'IO94' in await pg.input_value('.win.focus input.inp >> nth=0'))
        # log to vault needs an open vault -> use ensure() path: create one via hooks if available
        await pg.screenshot(path='/tmp/wx.png')
        chk('Open-Meteo attribution shown in the Weather app', 'Open-Meteo.com (CC BY 4.0)' in await pg.inner_text('.win.focus'))
        chk('no page errors', not errs, errs)
        await b.close()
    print(len(OK),'PASS',len(BAD),'FAIL')
asyncio.run(main())
