const fs=require('fs'),{spawn}=require('child_process');const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');fs.mkdirSync('.tmp-shots',{recursive:true});let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5224');
const checks=String.raw`
  await page.addInitScript(()=>window.__CF_NO_TOURS=true);await go('/member/attendance-history',ME);
  await page.getByRole('heading',{name:'Your calendar',exact:true}).waitFor();
  const first=await page.locator('.attendance-calendar-header h2').innerText();
  await page.getByRole('button',{name:'Previous month',exact:true}).click();has('month navigation preserved',await page.locator('.attendance-calendar-header h2').innerText()!==first);
  await page.locator('.attendance-calendar-meta').getByRole('button',{name:'Today',exact:true}).click();
  await page.getByRole('tab',{name:'Stats',exact:true}).click();await page.locator('.attendance-key-stats').waitFor();
  has('statistics distinguish reporting periods',await page.getByText('Last 30 days; one count per day',{exact:true}).count()===1&&await page.getByText('All recorded visits',{exact:true}).count()===1);
  for(const mode of ['dark','light']){await page.evaluate(async m=>(await import('/src/lib/colorMode.ts')).previewColorMode(m),mode);for(const width of [320,393]){await page.setViewportSize({width,height:852});has('fits '+mode+width,await page.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth));if(width===393)await page.screenshot({path:'.tmp-shots/attendance-record-'+mode+'.png'});}has('flat statistics '+mode,await page.locator('.attendance-overview').evaluate(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(e).boxShadow==='none'));}
  await page.emulateMedia({reducedMotion:'reduce'});has('no scan animation',await page.locator('#attendance-panel-1').evaluate(e=>getComputedStyle(e,'::after').animationName==='none'));
  await page.getByRole('tab',{name:'Visits',exact:true}).click();has('visit history retained',await page.getByRole('heading',{name:'Recent visits',exact:true}).count()===1);
  await page.getByRole('tab',{name:'Gym traffic',exact:true}).click();has('traffic panel retained',await page.locator('#attendance-panel-2').isVisible());
  has('no runtime errors',errs.length===0,errs.join(';'));console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Attendance record check failed');
`;
(async()=>{let browser;const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5224','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const context=await browser.newContext({serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await eval('('+fixture+checks+'\n})')(await context.newPage());}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1;});

