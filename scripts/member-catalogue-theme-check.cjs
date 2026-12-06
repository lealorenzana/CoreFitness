// Gym-theme checks for Shop and Equipment. All Supabase traffic is mocked.
const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5202');
const extra=String.raw`
  DB.gym_settings[0].celebrations=false;DB.member_profiles[0].checkin_celebrated_on=dstr(0);DB.member_profiles[0].arrival_on=dstr(0);DB.member_profiles[0].celebrated_level='beginner';
  DB.gym_equipment=[{id:'bench',name:'Adjustable bench',category:'benches_racks',photo_url:null,quantity:2,location_note:'Weight floor',status:'available',notes:'Adjust before use.',equipment_exercises:[]}];
  DB.equipment_reports=[];
  await page.route('**/rest/v1/rpc/**',async r=>{
    const fn=r.request().url().split('/rpc/')[1].split('?')[0];
    const json=data=>r.fulfill({contentType:'application/json',body:JSON.stringify(data)});
    if(fn==='shop_catalog')return json([{id:'towel',name:'Lab towel',category:'Gear',description:'A gym towel.',price:250,photo_url:null,availability:'in_stock'}]);
    if(fn==='shop_settings')return json({on:true,mode:'reserve',hold_hours:2,cancel_paid:false,coach_picks:false,paymongo:false,transfer:false});
    if(fn==='my_shop_orders'||fn==='my_coach_picks')return json([]);
    return r.fallback();
  });
  for(const route of ['shop','equipment']){
    await go('/member/'+route,ME);
    await page.evaluate(async()=>(await import('/src/lib/colorMode.ts')).previewColorMode('dark'));
    const background=await page.evaluate(()=>[document.body,document.querySelector('main'),document.querySelector('.shop-reference')].map(e=>getComputedStyle(e).backgroundColor));
    let priorFallback;
    for(const [primary,action] of [['emerald','lime'],['rose','blue']]){
      await page.evaluate(async([a,b])=>(await import('/src/lib/gymTheme.ts')).applyAccent(a,b),[primary,action]);
      await page.waitForTimeout(800);
      const state=await page.evaluate(()=>{
        const resolve=value=>{const e=document.createElement('span');e.style.color=value;document.body.append(e);const c=getComputedStyle(e).color;e.remove();return c;};
        return {background:[document.body,document.querySelector('main'),document.querySelector('.shop-reference')].map(e=>getComputedStyle(e).backgroundColor),
          primary:resolve('var(--color-primary-300)'),action:resolve('var(--color-secondary)'),
          link:getComputedStyle(document.querySelector('.sr-section-head>button')).color,
          bannerAction:getComputedStyle(document.querySelector('.sr-featured-main b')).backgroundColor,
          fallback:getComputedStyle(document.querySelector('.sr-products .sr-product-image')).backgroundImage,
          mode:document.documentElement.dataset.mode};
      });
      has(route+' '+primary+' gym link color',state.link===state.primary);
      has(route+' '+action+' gym action color',state.bannerAction===state.action);
      has(route+' '+primary+' dark backgrounds unchanged',JSON.stringify(background)===JSON.stringify(state.background)&&state.mode==='dark');
      if(priorFallback)has(route+' placeholder uses gym color',priorFallback!==state.fallback);
      priorFallback=state.fallback;
      if(primary==='emerald')await page.screenshot({path:'.tmp-shots/'+route+'-gym-theme-dark.png'});
    }
    await page.getByRole('button',{name:route==='shop'?'View Lab towel':'View Adjustable bench',exact:true}).click();
    await page.waitForTimeout(800);
    const button=page.getByRole('button',{name:route==='shop'?'Add to basket':'Report a problem',exact:true});
    has(route+' primary button uses gym action',await button.evaluate(e=>{const p=document.createElement('span');p.style.color='var(--color-secondary)';document.body.append(p);const c=getComputedStyle(p).color;p.remove();return getComputedStyle(e).backgroundColor===c;}));
  }
  has('no runtime errors',errs.length===0,errs.join(';'));
  console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Catalogue theme checks failed');
`;
(async()=>{const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5202','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.addInitScript(()=>window.__CF_NO_TOURS=true);await eval('('+fixture+extra+'\n})')(page);}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1});
