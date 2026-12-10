/* C3: prospective reading projection inside the existing P2B transaction.
 * Client honest-play; no independent reward issuer or Firestore write. */
(function(root,factory){
 const commonjs=typeof module==='object'&&module.exports;
 const api=factory(commonjs?require('./cultivation-progression-c2-preview.js'):root?.DuduCultivationProgressionC2Preview);
 if(commonjs)module.exports=api;
 if(root)root.DuduCultivationReadingC3=api;
})(typeof window!=='undefined'?window:null,function(engine){
 'use strict';
 const META='__duduCultivationT1',READ='__duduReadingP2B',FORMULA='c2-draft-v1',EPOCH='prospective-v1';
 const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const nat=x=>Number.isSafeInteger(x)&&x>=0;
 const check=(ok,reason)=>{if(!ok)throw Object.assign(Error(reason),{reason});};
 const units=ms=>Math.floor(ms/60000)*2;
 const validPolicy=p=>p&&p.id==='personal-reading-v1'&&p.expPerMinute===2&&p.dailyMaxMinutes===180;
 function source(data){
  check(engine&&obj(data),'cultivation-source-invalid');
  const states=data.storyStates;
  check(states===undefined||obj(states),'cultivation-source-invalid');
  if(!Object.hasOwn(states||{},READ))return 0;
  const m=states[READ];
  check(obj(m)&&m.version===1&&m.policyId==='personal-reading-v1'&&m.expPerMinute===2&&m.dailyMaxMinutes===180&&nat(m.lifetimeObservedMs)&&m.lifetimeObservedMs%10000===0,'cultivation-source-invalid');
  return m.lifetimeObservedMs;
 }
 function readState(data,ms){
  if(!Object.hasOwn(data.storyStates||{},META))return null;
  const old=data.storyStates[META];
  check(obj(old)&&old.version===1&&old.formulaVersion===FORMULA&&old.epoch===EPOCH&&old.sourcePolicyId==='personal-reading-v1'&&nat(old.originMs)&&old.originMs%10000===0&&nat(old.cursorMs)&&old.cursorMs%10000===0&&old.originMs<=old.cursorMs,'cultivation-migration-required');
  check(old.cursorMs===ms,'cultivation-lineage-gap');
  check(obj(old.progress)&&old.progress.lifetime===units(old.cursorMs)-units(old.originMs),'cultivation-state-invalid');
  const view=engine.view(old.progress);
  let minimumSpent=0;
  for(let i=0;i<old.progress.index;i++)minimumSpent+=engine.threshold(i);
  if(old.progress.complete)minimumSpent+=engine.threshold(89);
  check(old.progress.spent>=minimumSpent,'cultivation-state-invalid');
  return {old,view};
 }
 function project({data,result,policy}={}){
  check(engine&&validPolicy(policy),'cultivation-policy-required');
  check(obj(result)&&result.status==='applied'&&nat(result.newSlots)&&result.newSlots>=1&&result.newSlots<=60&&obj(result.storyStates),'cultivation-reading-result-invalid');
  const before=source(data),after=source({storyStates:result.storyStates});
  const delta=units(after)-units(before);
  check(after-before===result.newSlots*10000&&result.awardExp===delta&&delta>=0,'cultivation-reading-result-invalid');
  const existing=readState(data,before);
  const progress=engine.credit(existing?existing.old.progress:engine.newState(),delta);
  const metadata={version:1,formulaVersion:FORMULA,epoch:EPOCH,sourcePolicyId:policy.id,
   originMs:existing?existing.old.originMs:before,cursorMs:after,progress:{...progress}};
  const states={...result.storyStates,[META]:metadata};
  check(Object.keys(states).length<=500,'cultivation-story-states-cap');
  return {...result,storyStates:states};
 }
 function snapshot(data){
  if(!engine||!obj(data))return null;
  const existing=readState(data,source(data));
  return existing?existing.view:null;
 }
 return Object.freeze({META,FORMULA,EPOCH,project,snapshot});
});
