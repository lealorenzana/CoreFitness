// Isolated Lab fixture. No requests can reach a real gym or third-party service.
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
fs.mkdirSync('.tmp-shots', { recursive: true });
let fixture = fs.readFileSync('scripts/member-settings-check.js', 'utf8');
fixture = fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173', '127.0.0.1:5208');
const checks = String.raw`
  let empty = false, failed = false, withPhoto = false;
  let latitude=13.222553, longitude=120.595349;
  DB.gym_settings[0] = {...DB.gym_settings[0], phone:'0917 000 0000', email:'hello@lab.example', address:'Mamburao, Occidental Mindoro'};
  DB.public_trainers = [
    {id:'coach-a',first_name:'Mia',last_name:'Santos',photo_url:null,specialization:'Strength & conditioning'},
    {id:'coach-b',first_name:'Alex',last_name:'Reyes',photo_url:null,specialization:'Mobility & movement'},
    {id:'coach-c',first_name:'Jo',last_name:'Cruz',photo_url:null,specialization:null},
  ];
  const pin = {id:'pin-1',title:'A little stronger, together.',message:'Join us for our community training session this Saturday.\nAll experience levels are welcome. Ask your coach for the details.',image_url:null,action_url:'/member/week',pinned_at:iso(-1,10),pin_until:null,hideable:true};
  await page.route('**/rest/v1/rpc/**',r=>{
    const fn=r.request().url().split('/rpc/')[1].split('?')[0];
    const json=data=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    if(fn==='my_gym_app')return json([{gym_id:'gym-1',gym_name:'Core Fitness Lab',short_name:'Core Fitness Lab',slug:'lab',accent:'emerald',logo_url:null,tagline:'Find your strength. Find your people.',welcome_message:'Your space to move, connect, and feel a little stronger every day.',modules:{coaching:!empty,reels:!empty,shop:!empty,engagement:!empty}}]);
    if(fn==='my_pinned_announcement')return json(empty?null:{...pin,image_url:withPhoto?'http://127.0.0.1:5208/images/planner-photos/workouts.webp':null});
    if(fn==='gym_finder')return json([]);
    if(fn==='gym_reels_feed')return json(empty?[]:[1,2,3].map((n)=>({id:'reel-'+n,title:['Movement worth making time for','Start with the basics','A stronger kind of Saturday'][n-1],caption:null,source:'upload',url:'',cover_path:null,video_path:null,author:'Core Fitness Lab',created_at:iso(-n,10),likes:0,liked:false,hidden:false,mine:false,can_manage:false})));
    if(fn==='my_member_hours')return json(empty?[]:[{id:'h1',label:'Quiet training hours',days:[1,2,3,4,5],starts:'10:00',ends:'12:00',open_to_you:true}]);
    if(fn==='shop_catalog')return json(empty?[]:[{id:'s1',name:'Mineral water',price:25,photo_url:null,availability:'available'},{id:'s2',name:'Training towel',price:180,photo_url:null,availability:'sold_out'}]);
    if(fn==='current_gym_goal')return json(empty?[]:[{id:'goal-1',title:'500 days of showing up',metric:'training_days',target:500,progress:328,contributors:42,mine:7,reached:false,reward_points:20,starts_on:dstr(-20),ends_on:dstr(10)}]);
    return r.fallback();
  });
  await page.route('**/rest/v1/gyms?**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(empty?null:{latitude,longitude})}));
  await page.route('**/rest/v1/gym_settings?**',r=>failed?r.fulfill({status:500,contentType:'application/json',body:JSON.stringify({message:'Fixture unavailable'})}):r.fallback());
  await page.addInitScript(()=>window.__CF_NO_TOURS=true);
  await go('/member/from-your-gym',ME);
  const root=page.locator('.fyg');
  await root.locator('.fyg-destination').waitFor();
  has('gym identity from records',await root.locator('.fyg-place-title h2').textContent()==='Core Fitness Lab');
  has('map uses saved gym pin',await root.locator('.fyg-map-open').getAttribute('href').then(v=>v.includes('13.222553,120.595349')));
  await page.waitForTimeout(1000);
  has('map is read only',await root.locator('.leaflet-control-zoom').count()===0);
  const beforeParallax=await root.locator('.fyg-destination').evaluate(e=>e.style.getPropertyValue('--fyg-parallax'));
  await page.locator('main').evaluate(e=>e.scrollTop=170);await page.waitForTimeout(150);
  has('cover has actual parallax',await root.locator('.fyg-destination').evaluate(e=>e.style.getPropertyValue('--fyg-parallax'))!==beforeParallax);
  has('pinned announcement and date',await root.locator('.fyg-latest h3').textContent()===pin.title&&await root.locator('time').count()===1);
  has('all gym sections visible',await root.locator('.fyg-ch:visible').count()===6);
  has('real coaches shown',await root.locator('.fyg-coach').count()===3);
  has('coach scrollbar hidden',await root.locator('.fyg-coaches').evaluate(e=>getComputedStyle(e).scrollbarWidth==='none'&&getComputedStyle(e,'::-webkit-scrollbar').display==='none'));
  has('coach row still scrolls',await root.locator('.fyg-coaches').evaluate(e=>{e.scrollLeft=80;return e.scrollLeft>0;}));
  has('call and email retained',await root.locator('a[href="tel:09170000000"]').count()===1&&await root.locator('a[href="mailto:hello@lab.example"]').count()===1);
  has('member hours retained',await root.locator('[data-member-hour="Quiet training hours"]').count()===1);
  has('shop stock and prices retained',await root.getByText('Sold out',{exact:true}).count()===1&&await root.locator('.fyg-shop-price').allTextContents().then(a=>a.join(',')==='₱25,₱180'));
  has('gym goal contribution retained',(await root.locator('#gym-together').innerText()).includes('You added 7'));
  for(const [accent,secondary] of [['emerald','lime'],['violet','amber']]) {
    for(const mode of ['dark','light']) {
      await page.evaluate(async ([a,s,m])=>{(await import('/src/lib/gymTheme.ts')).applyAccent(a,s);(await import('/src/lib/colorMode.ts')).previewColorMode(m);},[accent,secondary,mode]);
      for(const width of [320,393]) {
        await page.setViewportSize({width,height:852});
        await page.locator('main').evaluate(e=>e.scrollTo({top:0,behavior:'instant'}));
        await page.waitForTimeout(350);
        has('no page overflow '+accent+mode+width,await page.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth),JSON.stringify(await page.locator('main').evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth}))));
        if(width===393)await page.screenshot({path:'.tmp-shots/gym-'+accent+'-'+mode+'-top.png'});
      }
      if(accent==='emerald') {
        for(const id of ['gym-news','gym-visit','gym-coaches','gym-watch','gym-desk','gym-together']) {
          await root.locator('#'+id).scrollIntoViewIfNeeded();await page.waitForTimeout(250);
          await page.screenshot({path:'.tmp-shots/'+id+'-'+mode+'.png'});
        }
      }
    }
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('main').evaluate(e=>e.scrollTo({top:0,behavior:'instant'}));
  await root.locator('.fyg-jumps').getByRole('button',{name:'Visit',exact:true}).click();
  has('visit shortcut scrolls and focuses section',await root.locator('#gym-visit-title').evaluate(e=>document.activeElement===e&&e.getBoundingClientRect().top>50));
  has('reduced motion disables parallax',await root.locator('.fyg-parallax-layer').evaluate(e=>getComputedStyle(e).transform==='none'));
  has('reduced motion disables page animation',await root.locator('.fyg-place-details').evaluate(e=>getComputedStyle(e).animationName==='none'));
  await root.locator('.fyg-news-action').click();await page.waitForURL('**/member/week');has('announcement action retained',page.url().endsWith('/member/week'));
  await go('/member/from-your-gym',ME);await root.locator('.fyg-coach').first().click();await page.waitForURL('**/member/trainers');has('coach navigation retained',true);
  await go('/member/from-your-gym',ME);await root.locator('.fyg-poster').click();await page.waitForURL('**/member/reels?reel=reel-1');has('reel opens selected video',true);
  await go('/member/from-your-gym',ME);await root.locator('.fyg-shop-foot button').click();await page.waitForURL('**/member/shop');has('shop navigation retained',true);
  withPhoto=true;latitude=13.223;longitude=120.596;
  await go('/member/from-your-gym',ME);
  has('announcement image stays in news only',await root.locator('.fyg-latest > img').count()===1&&await root.locator('.fyg-cover-photo,.fyg-photo-tray').count()===0);
  has('map follows changed saved pin',await root.locator('.fyg-cover .fyg-map-open').getAttribute('href').then(v=>v.includes('13.223,120.596')));
  await page.locator('main').evaluate(e=>e.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'.tmp-shots/gym-photo-cover.png'});
  await root.locator('.fyg-cover').scrollIntoViewIfNeeded();await page.waitForTimeout(700);
  await page.screenshot({path:'.tmp-shots/gym-photo-map.png'});
  empty=true;DB.gym_settings[0]={...DB.gym_settings[0],address:null,phone:null,email:null,opening_time:null,closing_time:null};
  await go('/member/from-your-gym',ME);
  has('empty and disabled sections hidden',await root.locator('.fyg-ch:visible').count()===0);
  has('no oversized logo when pin is absent',await root.locator('.fyg-cover').count()===0);
  has('empty navigation hidden',!(await root.locator('.fyg-jumps').isVisible()));
  await page.screenshot({path:'.tmp-shots/gym-empty.png'});
  failed=true;await go('/member/from-your-gym',ME);
  has('failed details show honest status',await root.getByText('Gym details could not be loaded. Please try again later.').count()===1);
  has('no runtime errors',errs.length===0,errs.join('; '));
  console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('From your gym checks failed');
`;
(async()=>{
  const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5208','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});
  let browser;
  try {
    await new Promise(r=>setTimeout(r,2500));
    browser=await chromium.launch({headless:true,channel:'chrome'});
    const context=await browser.newContext({serviceWorkers:'block'});
    await context.route('**/*',r=>(new URL(r.request().url()).hostname==='127.0.0.1'||new URL(r.request().url()).hostname.endsWith('.tile.openstreetmap.org'))?r.continue():r.abort());
    const page=await context.newPage();
    await eval('('+fixture+checks+'\n})')(page);
  } finally {await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
