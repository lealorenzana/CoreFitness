// Run from repository root with PLAYWRIGHT_MODULE set when Playwright is not local.
// Every Supabase request is intercepted; no live gym data is used.
const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5192');
const extra=String.raw`
  DB.gym_settings[0].phone='+63 917 123 4567'; DB.gym_settings[0].email='desk@lab.example';
  DB.gym_settings[0].celebrations=false;
  DB.member_profiles[0].checkin_celebrated_on=dstr(0);DB.member_profiles[0].arrival_on=dstr(0);DB.member_profiles[0].celebrated_level='beginner';
  let booked=false,failSlots=false,slotsOff=false,coachSetup=false;
  const writes=[];
  await page.route('**/rest/v1/rpc/**',async r=>{
    const fn=new URL(r.request().url()).pathname.split('/').pop();const args=JSON.parse(r.request().postData()||'{}');
    if(fn==='my_gym_app')return r.fulfill({json:[{gym_id:'gym-1',gym_name:'Core Fitness Lab',slug:'lab',accent:'emerald',modules:{slots:true,assistant:true,events:true},vocabulary:{}}]});
    if(fn==='my_features')return r.fulfill({json:['workout_tracker','ai_model'].map(key=>({key,enabled:true,label:key,description:key}))});
    if(fn==='ai_coach_status')return r.fulfill({json:{gym_id:'gym-1',allowed:coachSetup,reason:coachSetup?null:'no_plan',used_today:0,daily_limit:30,consent:false,onboarded:!coachSetup}});
    if(fn==='my_ai_proposals')return r.fulfill({json:[{id:'proposal1',kind:'routine.create',summary:'A simple strength routine',payload:{name:'Lab routine',exercises:[]},status:'pending',created_at:iso(0,8),decided_at:null}]});
    if(fn==='gym_slot_settings')return r.fulfill({json:{on:!slotsOff,door:'reserve',ahead_days:7,per_day:2,cancel_minutes:60}});
    if(fn==='gym_slots'){
      if(failSlots)return r.fulfill({status:400,json:{message:'Mock failure'}});
      return r.fulfill({json:[
        {slot_date:args.p_from,starts:'08:00:00',ends:'09:00:00',capacity:10,booked:2,walk_ins:1,my_booking:booked?'book-1':null},
        {slot_date:args.p_from,starts:'12:00:00',ends:'13:00:00',capacity:10,booked:10,walk_ins:0,my_booking:null},
        {slot_date:args.p_from,starts:'18:00:00',ends:'19:00:00',capacity:10,booked:4,walk_ins:0,my_booking:'mine-2'}]});
    }
    if(fn==='book_slot'||fn==='cancel_slot'){writes.push([fn,args]);booked=fn==='book_slot';return r.fulfill({json:true});}
    return r.fallback();
  });
  await page.route('**/functions/v1/ai-coach',r=>r.fulfill({status:400,json:{reason:'bad_question'}}));
  await go('/member/settings?section=gym',ME);
  has('gym plain document',await page.locator('.profile-record-page .pr-document').count()===1);
  has('gym three sections',await page.locator('.pr-section').count()===3);
  has('dialable contact',await page.locator('a[href="tel:+639171234567"]').count()===1);
  has('email contact',await page.locator('a[href="mailto:desk@lab.example"]').count()===1);
  has('directions link',await page.getByRole('link',{name:'Mamburao',exact:true}).getAttribute('href').then(s=>s.includes('maps/search')));
  for(const mode of ['dark','light']){
    await page.evaluate(async mode=>(await import('/src/lib/colorMode.ts')).previewColorMode(mode),mode);
    for(const width of [320,393]){await page.setViewportSize({width,height:852});has('gym fits '+mode+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'.tmp-shots/gym-information-'+mode+width+'.png'});}
  }
  await page.route('**/rest/v1/gym_settings?**',r=>r.fulfill({status:400,json:{message:'Mock failure'}}));
  await go('/member/settings?section=gym',ME);
  await page.getByRole('alert').filter({hasText:'Gym details could not be loaded'}).waitFor();
  has('gym read failure shown',true);
  await page.unroute('**/rest/v1/gym_settings?**');await page.getByRole('button',{name:'Try again',exact:true}).click();
  await page.locator('#pr-gym-contact').waitFor();has('gym retry recovers',true);
  await go('/member/slots',ME);
  await page.getByRole('button',{name:/Tomorrow/}).click();
  await page.locator('[data-slots]').waitFor();
  has('visits plain document',await page.locator('.profile-record-page .pr-document').count()===1);
  has('three visit times',await page.locator('[data-slot]').count()===3);
  has('date scrollbar hidden',await page.locator('.visit-days').evaluate(e=>getComputedStyle(e).scrollbarWidth==='none'));
  has('full slot not bookable',await page.locator('[data-slot][data-full="true"] button').count()===0);
  has('own reservation cancel',await page.locator('[data-slot][data-mine="true"]').getByRole('button',{name:'Cancel',exact:true}).count()===1);
  const first=page.locator('[data-slot]').first();
  await first.getByRole('button',{name:'Book',exact:true}).click();await first.getByRole('button',{name:'Cancel',exact:true}).waitFor();
  has('booking preserved',writes.some(([fn,args])=>fn==='book_slot'&&args.p_starts==='08:00:00'&&args.p_date===dstr(1)));
  await first.getByRole('button',{name:'Cancel',exact:true}).click();await first.getByRole('button',{name:'Book',exact:true}).waitFor();
  has('cancellation preserved',writes.some(([fn,args])=>fn==='cancel_slot'&&args.p_id==='book-1'));
  for(const mode of ['dark','light']){
    await page.evaluate(async mode=>(await import('/src/lib/colorMode.ts')).previewColorMode(mode),mode);
    for(const width of [320,393]){await page.setViewportSize({width,height:852});has('visits fit '+mode+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'.tmp-shots/gym-visits-'+mode+width+'.png'});}
  }
  failSlots=true;await page.getByRole('group',{name:'Day',exact:true}).getByRole('button',{name:/Today/}).click();await page.getByText('The visit times could not be loaded.').waitFor();has('visits failure shown',true);
  failSlots=false;await page.getByRole('button',{name:'Try again',exact:true}).click();await page.locator('[data-slots]').waitFor();has('visits retry recovers',true);
  slotsOff=true;await go('/member/slots',ME);has('slots off preserved',await page.locator('[data-slots-off]').count()===1);
  DB.notifications=[{id:'n1',user_id:MEMBER,type:'payment',title:'Payment received',message:'Your membership payment has been received.',read:false,created_at:iso(0,9),archived_at:null,cleared_at:null},
    {id:'n2',user_id:MEMBER,type:'booking',title:'Session approved',message:'Your session was approved.',read:true,created_at:iso(-1,9),archived_at:null,cleared_at:null}];
  await go('/member/notifications',ME);
  has('notifications plain page',await page.locator('.inbox-record-page').count()===1);
  has('notification rows retained',await page.locator('[data-notif]').count()===2);
  for(const mode of ['dark','light']){
    await page.evaluate(async mode=>(await import('/src/lib/colorMode.ts')).previewColorMode(mode),mode);
    for(const width of [320,393]){await page.setViewportSize({width,height:852});has('inbox fits '+mode+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      has('flat unread '+mode+width,await page.locator('[data-notif="unread"]').first().evaluate(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'));await page.screenshot({path:'.tmp-shots/inbox-record-'+mode+width+'.png'});}
  }
  await page.locator('[data-notif]').filter({hasText:'Payment received'}).click();await page.getByRole('dialog',{name:'Payment received',exact:true}).waitFor();has('notification details preserved',true);
  has('detail fits short message',await page.locator('.notification-floating-page').evaluate(e=>e.getBoundingClientRect().height<innerHeight*.7));
  await page.waitForTimeout(350);
  await page.screenshot({path:'.tmp-shots/notification-floating-compact.png'});
  await page.getByRole('button',{name:'Close',exact:true}).click();
  const swipe=page.locator('.notification-swipe').first();
  const gesture=async direction=>{const b=await swipe.locator('[data-notif]').boundingBox();const x=direction<0?b.x+b.width-55:b.x+30,y=b.y+30;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+direction*120,y,{steps:12});await page.mouse.up();await page.waitForTimeout(200);};
  await gesture(-1);has('swipe left reveals actions',await swipe.getAttribute('data-open')==='true');
  await swipe.getByRole('button',{name:'Delete',exact:true}).click();await page.getByRole('button',{name:'Keep them',exact:true}).click();
  has('swipe delete confirmation',await page.locator('[data-notif]').count()===2);
  await gesture(1);has('swipe right reveals actions',await swipe.getAttribute('data-side')==='1'&&await swipe.getAttribute('data-open')==='true');
  await swipe.getByRole('button',{name:'Unread',exact:true}).click();has('swipe mark unread',await swipe.locator('[data-notif="unread"]').count()===1);
  await page.getByRole('button',{name:'Select',exact:true}).click();
  await page.locator('[data-notif]').first().click();has('notification selection preserved',await page.locator('[data-notif][aria-pressed="true"]').count()===1);
  await go('/member/home',ME);await page.getByRole('button',{name:/^Notifications/}).first().click();
  await page.locator('[data-notif-tray]').waitFor();
  has('bell matches Inbox',await page.locator('[data-notif-tray].inbox-record-page').count()===1);
  await page.locator('[data-notif-tray] [data-notif]').first().click();await page.locator('.notification-floating-page').waitFor();has('bell compact detail',true);
  await page.getByRole('dialog',{name:'Payment received',exact:true}).getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('[data-notif-tray]').getByRole('button',{name:'Close',exact:true}).click();
  DB.assistant_conversations=[{id:'chat-1',title:'My training questions',updated_at:iso(-1,9)}];
  await go('/member/chatbot',ME);
  await page.locator('.assistant-welcome').waitFor();
  has('assistant new greeting',await page.getByRole('heading',{name:'How can I help you?',exact:true}).count()===1);
  has('assistant prompt tiles',await page.locator('.assistant-prompts button').count()>1);
  has('assistant real composer',await page.locator('textarea[aria-label="Your question"]').count()===1);
  for(const mode of ['dark','light']){
    await page.evaluate(async mode=>(await import('/src/lib/colorMode.ts')).previewColorMode(mode),mode);
    for(const width of [320,393]){await page.setViewportSize({width,height:852});has('assistant fits '+mode+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const b=await page.getByRole('button',{name:'Send',exact:true}).boundingBox();has('assistant composer visible '+mode+width,b.y+b.height<852);
      await page.screenshot({path:'.tmp-shots/assistant-reference-'+mode+width+'.png'});}
  }
  await page.getByRole('button',{name:/Saved chats/}).click();await page.waitForTimeout(350);await page.screenshot({path:'.tmp-shots/assistant-saved-chats.png'});
  has('saved chats matching floating panel',await page.locator('.assistant-history-panel.assistant-floating-panel').count()===1);
  await page.getByRole('button',{name:'Close saved chats',exact:true}).click();has('assistant saved chats preserved',true);
  await page.getByRole('button',{name:'Changes from the assistant',exact:true}).click();
  await page.getByRole('button',{name:'Apply',exact:true}).waitFor();
  has('assistant changes matching panel',await page.locator('.assistant-changes-panel.assistant-floating-panel').count()===1);
  await page.screenshot({path:'.tmp-shots/assistant-changes.png'});await page.locator('.assistant-changes-panel').getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('textbox',{name:'Your question',exact:true}).fill('What are the opening hours?');await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.waitForTimeout(1500);has('assistant sending preserved',await page.locator('.assistant-user-message').count()>0);
  coachSetup=true;await page.reload();await page.getByRole('button',{name:'Personalize training help',exact:true}).waitFor();
  has('welcome stays after coach status loads',await page.locator('.assistant-welcome').count()===1&&await page.locator('[aria-label="Coach setup"]').count()===0);
  has('prompt scrollbar hidden',await page.locator('.assistant-prompts').evaluate(e=>getComputedStyle(e).scrollbarWidth==='none'));
  await page.getByRole('button',{name:'Personalize training help',exact:true}).click();await page.locator('[aria-label="Coach setup"]').waitFor();has('setup opens deliberately',true);
  await page.getByRole('button',{name:'Skip for now',exact:true}).click();await page.locator('.assistant-welcome').waitFor();has('skip returns welcome',true);
  DB.events=[{id:'event-1',title:'Lab strength workshop',description:'Learn the basics together.',starts_at:iso(2,9),duration_minutes:60,capacity:12,location:'Lab floor',fee:null,cancelled:false,is_featured:true,image_url:null,created_at:iso(-2,9)}];
  await go('/member/events',ME);await page.getByRole('button',{name:'Lab strength workshop, details',exact:true}).waitFor();
  has('events matches Inbox',await page.locator('.ev-record-page.inbox-record-page').count()===1);
  await page.getByRole('button',{name:'Lab strength workshop, details',exact:true}).click();await page.getByRole('button',{name:'Register',exact:true}).waitFor();has('event details and registration retained',true);
  has('no runtime errors',errs.length===0,errs.join(';'));
  console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Mock checks failed');
`;
(async()=>{const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5192','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.addInitScript(()=>window.__CF_NO_TOURS=true);await eval('('+fixture+extra+'\n})')(page);}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1});
