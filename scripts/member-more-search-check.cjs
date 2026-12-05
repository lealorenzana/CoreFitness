// Run from repository root. All Supabase traffic is mocked; Chrome must be installed.
const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5191');
const extra=String.raw`
  DB.gym_settings[0].celebrations=false;
  DB.member_profiles[0].checkin_celebrated_on=dstr(0);
  DB.member_profiles[0].arrival_on=dstr(0);
  DB.member_profiles[0].celebrated_level='beginner';
  DB.public_trainers=[{id:COACH,first_name:'Gábby',last_name:'Ramos',specialization:'Strength',photo_url:'https://mock.invalid/avatar.png'}];
  DB.exercises=[{id:'e1',name:'Barbell Squat',is_active:true,muscle_group:'Legs'}];
  DB.gym_equipment=[{id:'eq1',name:'Equipment cable station',quantity:1,status:'repair',gym_id:'gym-1'}];
  const rpcCalls=[];
  await page.route('**/rest/v1/rpc/**',async r=>{
    const fn=new URL(r.request().url()).pathname.split('/').pop();rpcCalls.push(fn);
    const payload=fn==='my_gym_app'?{modules:{coaching:true,equipment:true,classes:true,progress:true,gym_chat:true},vocabulary:{member:'member',members:'members',trainer:'coach',trainers:'coaches',class:'class',classes:'classes'}}:
      fn==='gym_chat_members'?[{user_id:'person2',name:'Mika Reyes',role:'member',photo:'https://mock.invalid/mika.png'}]:undefined;
    if(payload!==undefined)return r.fulfill({json:payload});return r.fallback();
  });
  await go('/member/profile',ME);
  await page.getByRole('navigation',{name:'Main'}).getByRole('button',{name:'More',exact:true}).click();
  const input=page.getByRole('searchbox',{name:'Search the whole app'});
  await input.fill('gabby');await page.waitForTimeout(2000);
  has('accent insensitive person',await page.getByRole('button').filter({hasText:'Gábby Ramos'}).count()>0);
  has('people section',await page.getByRole('heading',{name:/People/}).count()>0);
  await page.screenshot({path:'.tmp-shots/global-more-people.png'});
  await input.fill('equipment');await page.waitForTimeout(400);
  has('page shortcut and content',await page.getByText('Equipment cable station',{exact:true}).count()>0 && await page.getByRole('heading',{name:/Pages & shortcuts/}).count()>0);
  await input.fill('settigns');await page.waitForTimeout(400);
  has('transposition matching',(await page.locator('.gs-results').innerText()).includes('Settings'));
  await input.fill('notarealwordzzz');await page.waitForTimeout(400);
  has('empty results',await page.getByText(/No matching results/).count()>0);
  await input.fill('');await page.waitForTimeout(250);
  has('widgets restored',await page.locator('.mb-grid').count()>0);
  for(const width of [320,393,1280]){
    await page.setViewportSize({width,height:852});
    has('no overflow '+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.screenshot({path:'.tmp-shots/global-more-gradients.png'});
  has('no search read receipts',!rpcCalls.some(n=>/mark.*read|sweep|sync_gym_rooms/.test(n)));
  has('no runtime errors',errs.length===0,errs.join(','));
  const algorithms=await page.evaluate(async()=>{
    const {rankSearch,indexSearchEntry,safeSearchPath}=await import('/src/lib/globalSearch.ts');
    const e=(title,text='')=>indexSearchEntry({id:title,group:'Your records',title,text,subtitle:'',path:'/member/profile'});
    return {
      and:rankSearch([e('Leg workout','65 kg')],'leg missing').length===0,
      numbers:rankSearch([e('Reading','165 cm'),e('Weight','65 kg')],'65').length===1,
      accents:rankSearch([e('Gábby Ramos')],'gabby').length===1,
      unsafe:safeSearchPath('https://evil.invalid')==='/member/notifications'&&safeSearchPath('/trainer/home')==='/member/notifications',
      routes:['equipment','events','sessions','renew-membership'].every(p=>safeSearchPath('/member/'+p)==='/member/'+p),
    };
  });
  for(const [name,ok] of Object.entries(algorithms))has('matching '+name,ok);
  await page.route('**/rest/v1/exercises?**',async r=>{
    const offset=Number(new URL(r.request().url()).searchParams.get('offset')||0);
    const data=offset===0?Array.from({length:250},(_,i)=>({id:'e'+i,name:'Exercise '+i,is_active:true})):[{id:'old',name:'Archive needle',is_active:true}];
    return r.fulfill({json:data});
  });
  const pagination=await page.evaluate(async()=>{
    const {loadGlobalSearch}=await import('/src/services/globalSearchService.ts');
    const batches=[];await loadGlobalSearch(null,new AbortController().signal,b=>batches.push(b));
    return batches.filter(b=>b.source==='exercises').flatMap(b=>b.entries).some(e=>e.title==='Archive needle');
  });
  has('search beyond first table page',pagination);
  await page.route('**/rest/v1/gym_equipment?**',r=>r.fulfill({status:400,json:{message:'Mock unavailable'}}));
  await input.fill('equipment');await page.waitForTimeout(300);
  await page.getByRole('button',{name:'Refresh search records'}).click();await page.getByRole('button',{name:'Retry search',exact:true}).waitFor({timeout:15000});
  has('partial failure retains shortcuts',await page.getByText(/Some sources could not be searched/).count()>0&&await page.getByRole('heading',{name:/Pages & shortcuts/}).count()>0);
  await page.unroute('**/rest/v1/gym_equipment?**');
  await page.getByRole('button',{name:'Retry search',exact:true}).click();await page.waitForTimeout(1000);
  has('failed source recovery',await page.getByText('Equipment cable station',{exact:true}).count()>0&&await page.getByText(/Some sources could not be searched/).count()===0);
  await input.fill('equipment');await page.waitForTimeout(350);
  await input.press('ArrowDown');
  has('keyboard result focus',await page.evaluate(()=>document.activeElement?.hasAttribute('data-search-result')));
  await input.focus();await input.press('Escape');
  has('escape clears query',await input.inputValue()==='');
  await page.setViewportSize({width:393,height:852});
  for(const mode of ['dark','light']){
    await page.evaluate(async mode=>(await import('/src/lib/colorMode.ts')).previewColorMode(mode),mode);
    const gradient=await page.locator('.mb-inbox').evaluate(el=>getComputedStyle(el).backgroundImage);
    has('gradient '+mode,gradient.includes('gradient'));
    await page.screenshot({path:'.tmp-shots/global-more-'+mode+'.png'});
  }
  has('regular More route',new URL(page.url()).pathname==='/member/more');
  has('separate profile edit action',await page.getByRole('link',{name:'Edit profile',exact:true}).getAttribute('href')==='/member/profile/edit');
  has('switch gym action matches destination',await page.getByRole('button',{name:/^Switch gym/}).count()===1);
  has('More background covers gutters',await page.evaluate(()=>getComputedStyle(document.querySelector('main')).backgroundColor===getComputedStyle(document.querySelector('.more-page')).backgroundColor));
  has('More inside main',await page.locator('main .more-page').count()===1);
  has('no More dialog',await page.getByRole('dialog',{name:'More',exact:true}).count()===0);
  has('active More tab',await page.getByRole('navigation',{name:'Main'}).getByRole('button',{name:'More',exact:true}).getAttribute('aria-current')==='page');
  for(const width of [320,393]){
    await page.setViewportSize({width,height:852});
    const boxes=await page.locator('.gs-header').evaluate(el=>[el.querySelector('h1'),el.querySelector('form'),el.querySelector('.gs-page-back')].map(e=>{const b=e.getBoundingClientRect();return {y:b.y,h:b.height,right:b.right}}));
    has('one header row '+width,Math.abs((boxes[0].y+boxes[0].h/2)-(boxes[1].y+boxes[1].h/2))<2&&boxes[2].right<=width);
  }
  await input.fill('settings');await page.waitForTimeout(350);
  await page.locator('[data-search-result]').filter({hasText:'Settings'}).first().click();
  await page.waitForURL('**/member/settings');
  await page.getByRole('button',{name:'Back',exact:true}).click();await page.waitForURL('**/member/more');
  has('destination Back returns More',true);
  await page.reload();await page.getByRole('searchbox',{name:'Search the whole app'}).waitFor();
  has('More survives reload',await page.locator('main .more-page').count()===1);
  await go('/member/help',ME);
  has('Help uses Profile document',await page.locator('.profile-record-page .pr-document').count()===1);
  has('Help four plain sections',await page.locator('.pr-document .pr-section').count()===4);
  has('Help contact link',await page.getByRole('link',{name:'Contact your gym',exact:true}).getAttribute('href')==='/member/settings?section=gym');
  has('Help tours preserved',await page.getByRole('button',{name:'Replay tour',exact:true}).count()>0);
  for(const width of [320,393]){
    await page.setViewportSize({width,height:852});
    has('Help fits '+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:'.tmp-shots/help-record-'+width+'.png'});
  }
  await go('/member/profile',ME);
  const picker=page.getByRole('navigation',{name:'Profile sections'});
  await picker.waitFor();
  for(const [id,label] of [['personal','Personal'],['body','Body'],['training','Training'],['membership','Membership'],['activity','Activity'],['gym','Gym'],['account','Account']]){
    await picker.getByRole('button',{name:label,exact:true}).click();
    has('Profile selects '+id,await page.locator('.pr-document > .pr-section').count()===1&&await page.locator('#pr-'+id).count()===1&&new URL(page.url()).searchParams.get('section')===id);
    has('Profile active '+id,await picker.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed')==='true');
  }
  await page.reload();await page.locator('#pr-account').waitFor();
  has('Profile selection survives reload',await picker.getByRole('button',{name:'Account',exact:true}).getAttribute('aria-pressed')==='true');
  await picker.getByRole('button',{name:'Personal',exact:true}).click();
  has('Profile contact actions preserved',await page.getByRole('link',{name:'Change email',exact:true}).count()===1&&await page.getByRole('link',{name:'Link email',exact:true}).count()===1);
  for(const width of [320,393]){
    await page.setViewportSize({width,height:852});
    has('Profile picker fits '+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:'.tmp-shots/profile-sections-'+width+'.png'});
  }
  has('no final runtime errors',errs.length===0,errs.join(','));
  console.log(out.join('\n'));
  if(out.some(s=>s.includes('MISSING')))throw Error('Mock checks failed');
`;
(async()=>{const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5191','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.addInitScript(()=>window.__CF_NO_TOURS=true);await eval('('+fixture+extra+'\n})')(page);}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1});
