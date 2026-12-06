// Run from the repository root. All Supabase calls use mocked Core Fitness Lab data.
const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5199');
const extra=String.raw`
  DB.gym_settings[0].celebrations=false;
  DB.member_profiles[0].checkin_celebrated_on=dstr(0);DB.member_profiles[0].arrival_on=dstr(0);DB.member_profiles[0].celebrated_level='beginner';
  let mode='reserve',shopOn=true,catalogError=false,orderError=false,placed=null;
  const catalog=[
    {id:'water',name:'Bottled water',category:'Drinks',description:'Cold drinking water, 500 ml.',price:20,photo_url:'/mock-shop-photo.svg',availability:'in_stock'},
    {id:'towel',name:'Lab towel',category:'Gear',description:'A towel for your training session.',price:250,photo_url:'/mock-shop-photo.svg',availability:'low'},
    {id:'shake',name:'Protein shake',category:'Drinks',description:null,price:90,photo_url:null,availability:'sold_out'},
    {id:'gloves',name:'Training gloves',category:'Equipment',description:'Grip support for your training.',price:350,photo_url:'/mock-shop-photo.svg',availability:'in_stock'},
  ];
  await page.route('**/mock-shop-photo.svg',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200"><rect width="160" height="200" fill="#e9d4df"/><rect x="56" y="45" width="48" height="120" rx="16" fill="#257e78"/><rect x="61" y="34" width="38" height="16" rx="4" fill="#192d36"/><rect x="56" y="90" width="48" height="38" fill="#ffffff"/><text x="80" y="113" text-anchor="middle" font-family="sans-serif" font-size="9">LAB</text></svg>'}));
  await page.route('**/rest/v1/rpc/**',async r=>{
    const fn=r.request().url().split('/rpc/')[1].split('?')[0];
    const json=(data,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(fn==='shop_catalog')return catalogError?json({message:'offline'},500):json(catalog);
    if(fn==='shop_settings')return json({on:shopOn,mode,hold_hours:2,cancel_paid:false,coach_picks:true,paymongo:false,transfer:false});
    if(fn==='my_shop_orders')return json([]);
    if(fn==='my_coach_picks')return json([]);
    if(fn==='place_shop_order'){placed=JSON.parse(r.request().postData());return orderError?json({message:'Out of stock'},400):json('order-1');}
    return r.fallback();
  });
  await go('/member/shop',ME);await page.locator('.sr-featured').waitFor();
  has('reference home composition',await page.locator('.sr-featured-main').count()===1&&await page.locator('.sr-featured-small').count()===2&&await page.locator('.sr-category-icons button').count()===3);
  await page.waitForFunction(()=>document.querySelector('.sr-product-image[style]'));
  has('photo edges fill image wells',await page.locator('.sr-products .sr-product-photo').first().evaluate(e=>getComputedStyle(e).padding==='0px'));
  has('edge color matches photo',await page.locator('.sr-products .sr-product-image[style]').first().evaluate(e=>getComputedStyle(e).backgroundColor==='rgb(233, 212, 223)'));
  for(const colorMode of ['dark','light']){
    await page.evaluate(async m=>(await import('/src/lib/colorMode.ts')).previewColorMode(m),colorMode);
    await page.waitForTimeout(800);has('all photo edge colors '+colorMode,await page.locator('.sr-products .sr-product-image[data-photo="true"]').evaluateAll(es=>es.every(e=>getComputedStyle(e).backgroundColor==='rgb(233, 212, 223)')));
    for(const width of [320,393,1024]){await page.setViewportSize({width,height:852});has('shop fits '+colorMode+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(width===393)await page.screenshot({path:'.tmp-shots/shop-home-'+colorMode+'.png'});}
  }
  await page.setViewportSize({width:393,height:852});
  await page.getByRole('searchbox',{name:'Search products'}).fill('water');
  has('search filters catalogue',await page.locator('.sr-products .sr-product').count()===1);
  await page.getByRole('searchbox').fill('');
  await page.getByRole('button',{name:'Gear',exact:true}).click();
  has('category filters catalogue',await page.locator('.sr-products .sr-product').count()===1);
  await page.getByRole('button',{name:'All',exact:true}).click();
  await page.getByRole('button',{name:'Save Lab towel for this visit',exact:true}).click();
  await page.getByRole('button',{name:'Product filters',exact:true}).click();
  await page.getByLabel('Saved this visit',{exact:true}).check();has('saved visit filter',await page.locator('.sr-products .sr-product').count()===1);
  await page.getByLabel('Saved this visit',{exact:true}).uncheck();
  await page.getByLabel('Available only',{exact:true}).check();has('availability filter',await page.locator('.sr-products .sr-product').count()===3);
  await page.getByLabel('Available only',{exact:true}).uncheck();
  await page.getByLabel('Sort products',{exact:true}).selectOption('high');has('price sorting',await page.locator('.sr-product-name').first().textContent()==='Training gloves');
  await page.getByRole('button',{name:'View Bottled water',exact:true}).click();
  await page.getByRole('heading',{name:'Bottled water',exact:true}).waitFor();
  has('product details actual description',await page.getByText('Cold drinking water, 500 ml.',{exact:true}).count()===1);
  await page.getByRole('button',{name:'Add to basket',exact:true}).click();await page.getByRole('button',{name:'Add to basket',exact:true}).click();
  await page.waitForTimeout(800);has('detail action fits phone',await page.getByRole('button',{name:'Add to basket',exact:true}).evaluate(e=>e.getBoundingClientRect().bottom<innerHeight-65));await page.screenshot({path:'.tmp-shots/shop-detail-light.png'});
  await page.evaluate(async()=>(await import('/src/lib/colorMode.ts')).previewColorMode('dark'));
  await page.waitForTimeout(800);await page.screenshot({path:'.tmp-shots/shop-detail-dark.png'});
  await page.getByRole('button',{name:'Basket, 2 items',exact:true}).click();
  has('basket computes total',await page.locator('.sr-total').textContent()==='Total₱40');
  orderError=true;await page.locator('[data-shop-reserve]').click();await page.waitForTimeout(400);
  has('failed checkout retains basket',await page.locator('.sr-basket-line').count()===1);
  has('only products and quantities sent',JSON.stringify(placed.p_items)===JSON.stringify([{product_id:'water',qty:2}])&&placed.p_pay===null);
  orderError=false;await page.locator('[data-shop-reserve]').click();await page.getByRole('heading',{name:'Your orders',exact:true}).waitFor();has('reserve success clears basket',await page.getByText('You have no shop orders yet.',{exact:true}).count()===1);
  await go('/member/shop?view=detail&product=shake',ME);has('sold out cannot order',await page.getByRole('button',{name:'Add to basket',exact:true}).isDisabled());
  mode='showcase';await go('/member/shop?view=detail&product=water',ME);has('showcase has no basket',await page.getByRole('button',{name:/^Basket,/}).count()===0&&await page.getByRole('button',{name:'Add to basket',exact:true}).count()===0);
  shopOn=false;await go('/member/shop',ME);has('shop off respected',await page.getByText('Your gym does not show its shop in the app. Ask at the front desk.',{exact:true}).count()===1);
  shopOn=true;catalogError=true;await go('/member/shop',ME);has('catalogue error retry',await page.getByRole('button',{name:'Try again',exact:true}).count()===1);
  catalogError=false;await page.getByRole('button',{name:'Try again',exact:true}).click();await page.locator('.sr-featured').waitFor();
  catalog.splice(1);await page.reload();await page.locator('.sr-featured[data-count="1"]').waitFor();has('single product fills banner',await page.locator('.sr-featured').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length===1));
  catalog.splice(0);await page.reload();await page.getByText('Nothing listed yet. Ask the front desk what is available.',{exact:true}).waitFor();has('empty catalogue message',true);
  has('no runtime errors',errs.length===0,errs.join(';'));
  console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Shop mock checks failed');
`;
(async()=>{const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5199','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.addInitScript(()=>window.__CF_NO_TOURS=true);await eval('('+fixture+extra+'\n})')(page);}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1});
