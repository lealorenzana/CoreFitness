// Run from repository root with PLAYWRIGHT_MODULE set when Playwright is not local.
// Every Supabase request is intercepted; no live gym data is used.
const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5196');
const extra=String.raw`
  DB.gym_settings[0].celebrations=false;
  DB.classes=[{id:'c1',name:'Morning HIIT',level:'all_levels',class_type:'group',location:'Studio',scheduled_at:iso(1,9),duration_minutes:45,trainer_id:COACH,capacity:16},
    {id:'c2',name:'Spin 45',level:'all_levels',class_type:'group',location:'Studio',scheduled_at:iso(1,18),duration_minutes:45,trainer_id:COACH,capacity:12}];
  DB.public_trainers=[COACH_ROW];DB.class_availability=[];DB.bookings=[];
  await go('/member/book-class?tab=classes',ME);
  await page.waitForTimeout(2500);
  if(!await page.locator('.notebook-week > button[aria-label*="2 classes"]').count()){await page.getByRole('button',{name:'Next week',exact:true}).click();await page.waitForTimeout(500);}
  await page.locator('.notebook-week > button[aria-label*="2 classes"]').click();
  await page.locator('.tl-card').filter({hasText:'Morning HIIT'}).waitFor({timeout:15000});
  const card=page.locator('.tl-card').filter({hasText:'Morning HIIT'});
  if((await card.boundingBox()).height>180)throw Error('List ticket is not compact');
  await page.evaluate(async()=>{(await import('/src/lib/colorMode.ts')).previewColorMode('light');(await import('/src/lib/gymTheme.ts')).applyAccent('amber',null)});
  if(await card.evaluate(e=>!getComputedStyle(e).backgroundImage.includes('radial-gradient')))throw Error('Reference gradient missing from class ticket');
  await page.screenshot({path:'.tmp-shots/class-day-calendar.png'});
  await card.click();const ticket=page.getByRole('dialog',{name:'Morning HIIT class ticket',exact:true});await ticket.waitFor();
  if(await page.getByRole('heading',{name:'Join this class',exact:true}).count())throw Error('Opening a ticket started booking');
  if(!(await ticket.innerText()).includes('Not reserved'))throw Error('Unreserved status missing');
  for(const width of [320,393]){await page.setViewportSize({width,height:852});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Overflow');await page.screenshot({path:'.tmp-shots/class-ticket-'+width+'.png'});}
  await ticket.getByRole('button',{name:'Ask to join',exact:true}).click();await page.getByRole('heading',{name:'Join this class',exact:true}).waitFor();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await ticket.getByRole('button',{name:'Back to classes',exact:true}).click();await ticket.waitFor({state:'detached'});
  await card.click();await page.goBack();await ticket.waitFor({state:'detached'});
  if(errs.length)throw Error(errs.join(';'));
  console.log('Compact tickets, detail data, two widths, explicit booking confirmation and browser Back passed.');
`;
(async()=>{const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5196','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.addInitScript(()=>window.__CF_NO_TOURS=true);await eval('('+fixture+extra+'\n})')(page);}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1});
