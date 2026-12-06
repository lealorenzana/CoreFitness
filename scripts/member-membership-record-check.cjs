const fs=require('fs'),{spawn}=require('child_process');const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');fs.mkdirSync('.tmp-shots',{recursive:true});let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5221');
const checks=String.raw`
  DB.payments=[{id:'pay-test',member_id:MEMBER,amount:1500,method:'cash',status:'completed',paid_on:dstr(-2),created_at:iso(-2,10),invoice_number:'LAB-TEST',plan_name:'Premium'}];
  DB.membership_events=[{id:'freeze-1',member_id:MEMBER,kind:'freeze',reason:'Travel',created_at:iso(-10,10)}];
  await page.addInitScript(()=>window.__CF_NO_TOURS=true);await go('/member/membership',ME);
  has('one Records shortcut',await page.getByRole('link',{name:/Records Payments/}).count()===1);
  has('shortcut boxes equal size',await page.locator('.membership-shortcuts').evaluate(e=>{const a=[...e.children].map(x=>x.getBoundingClientRect());return a.every(x=>Math.abs(x.height-a[0].height)<1&&Math.abs(x.width-a[0].width)<1)}));
  has('Training style account tabs',await page.locator('.membership-tabs [role=tablist]').evaluate(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(e).borderRadius==='0px'));
  has('bottom details removed',await page.locator('.membership-options-record').count()===0);
  await page.getByRole('button',{name:'Details',exact:true}).click();
  const record=page.locator('.membership-options-record');await record.waitFor();
  has('plan details available in sheet',await record.getByRole('heading',{name:/What Premium includes/}).count()===1);
  await page.keyboard.press('Escape');
  await go('/member/activity?filter=payments',ME);
  await page.locator('.pay-summary').waitFor();
  for(const mode of ['dark','light']){await page.evaluate(async m=>(await import('/src/lib/colorMode.ts')).previewColorMode(m),mode);for(const width of [320,393]){await page.setViewportSize({width,height:852});has('records fit '+mode+width,await page.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth));if(width===393)await page.screenshot({path:'.tmp-shots/records-clean-'+mode+'.png'});}has('flat payment summary '+mode,await page.locator('.pay-summary').evaluate(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(e).borderRadius==='0px'));}
  await page.getByRole('button',{name:/Opens the receipt/}).click();
  has('receipt opens',await page.getByRole('dialog').count()===1);
  await page.keyboard.press('Escape');
  await page.getByRole('tab',{name:/Membership/}).click();
  has('membership history available',await page.getByText('Membership frozen',{exact:true}).count()===1);
  await go('/member/payments',ME);await page.waitForURL('**/member/activity?filter=payments');has('old payments link reaches records',true);
  await go('/member/pause-or-cancel?kind=freeze',ME);has('pause form opens directly',await page.getByRole('textbox').count()>0);
  has('no runtime errors',errs.length===0,errs.join(';'));console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Membership record check failed');
`;
(async()=>{let browser;const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5221','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const context=await browser.newContext({serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await eval('('+fixture+checks+'\n})')(await context.newPage());}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1;});
