const fs=require('fs'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
fs.mkdirSync('.tmp-shots',{recursive:true});let fixture=fs.readFileSync('scripts/member-settings-check.js','utf8');fixture=fixture.slice(fixture.indexOf('async (page) =>')).split('  // ── Redesign, Settings:')[0].replaceAll('localhost:5173','127.0.0.1:5215');
const checks=String.raw`
  DB.exercises=[
    {id:'press',name:'Bench press',muscle_group:'chest',equipment:'barbell',is_timed:false,is_active:true,cues:['Brace your core.'],steps:['Lower with control.']},
    {id:'row',name:'Dumbbell row',muscle_group:'back',equipment:'dumbbell',is_timed:false,is_active:true,cues:[],steps:[]},
    {id:'plank',name:'Plank',muscle_group:'core',equipment:'bodyweight',is_timed:true,is_active:true,cues:[],steps:[]},
    {id:'hidden',name:'Hidden movement',muscle_group:'legs',equipment:'barbell',is_timed:false,is_active:true}
  ];
  DB.gym_exercise_media=[{exercise_id:'press',photo_url:null,video_url:'https://www.youtube.com/watch?v=test',cues:null,steps:null,hidden:false},{exercise_id:'hidden',hidden:true}];
  DB.workout_resources=[{id:'r1',title:'Training fundamentals',provider:'Lab coach',url:'https://example.com/training',image_url:null,description:'Learn the basics.',category:'Strength',level:'beginner',is_active:true,sort_order:0}];
  DB.saved_resources=[{member_id:MEMBER,resource_id:'r1',saved_at:iso(-1,10),done_at:null}];
  await page.route('**/rest/v1/rpc/member_last_sets',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{exercise_id:'press',set_number:1,reps:8,weight_kg:40,duration_seconds:null}])}));
  await page.addInitScript(()=>window.__CF_NO_TOURS=true);await go('/member/workouts',ME);
  const root=page.locator('.member-learning-library');const rows=()=>root.locator('.learning-guide-row');
  await rows().first().waitFor();has('all exercises immediately visible',await rows().count()===3&&await page.getByRole('dialog').count()===0);
  has('hidden exercises excluded',await root.getByText('Hidden movement',{exact:true}).count()===0);
  has('muscle tile grid removed',await root.locator('.learning-muscle-grid').count()===0);
  for(const mode of ['dark','light']) {
    await page.evaluate(async m=>{(await import('/src/lib/colorMode.ts')).previewColorMode(m);(await import('/src/lib/gymTheme.ts')).applyAccent('emerald','lime');},mode);
    for(const width of [320,393]) {await page.setViewportSize({width,height:852});has('list fits '+mode+width,await page.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth));if(width===393)await page.screenshot({path:'.tmp-shots/exercise-list-'+mode+'.png'});}
  }
  await page.getByRole('textbox',{name:'Search exercises',exact:true}).fill('row');has('search filters inline',await rows().count()===1&&(await rows().first().innerText()).includes('Dumbbell row'));
  await page.getByRole('textbox',{name:'Search exercises',exact:true}).fill('');
  await root.getByRole('group',{name:'Muscle group',exact:true}).getByRole('button',{name:/Chest/}).click();has('muscle filter works',await rows().count()===1);
  await root.getByRole('group',{name:'Muscle group',exact:true}).getByRole('button',{name:/All exercises/}).click();
  await root.getByRole('button',{name:'Filter guides',exact:true}).click();await root.getByRole('button',{name:'Timed',exact:true}).click();has('timed filter retained',await rows().count()===1&&(await rows().first().innerText()).includes('Plank'));
  await root.getByRole('button',{name:'With video',exact:true}).click();has('video filter retained',await rows().count()===1&&(await rows().first().innerText()).includes('Bench press'));
  await rows().first().click();const detail=page.getByRole('dialog',{name:'Bench press',exact:true});await detail.waitFor();has('guide and last sets retained',(await detail.innerText()).includes('40 kg')&&(await detail.innerText()).includes('Brace your core.'));
  await detail.getByRole('button',{name:'Back to exercises',exact:true}).click();has('back returns to filtered list',await rows().count()===1&&await page.getByRole('dialog').count()===0);
  await rows().first().click();await detail.getByRole('button',{name:'Add to a routine',exact:true}).click();await detail.getByRole('button',{name:'A new routine',exact:true}).click();await page.waitForURL('**/member/track/routine/new');has('add to routine navigation retained',true);
  await go('/member/workouts?tab=library',ME);has('resources deep link retained',await root.getByText('Training fundamentals',{exact:true}).count()>0);
  await root.getByRole('button',{name:/Saved/}).click();has('saved resources retained',await root.getByText('Training fundamentals',{exact:true}).count()===1);
  has('no runtime errors',errs.length===0,errs.join('; '));console.log(out.join('\n'));if(out.some(s=>s.includes('MISSING')))throw Error('Exercise list check failed');
`;
(async()=>{let browser;const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5215','--strictPort'],{cwd:'g-fitness-member',stdio:'ignore',windowsHide:true});try{await new Promise(r=>setTimeout(r,2500));browser=await chromium.launch({headless:true,channel:'chrome'});const context=await browser.newContext({serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await eval('('+fixture+checks+'\n})')(await context.newPage());}finally{await browser?.close();server.kill();}})().catch(e=>{console.error(e);process.exitCode=1;});
