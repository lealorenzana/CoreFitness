// No gym data: Vite serves only appFeel and its CSS into an isolated Android-style fixture.
const {spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
  const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5218','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
  const out=[];const check=(label,ok)=>{out.push(label+': '+(ok?'yes':'MISSING'));};
  try {
    await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({channel:'chrome',headless:true});
    for(const installed of [true,false]) {
      const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36'});
      await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
      if(installed)await context.addInitScript(()=>{const original=window.matchMedia.bind(window);window.matchMedia=query=>{const media=original(query);if(query==='(display-mode: standalone)')Object.defineProperty(media,'matches',{value:true});return media;};});
      const page=await context.newPage();
      await page.route('**/installed-feel-fixture.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><div id="text">App heading</div><input id="input" value="Editable text"><textarea>Notes</textarea><div contenteditable="true"><span id="editable">Editable note</span></div><div class="selectable"><span id="code">123456</span></div><div id="portal">Dialog outside phone screen</div><div style="height:2200px">Scrollable</div><script type="module">import {feelLikeAnApp} from "/src/lib/appFeel.ts";feelLikeAnApp();window.ready=true;</script>'}));
      await page.goto('http://127.0.0.1:5218/installed-feel-fixture.html');await page.waitForFunction(()=>window.ready);
      check('installed detection '+installed,await page.evaluate(()=>document.documentElement.classList.contains('cf-installed-android'))===installed);
      check('viewport restriction '+installed,await page.locator('meta[name="viewport"]').getAttribute('content').then(s=>s.includes('user-scalable=no')===installed));
      const styles=await page.evaluate(()=>Object.fromEntries(['text','input','editable','code','portal'].map(id=>[id,getComputedStyle(document.getElementById(id)).userSelect])));
      if(installed){check('interface and portalled text not selectable',styles.text==='none'&&styles.portal==='none');check('fields and copyable code still selectable',styles.input==='text'&&styles.editable==='text'&&styles.code==='text');}
      const prevented=await page.evaluate(()=>{const send=n=>{const touches=Array.from({length:n},(_,i)=>new Touch({identifier:i,target:document.body,clientX:100+i*40,clientY:100}));const event=new TouchEvent('touchmove',{bubbles:true,cancelable:true,touches});document.body.dispatchEvent(event);return event.defaultPrevented;};return [send(1),send(2)];});
      check('single finger scroll permitted '+installed,!prevented[0]);check('pinch default blocked only installed '+installed,prevented[1]===installed);
      if(installed){const cdp=await context.newCDPSession(page);await cdp.send('Input.synthesizePinchGesture',{x:190,y:300,scaleFactor:2,gestureSourceType:'touch'});check('Android pinch keeps viewport at scale 1',await page.evaluate(()=>Math.abs(visualViewport.scale-1)<.01));await page.locator('#input').fill('Still editable');check('input editing retained',await page.locator('#input').inputValue()==='Still editable');}
      await context.close();
    }
    console.log(out.join('\n'));if(out.some(x=>x.includes('MISSING')))throw Error('Installed feel check failed');
  } finally {await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1});
