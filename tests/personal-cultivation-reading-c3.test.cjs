'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const p2b=require('../js/personal-reading-reward-p2b.js'),adapter=require('../js/personal-cultivation-reading-c3.js');
const policy={id:'personal-reading-v1',expPerMinute:2,dailyMaxMinutes:180},at=Date.UTC(2026,11,8,4);
const slots=(n,offset=0)=>Array.from({length:n},(_,i)=>at+(offset+i)*10000),clock=()=>at+3600000;
const data=()=>({currency:100,exp:99,level:1,inventory:[{id:'keep'}],honorV1:{earned:['keep']},storyStates:{book:{chapter:2},__duduCultivationGearG3B:{equipped:{}},_cosmeticsP1:{owned:{}}}});
const next=(d,s)=>p2b.plan({data:d,policy,slots:s,nowMs:clock()});
const projected=(d,s)=>adapter.project({data:d,result:next(d,s),policy});
const patch=(d,r)=>({...d,currency:r.currency,exp:r.exp,level:r.level,storyStates:r.storyStates});
const meta=d=>d.storyStates[adapter.META];
function enabledFixture(){
 const filename=path.join(__dirname,'../js/personal-reading-reward-p2b.js');
 const src=fs.readFileSync(filename,'utf8'),marker='const CULTIVATION_C3_ENABLED=false;';
 assert.equal(src.split(marker).length,2);
 const mod={exports:{}};
 vm.runInThisContext('(function(require,module,exports){'+src.replace(marker,'const CULTIVATION_C3_ENABLED=true;')+'\n})',{filename})(createRequire(filename),mod,mod.exports);
 return mod.exports;
}
function fake(initial=data()){
 let state=structuredClone(initial),writes=0,queue=Promise.resolve();
 const auth={currentUser:{uid:'a'}},controls={fail:false,swap:false,retry:false};
 const db={collection:name=>{assert.equal(name,'profiles_v2');return{doc:id=>id};},runTransaction(fn){
  const task=queue.then(async()=>{
   let pending;
   const tx={get:async id=>{assert.equal(id,'a');if(controls.swap)auth.currentUser={uid:'b'};return{exists:true,data:()=>structuredClone(state)};},update:(id,p)=>{assert.equal(id,'a');pending=structuredClone(p);}};
   if(controls.retry){await fn(tx);pending=undefined;}
   const r=await fn(tx);
   if(controls.fail)throw Error('network-failure');
   if(pending){assert.deepEqual(Object.keys(pending).sort(),['currency','exp','level','storyStates']);state={...state,...pending};writes++;}
   return r;
  });queue=task.catch(()=>{});return task;
 }};
 return {db,auth,controls,state:()=>state,writes:()=>writes};
}
const run=(engine,f,s,uid='a',now=clock)=>engine.run({db:f.db,auth:f.auth,uid,policy,slots:s,now});
test('C3 runtime OFF preserves normal EXP level Xu without Tu Vi',async()=>{
 assert.equal(p2b.cultivationEnabled(),false);const f=fake(),r=await run(p2b,f,slots(6));
 assert.equal(r.awardExp,2);assert.equal(f.state().level,2);assert.equal(f.state().currency,130);assert.equal(meta(f.state()),undefined);assert.equal(f.writes(),1);
});
test('C3 fixture ON commits EXP and Tu Vi in one update; preserves ownership',async()=>{
 const e=enabledFixture(),f=fake();assert.equal(e.cultivationEnabled(),true);const r=await run(e,f,slots(6));
 assert.equal(r.awardExp,2);assert.equal(f.state().exp,1);assert.equal(f.state().currency,130);assert.equal(meta(f.state()).progress.lifetime,2);assert.equal(f.writes(),1);
 for(const key of ['inventory','honorV1'])assert.deepEqual(f.state()[key],data()[key]);
 for(const key of ['book','__duduCultivationGearG3B','_cosmeticsP1'])assert.deepEqual(f.state().storyStates[key],data().storyStates[key]);
});
test('C3 no backfill or raw level conversion',()=>{
 const d=data(),prior=patch(d,next(d,slots(60)));prior.exp=500000;prior.level=90;const r=projected(prior,slots(6,60));
 assert.equal(meta(r).originMs,600000);assert.equal(meta(r).cursorMs,660000);assert.equal(meta(r).progress.lifetime,2);assert.equal(adapter.snapshot(prior),null);
});
test('C3 remainder follows completed reading minutes',()=>{
 const d=data(),a=patch(d,projected(d,slots(3)));assert.equal(meta(a).progress.lifetime,0);
 const b=patch(a,projected(a,slots(3,3)));assert.equal(meta(b).progress.lifetime,2);assert.equal(adapter.snapshot(b).stage,1);
});
test('C3 overlap, transaction callback replay and concurrent slots credit once',async()=>{
 const e=enabledFixture(),f=fake();f.controls.retry=true;
 const r=await Promise.all([run(e,f,slots(6)),run(e,f,slots(6))]);assert.deepEqual(r.map(x=>x.status),['applied','already-credited']);
 assert.equal(f.writes(),1);assert.equal(meta(f.state()).progress.lifetime,2);
 await run(e,f,slots(6,3));assert.equal(meta(f.state()).progress.lifetime,2);await run(e,f,slots(3,9));assert.equal(meta(f.state()).progress.lifetime,4);assert.equal(f.writes(),3);
});
test('C3 network failure, UID switch and invalid UID do not commit',async()=>{
 const e=enabledFixture(),f=fake();f.controls.fail=true;await assert.rejects(run(e,f,slots(6)),/network-failure/);assert.deepEqual(f.state(),data());assert.equal(f.writes(),0);
 f.controls.fail=false;f.controls.swap=true;await assert.rejects(run(e,f,slots(6)),/account-changed/);assert.equal(f.writes(),0);
 await assert.rejects(run(e,f,slots(6)),/invalid-account/);assert.equal(f.writes(),0);
});
test('C3 unknown metadata, cursor gap and policy change rejected',()=>{
 const d=data(),a=patch(d,projected(d,slots(6)));assert.throws(()=>adapter.project({data:a,result:next(a,slots(6,6)),policy:{...policy,expPerMinute:3}}),/cultivation-policy/);
 const corrupt=structuredClone(a);meta(corrupt).cursorMs+=10000;assert.throws(()=>projected(corrupt,slots(6,6)),/lineage-gap/);
 const unknown={...d,storyStates:{...d.storyStates,[adapter.META]:{version:9}}};assert.throws(()=>projected(unknown,slots(6)),/migration-required/);
});
test('C3 forged result and 500-key cap rejected without mutation',()=>{
 const d=data(),r=next(d,slots(6)),copy=structuredClone(d);assert.throws(()=>adapter.project({data:d,result:{...r,awardExp:999},policy}),/reading-result-invalid/);assert.deepEqual(d,copy);
 const full={...d,storyStates:Object.fromEntries(Array.from({length:500},(_,i)=>['k'+i,{}]))};assert.throws(()=>projected(full,slots(6)),/story-states-cap/);
});
test('C3 daily cap, no automatic major breakthrough',async()=>{
 const e=enabledFixture(),f=fake(),end=()=>at+4*3600000;
 for(let i=0;i<18;i++)await run(e,f,slots(60,i*60),'a',end);
 const before=f.writes(),m=structuredClone(meta(f.state()));const r=await run(e,f,slots(6,1080),'a',end);
 assert.equal(r.status,'already-credited');assert.equal(f.writes(),before);assert.deepEqual(meta(f.state()),m);assert.equal(m.progress.lifetime,360);assert.equal(adapter.snapshot(f.state()).stage,10);assert.equal(adapter.snapshot(f.state()).barrierReady,true);
});
test('C3 browser script order and gate OFF',()=>{
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const order=['js/cultivation-realm-registry-v1.js?v=c3-1','js/cultivation-progression-c2-preview.js?v=c3-1','js/personal-cultivation-reading-c3.js?v=c3-1','js/personal-reading-reward-p2b.js?v=3-c3-off'].map(s=>h.indexOf(s));
 assert(order.every((n,i)=>n>=0&&(!i||n>order[i-1])));assert.equal(p2b.cultivationEnabled(),false);
});
