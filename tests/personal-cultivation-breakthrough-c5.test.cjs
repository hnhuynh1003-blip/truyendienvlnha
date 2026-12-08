'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const engine=require('../js/cultivation-progression-c2-preview.js'),c3=require('../js/personal-cultivation-reading-c3.js'),c5=require('../js/personal-cultivation-breakthrough-c5.js');
const now=Date.UTC(2026,11,8,5);
const data=(units=100000)=>({level:99,exp:9800,currency:80,inventory:[{id:'keep'}],honorV1:{earned:['keep']},storyStates:{
 book:{chapter:2},__duduReadingP2B:{version:1,policyId:'personal-reading-v1',expPerMinute:2,dailyMaxMinutes:180,lifetimeObservedMs:units*30000},
 [c3.META]:{version:1,formulaVersion:c3.FORMULA,epoch:c3.EPOCH,sourcePolicyId:'personal-reading-v1',originMs:0,cursorMs:units*30000,progress:{...engine.credit(engine.newState(),units)}}
}});
const meta=d=>d.storyStates[c3.META],ledger=d=>d.storyStates[c5.META],apply=(d,r)=>({...d,...r.patch});
const attempt=(d,at=now)=>c5.attemptFor(d,at).attemptId;
const plan=(d,roll=99,at=now,id=attempt(d,at))=>c5.plan({data:d,roll,at,attemptId:id});
function enabledFixture(roll=99){
 const filename=path.join(__dirname,'../js/personal-cultivation-breakthrough-c5.js'),raw=fs.readFileSync(filename,'utf8');
 const marker='const C5_ENABLED=false;';assert.equal(raw.split(marker).length,2);
 const mod={exports:{}},native=createRequire(filename);let draws=0;
 const req=id=>id==='node:crypto'?{randomInt:max=>{assert.equal(max,100);draws++;return roll;}}:id==='./personal-reading-reward-p2b.js'?{cultivationEnabled:()=>true}:native(id);
 vm.runInThisContext('(function(require,module,exports){'+raw.replace(marker,'const C5_ENABLED=true;')+'\n})',{filename})(req,mod,mod.exports);
 return {api:mod.exports,draws:()=>draws};
}
function fake(initial=data()){
 let state=structuredClone(initial),writes=0,queue=Promise.resolve();
 const auth={currentUser:{uid:'a'}},controls={fail:false,swap:false,retry:false};
 const db={collection:name=>{assert.equal(name,'profiles_v2');return {doc:id=>id};},runTransaction(fn){
  const task=queue.then(async()=>{let pending;const tx={get:async id=>{assert.equal(id,'a');if(controls.swap)auth.currentUser={uid:'b'};return{exists:true,data:()=>structuredClone(state)};},update:(id,p)=>{assert.equal(id,'a');assert.deepEqual(Object.keys(p),['storyStates']);pending=structuredClone(p);}};
   if(controls.retry){await fn(tx);pending=undefined;}
   const r=await fn(tx);if(controls.fail)throw Error('network');if(pending){state={...state,...pending};writes++;}return r;
  });queue=task.catch(()=>{});return task;
 }};
 return {db,auth,controls,state:()=>state,writes:()=>writes};
}
const execute=(api,f,id,at=now,uid='a')=>api.run({db:f.db,auth:f.auth,uid,attemptId:id,now:()=>at});
test('C5 is OFF and unimported; no account or RNG access on disabled path',async()=>{
 assert.equal(c5.enabled(),false);await assert.rejects(c5.run(),/breakthrough-disabled/);
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');assert.doesNotMatch(html,/personal-cultivation-breakthrough-c5\.js/);
});
test('C5 boundary success spends barrier only, preserves account and prior reading',()=>{
 const d=data(),before=structuredClone(d),r=plan(d,0),n=apply(d,r);
 assert.equal(r.receipt.success,true);assert.equal(r.receipt.loss,0);assert.equal(meta(n).progress.index,19);
 assert.equal(meta(n).progress.lifetime,meta(d).progress.lifetime);
 for(const key of ['level','exp','currency','inventory','honorV1'])assert.deepEqual(n[key],d[key]);
 assert.deepEqual(n.storyStates.__duduReadingP2B,d.storyStates.__duduReadingP2B);assert.deepEqual(n.storyStates.book,d.storyStates.book);assert.deepEqual(d,before);assert.equal(ledger(n).receipts.length,1);
});
test('C5 failure loses rounded 15% cost, records injury and preserves lifetime',()=>{
 const d=data(),r=plan(d),n=apply(d,r),loss=Math.ceil(engine.threshold(9)*.15);
 assert.equal(r.receipt.success,false);assert.equal(r.receipt.loss,loss);assert.equal(meta(n).progress.index,9);assert.equal(meta(n).progress.balance,meta(d).progress.balance-loss);assert.equal(meta(n).progress.lifetime,meta(d).progress.lifetime);
 assert.equal(c5.attemptFor(n,now).injured,true);assert.equal(c5.attemptFor(n,now).hpPenaltyPercent,10);assert.equal(c5.attemptFor(n,now).ready,false);
 assert.throws(()=>plan(n,99,now+1,'other'),/injury-active/);assert.equal(c5.attemptFor(n,now+c5.INJURY_MS).ready,true);
});
test('C5 seven failures at same barrier guarantee eighth, next barrier starts fresh',()=>{
 let d=data(),t=now;
 for(let i=1;i<=7;i++){const r=plan(d,99,t);assert.equal(r.receipt.ordinal,i);assert.equal(r.receipt.success,false);d=apply(d,r);t+=c5.INJURY_MS;}
 const v=c5.attemptFor(d,t);assert.equal(v.guaranteed,true);assert.equal(v.oddsPercent,100);
 const r=plan(d,99,t),n=apply(d,r);assert.equal(r.receipt.ordinal,8);assert.equal(r.receipt.success,true);assert.equal(meta(n).progress.failedAttempts,0);assert.equal(c5.attemptFor(n,t).ordinal,1);assert.equal(c5.attemptFor(n,t).guaranteed,false);
});
test('C5 identical committed request replays receipt regardless of roll, time or realm',()=>{
 const d=data(),r=plan(d,0),n=apply(d,r),retry=plan(n,99,now,r.receipt.id);
 assert.equal(retry.status,'already-applied');assert.equal(retry.patch,null);assert.deepEqual(retry.receipt,r.receipt);
});
test('C5 stale/future/ineligible requests cannot spend or start an attempt',()=>{
 const d=data();assert.throws(()=>plan(d,0,now,'future'),/stale-attempt/);
 assert.throws(()=>plan(data(20),0,now,'invalid'),/barrier-not-ready/);
 const exact=data(290),f=apply(exact,plan(exact));assert.equal(c5.attemptFor(f,now+c5.INJURY_MS).ready,false);
 assert.throws(()=>plan(f,0,now+c5.INJURY_MS,'invalid'),/barrier-not-ready/);
});
test('C5 eight boundaries only; completed Do Kiep cannot break through again',()=>{
 let d=data();for(let i=0;i<8;i++)d=apply(d,plan(d,0,now+i));
 assert.equal(meta(d).progress.complete,true);assert.equal(ledger(d).receipts.length,8);assert.equal(c5.attemptFor(d,now+8).ready,false);assert.throws(()=>plan(d,0,now+8,'ninth'),/barrier-not-ready/);
});
test('C5 bad history, missing success receipt, altered loss, clock and epoch are rejected',()=>{
 const d=apply(data(),plan(data()));const bad=structuredClone(d);ledger(bad).receipts[0].loss=0;assert.throws(()=>c5.attemptFor(bad,now),/invalid-breakthrough-history/);
 const deleted=structuredClone(d);delete deleted.storyStates[c5.META];assert.throws(()=>c5.attemptFor(deleted,now),/breakthrough-history-gap/);
 const epoch=structuredClone(d);ledger(epoch).epoch='unknown';assert.throws(()=>c5.attemptFor(epoch,now),/migration-required/);
 assert.throws(()=>c5.attemptFor(d,now-1),/clock-backwards/);
});
test('C5 reading projection preserves receipts and can earn during injury',()=>{
 const d=apply(data(),plan(data())),before=structuredClone(ledger(d)),ms=meta(d).cursorMs+60000;
 const result={status:'applied',newSlots:6,awardExp:2,storyStates:{...d.storyStates,__duduReadingP2B:{...d.storyStates.__duduReadingP2B,lifetimeObservedMs:ms}}};
 const r=c3.project({data:d,result,policy:engine.POLICY}),n={...d,storyStates:r.storyStates};
 assert.deepEqual(ledger(n),before);assert.equal(meta(n).progress.lifetime,meta(d).progress.lifetime+2);assert.equal(c5.attemptFor(n,now).injured,true);
});
test('C5 concurrent same attempt, callback retry and lost ACK yield one write',async()=>{
 const f=fake(),{api,draws}=enabledFixture(0),id=attempt(f.state());f.controls.retry=true;
 const results=await Promise.all([execute(api,f,id),execute(api,f,id)]);
 assert.deepEqual(results.map(r=>r.status),['applied','already-applied']);assert.equal(f.writes(),1);assert.equal(draws(),2);
 const retry=await execute(api,f,id,now+1);assert.equal(retry.status,'already-applied');assert.equal(f.writes(),1);assert.deepEqual(retry.receipt,results[0].receipt);
});
test('C5 rejected commit and UID switch cannot change state',async()=>{
 const f=fake(),{api}=enabledFixture(),id=attempt(f.state());f.controls.fail=true;await assert.rejects(execute(api,f,id),/network/);assert.deepEqual(f.state(),data());assert.equal(f.writes(),0);
 f.controls.fail=false;f.controls.swap=true;await assert.rejects(execute(api,f,id),/account-changed/);assert.equal(f.writes(),0);await assert.rejects(execute(api,f,id),/invalid-account/);
});
test('C5 rejects storyStates overflow and malformed request',()=>{
 const d=data();for(let i=0;Object.keys(d.storyStates).length<500;i++)d.storyStates['k'+i]={};
 assert.throws(()=>plan(d,0),/story-states-cap/);assert.throws(()=>c5.plan({data:data(),attemptId:'x',at:now,roll:100}),/invalid-breakthrough-request/);
});
