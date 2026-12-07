const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5212');
const checks=String.raw`
  DB.gym_programs=[
    {id:'starter',name:'Starter Strength',description:'Build your foundation with steady, progressive training.',weeks:6,level:'beginner',source:'gym',premium:false,cover_url:null,published:true,hidden:false},
    {id:'power',name:'Power & Progress',description:'A focused plan for the next stage of your training.',weeks:8,level:'intermediate',source:'trainer',premium:true,author:{first_name:'Mia'},cover_url:null,published:true,hidden:false},
    {id:'ai-plan',name:'Your Personal Plan',description:'Your assistant training plan.',weeks:4,level:'all_levels',source:'ai',premium:false,cover_url:null,published:true,hidden:false}
  ];
  await page.route('**/rest/v1/rpc/program_progress',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([1,2,3].map(n=>({program_id:'starter',program_name:'Starter Strength',day_id:'day-'+n,week:1,day:n,workout_id:'workout-'+n,workout_name:'Workout',done:n===1})))}));
  await page.addInitScript(()=>window.__CF_NO_TOURS=true);
  await go('/member/programs',ME);
  const front=()=>page.locator('.programs-deck .ccd-card.is-front');
  has('trainer card face reused',await front().locator('.ccd-face .ccd-photo').count()===1);
  has('followed program and progress preserved',(await front().innerText()).includes('Starter Strength')&&(await front().innerText()).includes('1 / 3'));
  has('extra controls removed',await page.locator('.programs-controls,.program-collection-hint').count()===0);
  has('mini card dock',await page.getByRole('toolbar',{name:'Choose a program'}).getByRole('button').count()===2);
  for(const mode of ['dark','light']) {
    await page.evaluate(async m=>{(await import('/src/lib/colorMode.ts')).previewColorMode(m);(await import('/src/lib/gymTheme.ts')).applyAccent('emerald','lime');},mode);
    for(const width of [320,393]) {
      await page.setViewportSize({width,height:852});
      await front().scrollIntoViewIfNeeded();await page.waitForTimeout(200);
      has('card contents fit '+mode+width,await front().locator('.ccd-face').evaluate(e=>e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth+1));
      has('page fits '+mode+width,await page.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth));
      if(width===393)await page.screenshot({path:'.tmp-shots/program-deck-'+mode+'.png'});
    }
  }
  // No scrolling on any phone (owner, 2026-12-07): short, common and tall screens, Gym and Assistant.
  for(const [w,h] of [[360,640],[375,667],[393,852],[412,915],[430,932]]) {
    await page.setViewportSize({width:w,height:h});await page.waitForTimeout(250);
    {const m=await page.locator('main').evaluate(e=>[e.scrollHeight,e.clientHeight,getComputedStyle(document.querySelector('.programs-coach-deck')).height]);has('no page scroll '+w+'x'+h,m[0]<=m[1]+1,m.join(' '));}
    has('card fits '+w+'x'+h,await front().locator('.ccd-face').evaluate(e=>e.scrollHeight<=e.clientHeight+1));
    if(h===640||h===667||h===932)await page.screenshot({path:'.tmp-shots/program-deck-'+w+'x'+h+'.png'});
  }
  await page.setViewportSize({width:393,height:852});
  await front().locator('.ccd-cta').focus();await page.keyboard.press('ArrowDown');
  has('same trainer flip animation',await front().evaluate(e=>getComputedStyle(e).animationName==='ccd-in-fwd'));
  await page.waitForTimeout(1050);
  has('Premium and coach source preserved',(await front().innerText()).includes('Premium')&&(await front().innerText()).includes('Mia'));
  await page.getByRole('button',{name:'Show Starter Strength',exact:true}).click();await page.waitForTimeout(1050);
  has('thumbnail selects program',(await front().innerText()).includes('Starter Strength'));
  const card=await front().boundingBox();await page.mouse.move(card.x+card.width/2,card.y+card.height/2);await page.mouse.down();await page.mouse.move(card.x+card.width/2,card.y+card.height/2-110,{steps:8});await page.mouse.up();await page.waitForTimeout(1050);
  has('vertical swipe changes card',(await front().innerText()).includes('Power & Progress'));
  has('vertical swipe keeps collection',await page.getByRole('button',{name:/Gym/}).getAttribute('aria-pressed')==='true');
  await page.emulateMedia({reducedMotion:'reduce'});await front().locator('.ccd-cta').focus();await page.keyboard.press('ArrowUp');
  has('reduced motion disables flip',await front().evaluate(e=>getComputedStyle(e).animationName==='none'));
  await front().getByRole('button',{name:'View program: Starter Strength',exact:true}).click();await page.waitForURL('**/member/program/starter');has('program action opens details',true);
  await go('/member/programs?source=assistant',ME);has('Assistant collection deep link retained',(await front().innerText()).includes('Your Personal Plan'));
  await page.getByRole('button',{name:/Gym/}).click();has('Gym collection switch retained',(await front().innerText()).includes('Starter Strength'));
  DB.gym_programs=[];await go('/member/programs',ME);has('empty collection state retained',await page.getByRole('heading',{name:'No gym programs yet'}).count()===1);
  has('no runtime errors',errs.length===0,errs.join('; '));console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Program card checks failed');
`;
(async()=>{let browser;const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5212','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const context=await browser.newContext({serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await eval('('+fixture+checks+'\n})')(await context.newPage());}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1;});
