# BASIC serial hex mode (OPEN "serial:19200:hex") and the CI-V example, with a fake port.
#   run from the repo root after: node build.mjs --test
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright
ROOT=pathlib.Path(__file__).resolve().parent.parent
F='file://'+str(ROOT/'dist/shtf-os.test.html')
CIV=(ROOT/'examples/civ_freq.bas').read_text()
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
JS='''async(a)=>{const B=__K.basic,o={};
  const run=async(src,port)=>{let t='';const io={print:s=>{t+=s},col:()=>0,clear(){t=''},input:async()=>'',inkey:()=>'',serial:{async open(b,h){port.opened.push([b,h]);return port}}};let err=null;try{await B.Interp(io).run(src)}catch(e){err=e.message}return {out:t.replace(/\\s+/g,' ').trim(),err}};
  const mkport=reply=>{const p={opened:[],sent:[],async writeBytes(b){p.sent.push(Array.from(b))},async write(s){p.sent.push('TEXT:'+s)},pending:()=>1,take:()=>reply,async readLine(){return reply},close(){}};return p};
  let p=mkport('FE FE 94 E0 03 FD FE FE E0 94 03 00 00 07 14 00 FD'); o.civ=await run(a.civ,p); o.civSent=p.sent; o.civOpen=p.opened;
  p=mkport(''); o.plain=await run('10 OPEN "serial:9600" AS #1\\n20 PRINT #1,"AT"',p); o.plainSent=p.sent; o.plainOpen=p.opened;
  p=mkport(''); o.bytes=await run('10 OPEN "serial:9600:hex" AS #1\\n20 PRINT #1,"0a ff,&H10";\\n30 PRINT #1,"0x7F"',p); o.bytesSent=p.sent;
  p=mkport(''); o.odd=await run('10 OPEN "serial:9600:hex" AS #1\\n20 PRINT #1,"ABC"',p);
  p=mkport(''); o.bad=await run('10 OPEN "serial:9600:hex" AS #1\\n20 PRINT #1,"hello!"',p);
  p=mkport('FE E0'); o.recv=await run('10 OPEN "serial:9600:hex" AS #1\\n20 PRINT RECV$(1)',p);
  p=mkport(''); o.noReply=await run('10 A$="94":OPEN "serial:19200:hex" AS #1\\n20 INPUT #1,R$\\n30 PRINT "[";R$;"]"',p);
  return o}'''
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1360,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;"); await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        r=await pg.evaluate(JS,{'civ':CIV})
        chk('CI-V example opens :hex at 19200',r['civOpen']==[[19200,True]],r['civOpen'])
        chk('CI-V example sends the frequency request',r['civSent']==[[0xFE,0xFE,0x94,0xE0,0x03,0xFD]],r['civSent'])
        chk('CI-V example decodes 14.070 MHz',r['civ']['err'] is None and '14070000' in r['civ']['out'].replace(',',''),r['civ'])
        chk('plain serial is not hex',r['plainOpen']==[[9600,False]] and r['plainSent']==['TEXT:AT\r\n'],(r['plainOpen'],r['plainSent']))
        chk('hex PRINT sends bytes, separators and prefixes allowed, no line ending',r['bytesSent']==[[0x0a,0xff,0x10],[0x7f]],r['bytesSent'])
        chk('odd length and non-hex are refused',r['odd']['err']=='BAD HEX' and r['bad']['err']=='BAD HEX',(r['odd'],r['bad']))
        chk('RECV$ returns the hex text',r['recv']['out']=='FE E0',r['recv'])
        chk('no page errors',not errs,errs)
        await b.close()
    print(f'\n{len(OK)} passed, {len(BAD)} failed'); sys.exit(1 if BAD else 0)
asyncio.run(main())
