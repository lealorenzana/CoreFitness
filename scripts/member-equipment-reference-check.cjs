// Run from repository root. All gym reads, reports and uploads are mocked.
const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});
let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');
fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5200');
const extra=String.raw`
  DB.gym_settings[0].celebrations=false;DB.member_profiles[0].checkin_celebrated_on=dstr(0);DB.member_profiles[0].arrival_on=dstr(0);DB.member_profiles[0].celebrated_level='beginner';
  DB.gym_equipment=[
    {id:'leg',name:'Leg press',category:'machines',photo_url:'/mock-equipment.svg',quantity:2,location_note:'2nd floor, machines',status:'available',notes:'Adjust the seat before each set.',sort_order:1,equipment_exercises:[{exercises:{id:'ex1',name:'Leg Press'}}]},
    {id:'rack',name:'Squat rack',category:'benches_racks',photo_url:null,quantity:1,location_note:'Ground floor, back wall',status:'available',notes:null,sort_order:2,equipment_exercises:[{exercises:{id:'ex2',name:'Barbell Squat'}}]},
    {id:'tread',name:'Treadmill',category:'cardio',photo_url:'/mock-equipment.svg',quantity:3,location_note:'Cardio floor',status:'repair',notes:'The gym is checking the belt.',sort_order:3,equipment_exercises:[]},
    {id:'bike',name:'Spin bike',category:'cardio',photo_url:null,quantity:4,location_note:null,status:'soon',notes:null,sort_order:4,equipment_exercises:[]},
  ];
  DB.equipment_reports=[{equipment_id:'tread',status:'open'}];
  let listError=false,reportError=false,reportCalls=[],uploaded=[];
  await page.route('**/mock-equipment.svg',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="220" height="180"><rect width="220" height="180" fill="#c5d8de"/><path d="M50 130L90 60H155L175 130M72 130H180" fill="none" stroke="#324453" stroke-width="13"/><rect x="95" y="45" width="65" height="20" rx="8" fill="#446f66"/></svg>'}));
  await page.route('**/rest/v1/gym_equipment?**',r=>listError?r.fulfill({status:500,contentType:'application/json',body:'{"message":"offline"}'}):r.fallback());
  await page.route('**/rest/v1/rpc/report_equipment',async r=>{
    const body=JSON.parse(r.request().postData());reportCalls.push(body);
    if(reportError)return r.fulfill({status:400,contentType:'application/json',body:'{"message":"The report could not be sent. Try again."}'});
    DB.equipment_reports.push({equipment_id:body.p_item,status:'open'});
    return r.fulfill({contentType:'application/json',body:'"report-1"'});
  });
  await page.route('**/storage/v1/object/chat/**',async r=>{uploaded.push(r.request().url());return r.fulfill({contentType:'application/json',body:JSON.stringify({Key:'mock-photo'})});});
  await go('/member/equipment',ME);await page.locator('[data-equipment-item]').first().waitFor();
  has('Shop layout composition',await page.locator('.sr-featured-main').count()===1&&await page.locator('.sr-featured-small').count()===2&&await page.locator('.sr-category-icons button').count()===3);
  has('all gym equipment visible',await page.locator('[data-equipment-item]').count()===4);
  has('status visible on each item',await page.locator('.eqr-image-status').count()===4);
  has('quantity visible on tile',(await page.locator('[data-equipment-item="Leg press"]').textContent()).includes('×2'));
  for(const mode of ['dark','light']){
    await page.evaluate(async m=>(await import('/src/lib/colorMode.ts')).previewColorMode(m),mode);await page.waitForTimeout(800);
    for(const width of [320,393,1024]){await page.setViewportSize({width,height:852});has('catalogue fits '+mode+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(width===393)await page.screenshot({path:'.tmp-shots/equipment-reference-'+mode+'.png'});}
    has('photo edge fills '+mode,await page.locator('.sr-products .sr-product-image[data-photo="true"]').evaluateAll(es=>es.every(e=>getComputedStyle(e).backgroundColor==='rgb(197, 216, 222)')));
  }
  await page.setViewportSize({width:393,height:852});
  const search=page.getByRole('searchbox',{name:'Search equipment'});
  await search.fill('barbell squat');has('exercise search',await page.locator('[data-equipment-item]').count()===1&&await page.locator('[data-equipment-item="Squat rack"]').count()===1);
  await search.fill('2nd floor');has('location search',await page.locator('[data-equipment-item="Leg press"]').count()===1);
  await search.fill('no such equipment');has('no search results message',await page.locator('[data-equipment-none]').count()===1);
  await page.getByRole('button',{name:'Clear the search',exact:true}).click();
  await page.locator('.sr-category-icons').getByRole('button',{name:'Cardio',exact:true}).click();has('category filtering',await page.locator('[data-equipment-item]').count()===2);
  await page.locator('[data-equipment-kinds]').getByRole('button',{name:'All',exact:true}).click();
  await page.getByRole('button',{name:'Equipment filters',exact:true}).click();await page.getByLabel('Equipment status',{exact:true}).selectOption('repair');has('repair filter',await page.locator('[data-equipment-item="Treadmill"]').count()===1&&await page.locator('[data-equipment-item]').count()===1);
  await page.getByLabel('Equipment status',{exact:true}).selectOption('all');
  await page.getByRole('button',{name:'Your open reports, 1',exact:true}).click();has('open reports filter',await page.locator('[data-equipment-item="Treadmill"]').count()===1&&await page.locator('[data-equipment-item]').count()===1);
  await page.getByRole('button',{name:'View Treadmill',exact:true}).click();await page.locator('[data-reported]').waitFor();has('existing report prevents duplicate',await page.locator('[data-reported]').count()===1&&await page.getByRole('button',{name:'Report a problem',exact:true}).count()===0);
  await page.getByRole('button',{name:'Back to equipment',exact:true}).click();await page.getByRole('button',{name:'Show all equipment',exact:true}).click();
  await page.getByRole('button',{name:'View Leg press',exact:true}).click();
  has('full page details',await page.getByRole('heading',{name:'Equipment details',exact:true}).count()===1&&await page.getByRole('dialog').count()===0);
  has('details preserve facts',/How many2Where2nd floor, machines/.test((await page.locator('[data-equipment-facts]').textContent()).replace(/\s+/g,' ')));
  has('details preserve notes and exercises',await page.getByText('Adjust the seat before each set.',{exact:true}).count()===1&&await page.getByText('Leg Press',{exact:true}).count()===1);
  for(const mode of ['dark','light']){await page.evaluate(async m=>(await import('/src/lib/colorMode.ts')).previewColorMode(m),mode);await page.waitForTimeout(800);for(const width of [320,393]){await page.setViewportSize({width,height:852});has('details fit '+mode+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}await page.screenshot({path:'.tmp-shots/equipment-detail-'+mode+'.png'});}
  has('report shortcut visible at top',await page.getByRole('button',{name:'Report equipment problem',exact:true}).evaluate(e=>e.getBoundingClientRect().bottom<100));
  await page.getByRole('button',{name:'View photo of Leg press',exact:true}).click();await page.locator('[data-photo-viewer]').waitFor();has('photo zoom preserved',true);await page.locator('[data-photo-close]').click();await page.waitForTimeout(150);
  await page.getByRole('button',{name:'Report a problem',exact:true}).click();
  has('report needs note',await page.getByRole('button',{name:'Send report',exact:true}).isDisabled());
  await page.getByLabel('What is wrong',{exact:true}).fill('  The seat pin is stuck  ');
  await page.getByLabel('Photo of the problem',{exact:true}).setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('bad')});has('invalid attachment explained',await page.getByRole('alert').filter({hasText:'Choose a JPG'}).count()===1);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xl1sAAAAASUVORK5CYII=','base64');
  await page.getByLabel('Photo of the problem',{exact:true}).setInputFiles({name:'problem.png',mimeType:'image/png',buffer:png});has('optional photo preview',await page.getByAltText('The photo you added',{exact:true}).count()===1);
  has('camera action preserved',await page.getByRole('button',{name:'Use camera',exact:true}).count()===1);
  await page.waitForTimeout(800);await page.setViewportSize({width:320,height:852});has('report form fits narrow phone',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.setViewportSize({width:393,height:852});await page.screenshot({path:'.tmp-shots/equipment-report-light.png',fullPage:true});
  reportError=true;await page.getByRole('button',{name:'Send report',exact:true}).click();await page.getByRole('alert').filter({hasText:'The report could not be sent'}).waitFor();has('failed report retains note',await page.getByLabel('What is wrong',{exact:true}).inputValue()==='  The seat pin is stuck  ');
  reportError=false;await page.getByRole('button',{name:'Send report',exact:true}).click();await page.locator('[data-reported]').waitFor();
  has('report sends selected equipment and trimmed note',reportCalls.at(-1).p_item==='leg'&&reportCalls.at(-1).p_note==='The seat pin is stuck');
  has('photo attached to own private report',uploaded.length>0&&reportCalls.at(-1).p_photo.includes('/equipment/'+MEMBER+'/'));
  has('success prevents duplicate',await page.getByRole('button',{name:'Send report',exact:true}).count()===0);
  await go('/member/equipment?item=rack',ME);has('direct details link',await page.getByRole('heading',{name:'Squat rack',exact:true}).count()===1);
  await go('/member/equipment?item=missing',ME);has('missing item explained',await page.getByText('This equipment is no longer on your gym’s list.',{exact:true}).count()===1);
  listError=true;await go('/member/equipment',ME);has('load error retry',await page.getByRole('button',{name:'Try again',exact:true}).count()===1);listError=false;await page.getByRole('button',{name:'Try again',exact:true}).click();await page.locator('[data-equipment-item]').first().waitFor();
  DB.gym_equipment=[];await page.reload();await page.getByRole('heading',{name:'No equipment listed yet',exact:true}).waitFor();has('empty inventory explained',true);
  has('no runtime errors',errs.length===0,errs.join(';'));
  console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Equipment mock checks failed');
`;
(async()=>{const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5200','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});let browser;
try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.addInitScript(()=>window.__CF_NO_TOURS=true);await eval('('+fixture+extra+'\n})')(page);}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1});
