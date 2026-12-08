'use strict';
/* C5 candidate transaction. Intentionally CommonJS-only and NOT imported by
 * index.html. Client transaction fixture, not a trusted issuer or release. */
module.exports=(function factory(engine,c3,randomInt,readingEnabled){
 'use strict';
 // Draft only. No browser import and no activation; server policy required.
 const C5_ENABLED=false;
 const META='__duduCultivationBreakthroughC5',POLICY='breakthrough-draft-v1';
 const ODDS=Object.freeze([70,65,60,55,50,45,40,35]);
 const INJURY_MS=300000,HP_PENALTY_PERCENT=10;
 const nat=n=>Number.isSafeInteger(n)&&n>=0;
 const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const check=(ok,reason)=>{if(!ok)throw Object.assign(Error(reason),{reason});};
 const safeTime=t=>nat(t)&&t>0&&t<=8640000000000000-INJURY_MS;
 const validUid=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
 const boundary=i=>nat(i)&&i>=9&&i<=79&&i%10===9;
 const ordinal=n=>nat(n)&&n>=1&&n<=8;
 const key=(meta,i,n)=>'c5:'+meta.epoch+':'+meta.originMs+':'+i+':'+n;
 const lossFor=i=>Math.ceil(engine.threshold(i)*15/100);
 function read(data){
  const view=c3.snapshot(data);
  check(!!view,'cultivation-not-initialized');
  const meta=data.storyStates[c3.META],s=meta.progress;
  const ledger=data.storyStates[META];
  const exists=Object.hasOwn(data.storyStates,META);
  check(!exists||(obj(ledger)&&ledger.version===1&&ledger.policy===POLICY&&ledger.epoch===meta.epoch&&ledger.originMs===meta.originMs&&Array.isArray(ledger.receipts)&&ledger.receipts.length<=64),'breakthrough-migration-required');
  const receipts=exists?ledger.receipts:[];
  let i=9,n=1,lastAt=0,injuryUntil=0,lossTotal=0;
  for(const r of receipts){
   check(obj(r)&&boundary(i)&&r.id===key(meta,i,n)&&r.boundary===i&&r.ordinal===n&&ordinal(n)&&typeof r.success==='boolean'&&safeTime(r.at)&&r.at>=lastAt&&r.at>=injuryUntil,'invalid-breakthrough-history');
   check(r.loss===(r.success?0:lossFor(i))&&(n!==8||r.success),'invalid-breakthrough-history');
   const until=r.success?0:r.at+INJURY_MS;
   check(r.injuryUntilMs===until&&r.hpPenaltyPercent===(r.success?0:HP_PENALTY_PERCENT),'invalid-breakthrough-history');
   lossTotal+=r.loss;lastAt=r.at;injuryUntil=until;
   if(r.success){i+=10;n=1;}else n++;
  }
  // Successful crossings and current failure count must exactly explain the
  // canonical C2 state; no synthetic jumps or deleted receipts.
  const expectedBoundary=Math.floor(s.index/10)*10+9;
  check(i===expectedBoundary&&s.failedAttempts===n-1,'breakthrough-history-gap');
  let minimumSpent=0;
  for(let k=0;k<s.index;k++)minimumSpent+=engine.threshold(k);
  if(s.complete)minimumSpent+=engine.threshold(89);
  check(s.spent===minimumSpent+lossTotal,'breakthrough-spend-mismatch');
  if(exists)check(ledger.lastAttemptAt===lastAt&&ledger.injuryUntilMs===injuryUntil,'invalid-breakthrough-history');
  return {meta,s,view,receipts,lastAt,injuryUntil};
 }
 function attemptFor(data,at){
  check(safeTime(at),'invalid-clock');
  const d=read(data);
  check(at>=d.lastAt,'clock-backwards');
  const ready=d.view.barrierReady&&at>=d.injuryUntil;
  const r=d.s.index,n=d.s.failedAttempts+1;
  return Object.freeze({ready,attemptId:ready?key(d.meta,r,n):null,
   epoch:d.meta.epoch,originMs:d.meta.originMs,boundary:boundary(r)?r:null,ordinal:boundary(r)?n:null,
   oddsPercent:boundary(r)?(n===8?100:ODDS[Math.floor(r/10)]):null,
   guaranteed:boundary(r)&&n===8,injuryUntilMs:d.injuryUntil,
   injured:at<d.injuryUntil,hpPenaltyPercent:at<d.injuryUntil?HP_PENALTY_PERCENT:0,
   lastReceipt:d.receipts.length?Object.freeze({...d.receipts.at(-1)}):null});
 }
 function plan({data,attemptId,at,roll}={}){
  check(safeTime(at)&&typeof attemptId==='string'&&attemptId.length<=128&&nat(roll)&&roll<100,'invalid-breakthrough-request');
  const d=read(data),old=d.receipts.find(r=>r.id===attemptId);
  // A committed receipt wins over any retry roll, even after moving realms.
  if(old)return Object.freeze({status:'already-applied',receipt:Object.freeze({...old}),patch:null});
  check(at>=d.lastAt,'clock-backwards');
  check(at>=d.injuryUntil,'injury-active');
  check(d.view.barrierReady,'barrier-not-ready');
  const i=d.s.index,n=d.s.failedAttempts+1;
  check(attemptId===key(d.meta,i,n),'stale-attempt');
  check(d.receipts.length<64,'receipt-cap');
  const outcome=engine.breakthrough(d.s,roll<ODDS[Math.floor(i/10)]);
  const receipt=Object.freeze({id:attemptId,boundary:i,ordinal:n,at,success:outcome.success,
   loss:outcome.loss,injuryUntilMs:outcome.success?0:at+INJURY_MS,hpPenaltyPercent:outcome.success?0:HP_PENALTY_PERCENT});
  const storyStates={...data.storyStates,[c3.META]:{...d.meta,progress:{...outcome.state}},
   [META]:{version:1,policy:POLICY,epoch:d.meta.epoch,originMs:d.meta.originMs,
   receipts:[...d.receipts,receipt],lastAttemptAt:at,injuryUntilMs:receipt.injuryUntilMs}};
  check(Object.keys(storyStates).length<=500,'cultivation-story-states-cap');
  // Recheck the final ledger before producing a transaction patch.
  read({...data,storyStates});
  return Object.freeze({status:'applied',receipt,patch:{storyStates}});
 }
 async function run({db,auth,uid,attemptId,now=()=>Date.now()}={}){
  check(C5_ENABLED&&readingEnabled(),'breakthrough-disabled');
  check(db?.runTransaction&&db?.collection&&validUid(uid)&&auth?.currentUser?.uid===uid,'invalid-account');
  const owner=auth.currentUser,ref=db.collection('profiles_v2').doc(uid),at=now();
  // Generated once outside the transaction callback: Firestore can retry it.
  // No caller-provided outcome/roll in run. This is not server attestation.
  const roll=randomInt(100);
  const current=()=>auth.currentUser===owner&&auth.currentUser?.uid===uid;
  const result=await db.runTransaction(async tx=>{
   check(current(),'account-changed');
   const snap=await tx.get(ref);check(current(),'account-changed');check(snap.exists,'profile-missing');
   const r=plan({data:snap.data(),attemptId,at,roll});
   if(r.patch)tx.update(ref,r.patch);
   return {status:r.status,receipt:r.receipt};
  });
  check(current(),'account-changed');
  return Object.freeze(result);
 }
 return Object.freeze({META,POLICY,ODDS,INJURY_MS,HP_PENALTY_PERCENT,attemptFor,plan,run,enabled:()=>C5_ENABLED&&readingEnabled()});
})(require('./cultivation-progression-c2-preview.js'),require('./personal-cultivation-reading-c3.js'),require('node:crypto').randomInt,()=>require('./personal-reading-reward-p2b.js').cultivationEnabled());
