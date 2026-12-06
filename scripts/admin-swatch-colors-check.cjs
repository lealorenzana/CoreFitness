const fs=require('fs'),{spawn}=require('child_process');const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
let fixture=fs.readFileSync('scripts/admin-gym-app-check.js','utf8');fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  const out = [];')[0];
const checks=String.raw`
 await page.goto('http://127.0.0.1:5228/gym-app');await page.getByRole('tab',{name:'Your own colours',exact:true}).click();
 const violet=page.locator('.a-swc[aria-label="Violet"]');await violet.first().waitFor();
 for(const mode of ['dark','light']){await page.evaluate(m=>{document.documentElement.dataset.mode=m;document.documentElement.style.setProperty('--color-primary','#d97706');},mode);for(const swatch of await violet.all()){if(await swatch.evaluate(e=>getComputedStyle(e).backgroundColor)!=='rgb(124, 58, 237)')throw Error('Violet inherited theme in '+mode);}}
 await page.locator('.a-swc[aria-label="Blue"]').first().click();
 if(await violet.first().evaluate(e=>getComputedStyle(e).backgroundColor)!=='rgb(124, 58, 237)')throw Error('Swatch changed after selection');
 console.log('Preset swatches retain their actual colors in dark/light and after selection');
`;
(async()=>{let browser;const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5228','--strictPort'],{cwd:'g-fitness-admin',stdio:'ignore',windowsHide:true});try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const context=await browser.newContext({serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await eval('('+fixture+checks+'\n})')(await context.newPage());}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1;});
