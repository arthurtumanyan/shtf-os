# Images editor, paint tools: eraser, line, rectangle, ellipse, fill, picker, palette, New blank picture.
#   run from the repo root after: node build.mjs --test
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
F='file://'+str(pathlib.Path(__file__).resolve().parent.parent/'dist/shtf-os.test.html')
OK=[];BAD=[]
def chk(n,c,x=''):
    (OK if c else BAD).append(n); print(('PASS ' if c else 'FAIL ')+n+(' '+str(x)[:500] if x and not c else ''))
INIT="window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;"
W='.win:has(.imgstage)'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':1360,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script(INIT); await pg.goto(F); await pg.wait_for_selector('#boot .btn'); await pg.click('#boot .btn'); await pg.wait_for_selector('.dock')
        ev=pg.evaluate
        await ev('()=>__K.vault.create("correct horse battery staple")'); await ev('()=>{__K.launch("images");return 1}'); await pg.wait_for_selector(W+' button:visible:has-text("New")')
        await pg.click(W+' button:visible:has-text("New")'); await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','200x100'); await pg.click('.dlg button:has-text("OK")')
        await pg.wait_for_selector(W+' canvas')
        dims=await ev('()=>{const c=document.querySelector(".win:has(.imgstage) canvas");return [c.width,c.height]}'); chk('New makes a blank canvas of the size asked',dims==[200,100],dims)
        px=lambda x,y: ev('(a)=>{const c=document.querySelector(".win:has(.imgstage) canvas");return Array.from(c.getContext("2d").getImageData(a[0],a[1],1,1).data)}',[x,y])
        chk('blank canvas is white',(await px(5,5))[:3]==[255,255,255],await px(5,5))
        async def at(x,y):
            bb=await pg.locator(W+' canvas').bounding_box(); return bb['x']+x*bb['width']/200, bb['y']+y*bb['height']/100
        async def drag(a,c):
            x0,y0=await at(*a); x1,y1=await at(*c); await pg.mouse.move(x0,y0); await pg.mouse.down(); await pg.mouse.move(x1,y1,steps=5); await pg.mouse.up()
        tool=lambda n: pg.click(W+' button:visible:text-is("%s")'%n)
        sw=lambda c: pg.click(W+' button[aria-label="Colour %s"]'%c)
        await sw('#ed1c24'); await tool('Rectangle'); await pg.select_option(W+' select[title^="Shapes"]','f'); await drag((20,20),(80,60))
        r=await px(50,40); chk('filled rectangle',r[:3]==[237,28,36],r)
        await pg.select_option(W+' select[title^="Shapes"]','o'); await sw('#00a2e8'); await tool('Ellipse'); await drag((100,10),(180,90))
        r=await px(140,10); r2=await px(140,50); chk('ellipse outline only',r[:3]==[0,162,232] and r2[:3]==[255,255,255],(r,r2))
        await sw('#22b14c'); await tool('Line'); await drag((5,95),(195,95)); r=await px(100,95); chk('line',r[1]>150 and r[0]<100,r)
        await sw('#fff200'); await tool('Fill'); x,y=await at(140,50); await pg.mouse.click(x,y)
        r=await px(140,50); r2=await px(140,10); r3=await px(95,50); chk('fill fills inside the ellipse and stops at the outline',r[:3]==[255,242,0] and r2[:3]==[0,162,232] and r3[:3]==[255,255,255],(r,r2,r3))
        await tool('Picker'); x,y=await at(50,40); await pg.mouse.click(x,y); col=await ev('()=>document.querySelector(".win:has(.imgstage) input[type=color]").value'); chk('picker takes the colour',col=='#ed1c24',col)
        await tool('Eraser'); await drag((30,30),(70,30)); r=await px(50,30); chk('eraser paints white',r[:3]==[255,255,255],r)
        await pg.click(W+' button:visible:has-text("Undo")'); r=await px(50,30); chk('undo restores',r[:3]==[237,28,36],r)
        await tool('Select'); await drag((20,20),(80,60)); await pg.wait_for_timeout(100)
        await pg.click(W+' button:visible:text-is("Crop")'); dims=await ev('()=>{const c=document.querySelector(".win:has(.imgstage) canvas");return [c.width,c.height]}')
        chk('crop to the selected box',abs(dims[0]-60)<=2 and abs(dims[1]-40)<=2,dims)
        await pg.click(W+' button:visible:has-text("Undo")'); dims=await ev('()=>{const c=document.querySelector(".win:has(.imgstage) canvas");return [c.width,c.height]}'); chk('undo restores the size after crop',dims==[200,100],dims)
        await pg.click(W+' button:visible:has-text("Save as")'); await pg.wait_for_selector('.dlg input'); await pg.fill('.dlg input','Pics/drawn.png'); await pg.click('.dlg button:has-text("OK")'); await pg.wait_for_timeout(800)
        r=await ev('''async()=>{const v=__K.mount.active();if(!v.has('Pics/drawn.png'))return null;const f=await v.get('Pics/drawn.png');const bm=await createImageBitmap(new Blob([f.bytes],{type:'image/png'}));return [bm.width,bm.height,f.bytes[0]]}''')
        chk('blank picture saved as a png',r==[200,100,137],r)
        await pg.click(W+' button:visible:has-text("Done")'); await pg.wait_for_timeout(600)
        chk('no page errors',not errs,errs)
        await b.close()
    print(f'\n{len(OK)} passed, {len(BAD)} failed'); sys.exit(1 if BAD else 0)
asyncio.run(main())
