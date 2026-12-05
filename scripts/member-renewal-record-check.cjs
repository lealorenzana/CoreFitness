// Run from repository root with PLAYWRIGHT_MODULE set when Playwright is not local.
// Every Supabase request is intercepted; no live gym data is used.
const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5194');
const extra=String.raw`
  DB.gym_settings[0].celebrations=false;
  DB.membership_plans.push({...PREMIUM,id:'p4',name:'Quarterly',price:4200,duration_days:90,description:'Three months of gym access.'});
  DB.renewal_requests=[];
  await go('/member/renew-membership',ME);
  await page.getByRole('radio',{name:/Quarterly/}).waitFor();
  if(await page.getByRole('radio').count()!==2)throw Error('Plans missing');
  for(const mode of ['dark','light']){
    await page.evaluate(async mode=>(await import('/src/lib/colorMode.ts')).previewColorMode(mode),mode);
    for(const width of [320,393]){
      await page.setViewportSize({width,height:852});
      if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Overflow '+mode+width);
      if(await page.locator('.renewal-offer-hero').count()!==1||await page.locator('.renewal-offer-purchase').count()!==1)throw Error('Offer layout missing');
      await page.screenshot({path:'.tmp-shots/renewal-record-'+mode+width+'.png'});
    }
  }
  await page.getByRole('radio',{name:/Quarterly/}).locator('..').click();
  if(await page.locator('#renewal-plan-name').innerText()!=='Quarterly')throw Error('Selection did not update');
  await page.locator('.renewal-benefits').click();await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.renewal-plan-cta').click();await page.waitForTimeout(400);
  if(new URL(page.url()).searchParams.get('checkout')!=='p4')throw Error('Checkout did not preserve selected plan');
  if(!await page.getByRole('heading',{name:'Payment method',exact:true}).count())throw Error('Payment choices missing');
  await page.screenshot({path:'.tmp-shots/renewal-record-checkout.png'});
  await page.getByRole('button',{name:'Back to membership plans',exact:true}).click();
  await page.getByRole('radio',{name:/Quarterly/}).waitFor();
  if(errs.length)throw Error(errs.join(';'));
  console.log('Both phone widths and modes passed; plan selection, benefits, checkout and Back preserved.');
`;
(async()=>{const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5194','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.addInitScript(()=>window.__CF_NO_TOURS=true);await eval('('+fixture+extra+'\n})')(page);}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1});
