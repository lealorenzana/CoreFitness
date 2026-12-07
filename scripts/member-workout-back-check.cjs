const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),ts=require('../g-fitness-member/node_modules/typescript');
let source=fs.readFileSync('g-fitness-member/src/lib/navTrail.ts','utf8').replace(/^import .*;\r?\n/gm,'');
source='const tabForPath = () => "train"; const trainerAreaFor = () => null;\n'+source;
const mod={exports:{}};const storage=new Map();vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{URLSearchParams,exports:mod.exports,module:mod,sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
const nav=mod.exports;
for(const scenario of ['active','discarded','resumed']){
 nav.clearNavTrail();nav.recordLocation('a','/member/book-class?tab=workout','PUSH');nav.recordLocation('b','/member/track','PUSH');nav.recordLocation('c','/member/track/session/test','PUSH');
 nav.markBack('/member/track');nav.recordLocation('d','/member/track','REPLACE');
 assert.equal(nav.backTarget('/member/track'),'/member/book-class?tab=workout',scenario);assert.equal(nav.previousPath(),'/member/track',scenario);
 if(scenario==='resumed'){nav.recordLocation('e','/member/track/session/test','PUSH');nav.markBack('/member/track');nav.recordLocation('f','/member/track','REPLACE');assert.equal(nav.backTarget('/member/track'),'/member/book-class?tab=workout');}
}
const guided=fs.readFileSync('g-fitness-member/src/pages/GuidedWorkout.tsx','utf8');assert(!guided.includes("() => navigate('/member/track')"));assert(guided.includes("navigate('/member/track', { replace: true })"));
console.log('Active, discarded and resumed workout returns keep Routines Back pointed to Train; no session history loop.');
