// Settings-style streak view. Every gym request is intercepted by mocked Lab data.
const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5203');
const extra=String.raw`
  DB.gym_settings[0].celebrations=false;DB.member_profiles[0].checkin_celebrated_on=dstr(0);DB.member_profiles[0].arrival_on=dstr(0);DB.member_profiles[0].celebrated_level='beginner';
  let streak={target:3,current:0,best:12,days_this_week:0,needed:3,days_left:4,week:[false,false,false,false,false,false,false],today_index:(new Date().getDay()+6)%7,frozen:false,at_risk:false,out_of_reach:false,next_milestone:4,nudges:true,plan_days:4,closed_days:[0],restore:null,desk_restore:null,restores:[],lapse:null,history:Array.from({length:12},(_,i)=>({week:dstr(-84+i*7),days:i===10?0:3,state:i===11?'current':i===10?'frozen':'hit'}))};
  const requests=[];let failSave=false;
  const date=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const monthOf=key=>{const first=new Date(key+'T00:00:00'),start=new Date(first);start.setDate(1-((first.getDay()+6)%7));const weeks=[];const end=new Date(first.getFullYear(),first.getMonth()+1,0);for(let d=new Date(start);d<=end;d.setDate(d.getDate()+7))weeks.push({week:date(d),days:3,state:'hit'});return {month:key.slice(0,7),days:[{d:key,checkin:true,logged:false},{d:key.slice(0,8)+'02',checkin:false,logged:true}],weeks};};
  await page.route('**/rest/v1/rpc/**',async r=>{
    const fn=r.request().url().split('/rpc/')[1].split('?')[0],body=JSON.parse(r.request().postData()||'{}');
    const json=(data,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(['my_streak','my_streak_month','set_streak_target','restore_my_streak'].includes(fn))requests.push([fn,body]);
    if(fn==='my_streak')return json(streak);
    if(fn==='settle_my_streak')return json([]);
    if(fn==='my_streak_month')return json(monthOf(body.p_month));
    if(fn==='set_streak_target'){if(failSave)return json({message:'Could not save that.'},400);streak={...streak,target:body.p_target,nudges:body.p_nudges};return json(null);}
    if(fn==='restore_my_streak'){streak={...streak,current:streak.restore.restored_to,restore:null};return json(streak);}
    return r.fallback();
  });
  const open=async()=>{await page.getByRole('button',{name:/Your gym streak: .* Open your streak/}).click();await page.getByRole('dialog',{name:'Your gym streak',exact:true}).waitFor();};
  const close=async()=>page.getByRole('dialog',{name:'Your gym streak',exact:true}).getByRole('button',{name:'Back',exact:true}).click();
  await go('/member/home',ME);await open();
  const pane=page.locator('.streak-settings-sheet');
  has('full-height Settings-style view',await pane.evaluate(e=>e.getBoundingClientRect().height>=innerHeight*.96));has('Activity Target History sections',await page.getByRole('tablist',{name:'Streak sections'}).getByRole('tab').count()===3);
  has('focused weekly hero',await page.locator('.streak-summary-widget').evaluate(e=>e.getBoundingClientRect().height>250));has('weeks clearly explained',await page.getByText(/Meet your 3 day target to add one week/).count()===1);
  has('real current and best streak',await page.locator('.streak-summary-number').textContent()==='0'&&(await page.locator('.streak-best-widget').textContent()).includes('12 weeks'));
  has('weekly target progress retained',await page.locator('.streak-story-days > div').count()===7);
  for(const mode of ['dark','light']){await page.evaluate(async m=>(await import('/src/lib/colorMode.ts')).previewColorMode(m),mode);await page.evaluate(async()=>(await import('/src/lib/gymTheme.ts')).applyAccent('emerald','lime'));for(const width of [320,393]){await page.setViewportSize({width,height:852});await page.waitForTimeout(500);has('streak fits '+mode+width,await pane.evaluate(e=>e.scrollWidth<=e.clientWidth));has('Activity shows calendar without irrelevant footer '+mode+width,await pane.getByRole('button',{name:'Save target',exact:true}).count()===0&&await pane.locator('[data-streak-calendar]').count()===1);if(width===393)await page.screenshot({path:'.tmp-shots/streak-settings-'+mode+'.png'});}}
  for(const mode of ['dark','light']) {
    await page.evaluate(async m=>(await import('/src/lib/colorMode.ts')).previewColorMode(m),mode);
    for(const section of ['History','Target','Activity']) {
      await page.getByRole('tab',{name:section,exact:true}).click();
      await page.waitForTimeout(300);
      has(section+' fits '+mode,await pane.evaluate(e=>e.scrollWidth<=e.clientWidth));
      await page.screenshot({path:'.tmp-shots/streak-'+section.toLowerCase()+'-'+mode+'.png'});
    }
    await pane.locator('[data-streak-calendar]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({path:'.tmp-shots/streak-calendar-'+mode+'.png'});
    has('flame training markers '+mode,await pane.locator('.streak-cal__day.is-checkin svg,.streak-cal__day.is-logged svg').count()===2);
    await pane.getByRole('tab',{name:'Activity',exact:true}).click();
    await page.locator('.streak-summary-widget').scrollIntoViewIfNeeded();
  }
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.querySelector('.streak-story-art img')?.currentSrc.includes('companion.png'));has('mascot respects reduced motion',await page.locator('.streak-story-art img').evaluate(e=>e.currentSrc.includes('companion.png')));
  await page.getByRole('button',{name:'Play the streak mascot animation',exact:true}).click();has('mascot interaction retained',true);
  await page.getByRole('button',{name:/Best streak/}).click();has('best widget opens History section',await page.getByRole('tab',{name:'History',exact:true}).getAttribute('aria-selected')==='true'&&await page.locator('[aria-label="Your last twelve weeks"]').count()===1);
  await page.locator('.streak-week--frozen').click();has('dated history labels fit',await page.locator('.streak-week').evaluateAll(es=>es.every(e=>e.scrollWidth<=e.clientWidth)));await page.screenshot({path:'.tmp-shots/streak-history.png'});has('week details preserved',await pane.getByText(/Frozen, it did not break the streak/).count()===1);
  await page.getByRole('tab',{name:'Activity',exact:true}).click();await page.locator('[data-streak-calendar]').waitFor();
  const before=requests.filter(r=>r[0]==='my_streak_month').at(-1)[1].p_month;
  await pane.getByRole('button',{name:'Previous month',exact:true}).click();await page.waitForTimeout(250);has('calendar month navigation retained',requests.filter(r=>r[0]==='my_streak_month').at(-1)[1].p_month<before);
  has('month training count shown',await pane.locator('.streak-cal-summary').textContent()==='2 training days this monthThis month');await pane.getByRole('button',{name:'This month',exact:true}).click();await page.waitForTimeout(200);has('return to current month works',requests.filter(r=>r[0]==='my_streak_month').at(-1)[1].p_month===before);
  has('check-in and workout markers retained',await page.locator('.streak-cal__day.is-checkin').count()===1&&await page.locator('.streak-cal__day.is-logged').count()===1);
  await page.getByRole('tab',{name:'Target',exact:true}).click();has('Target section separates settings from activity',await pane.locator('[data-streak-calendar]').count()===0&&await pane.getByRole('button',{name:'Save target',exact:true}).count()===1);await page.getByRole('button',{name:/Your training plan has 4 days/}).click();has('plan target is optional',await page.getByRole('button',{name:'4 days',exact:true}).getAttribute('aria-pressed')==='true');
  await page.getByLabel(/Remind me before it breaks/).uncheck();await page.screenshot({path:'.tmp-shots/streak-target.png'});
  failSave=true;await pane.getByRole('button',{name:'Save target',exact:true}).click();await page.waitForTimeout(250);has('failed save keeps dialog',await pane.count()===1);
  failSave=false;await pane.getByRole('button',{name:'Save target',exact:true}).click();await pane.waitFor({state:'detached'});
  const saved=requests.filter(r=>r[0]==='set_streak_target').at(-1)[1];has('target and reminder saved through existing API',saved.p_target===4&&saved.p_nudges===false);
  await open();await page.getByRole('tab',{name:'Target',exact:true}).click();has('saved target used on reopen',await page.getByRole('button',{name:'4 days',exact:true}).getAttribute('aria-pressed')==='true');await close();
  streak={...streak,current:4,days_this_week:2,needed:1,target:3,week:[true,false,true,false,false,false,false],frozen:true};await go('/member/home',ME);await open();has('frozen protection shown',await pane.getByText(/Paused while your membership is frozen/).count()===1);await page.screenshot({path:'.tmp-shots/streak-frozen.png'});await close();
  streak={...streak,current:0,frozen:false,restore:{week:dstr(-7),lost:6,restored_to:5,until:dstr(0),allowance:2,used:1,left:1}};await go('/member/home',ME);await open();await pane.getByRole('button',{name:'Restore 5 weeks',exact:true}).click();await page.waitForTimeout(250);has('restore action preserved',requests.some(r=>r[0]==='restore_my_streak')&&await page.locator('.streak-summary-number').textContent()==='5');
  await page.keyboard.press('Escape');has('close by Escape retained',await pane.count()===0);
  streak={...streak,current:5,restore:null,lapse:{ended_on:dstr(-1),renew_by:dstr(5),in_grace:true,grace_weeks:1},restores:[{week:dstr(-14),kind:'member',reason:null}]};
  await go('/member/home',ME);await open();has('membership lapse guidance preserved',await pane.getByText(/Paused. Renew by/).count()===1);
  await page.getByRole('tab',{name:'History',exact:true}).click();has('restore history preserved',await pane.getByText(/Week of .* by you/).count()===1);await close();
  has('no runtime errors',errs.length===0,errs.join(';'));
  console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Streak Settings checks failed');
`;
(async()=>{const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5203','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.addInitScript(()=>window.__CF_NO_TOURS=true);await eval('('+fixture+extra+'\n})')(page);}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1});
