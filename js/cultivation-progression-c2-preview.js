'use strict';
/* C2 draft pure progression math; C3 projection remains release-gated. No network or writes. */
(function(root,factory){
 const commonjs=typeof module==='object'&&module.exports;
 const registry=commonjs?require('./cultivation-realm-registry-v1.js'):root?.DuduCultivationRealmsV1;
 if(!registry)throw Error('cultivation-registry-missing');
 const api=factory(registry);
 if(commonjs)module.exports=api;
 if(root)root.DuduCultivationProgressionC2Preview=api;
})(typeof window!=='undefined'?window:null,function factory(registry){
 'use strict';
 const BASE=Object.freeze([20,40,70,110,160,230,330,470,650]);
 const POLICY=Object.freeze({id:'personal-reading-v1',expPerMinute:2,dailyMaxMinutes:180});
 const integer=n=>Number.isSafeInteger(n)&&n>=0;
 const check=(ok,message)=>{if(!ok)throw new RangeError(message);};
 function threshold(index){
  check(integer(index)&&index<90,'invalid-stage');
  return 2*Math.ceil(BASE[Math.floor(index/10)]*(10+index%10)/20);
 }
 function sourceUnits(profile){
  check(profile&&typeof profile==='object'&&!Array.isArray(profile),'invalid-profile');
  const states=profile.storyStates;
  check(states===undefined||(states!==null&&typeof states==='object'&&!Array.isArray(states)),'invalid-story-states');
  const meta=states?.__duduReadingP2B;
  if(meta===undefined)return 0;
  check(meta&&meta.version===1&&meta.policyId===POLICY.id&&meta.expPerMinute===2&&meta.dailyMaxMinutes===180&&integer(meta.lifetimeObservedMs)&&meta.lifetimeObservedMs%10000===0,'incompatible-reading-lineage');
  return Math.floor(meta.lifetimeObservedMs/60000)*2;
 }
 function readingDelta(before,after){
  const a=sourceUnits(before),b=sourceUnits(after);
  check(b>=a,'reading-lineage-regressed');return b-a;
 }
 function validate(s){
  check(s&&integer(s.index)&&s.index<90&&integer(s.balance)&&integer(s.spent)&&integer(s.lifetime)&&integer(s.failedAttempts)&&s.failedAttempts<=7&&typeof s.complete==='boolean'&&s.balance+s.spent===s.lifetime&&(s.index%10===9&&s.index<89||s.failedAttempts===0)&&(!s.complete||s.index===89),'invalid-state');
  check(s.index%10===9||s.balance<threshold(s.index),'unsettled-minor-stage');
  check(s.index!==89||s.complete||s.balance<threshold(89),'unsettled-final-stage');
 }
 function newState(){return Object.freeze({index:0,balance:0,spent:0,lifetime:0,failedAttempts:0,complete:false});}
 function consume(s,cost){s.balance-=cost;s.spent+=cost;}
 function settle(s){
  while(!s.complete&&s.balance>=threshold(s.index)){
   if(s.index===89){consume(s,threshold(89));s.complete=true;break;}
   if(s.index%10===9)break;
   consume(s,threshold(s.index));s.index++;
  }
  validate(s);return Object.freeze(s);
 }
 function credit(state,units){
  validate(state);check(integer(units)&&Number.isSafeInteger(state.lifetime+units),'invalid-credit');
  return settle({...state,balance:state.balance+units,lifetime:state.lifetime+units});
 }
 function breakthrough(state,simulatedSuccess){
  validate(state);check(typeof simulatedSuccess==='boolean','explicit-preview-outcome-required');
  check(!state.complete&&state.index<89&&state.index%10===9&&state.balance>=threshold(state.index),'barrier-not-ready');
  const cost=threshold(state.index),s={...state};
  if(simulatedSuccess||s.failedAttempts===7){consume(s,cost);s.index++;s.failedAttempts=0;return Object.freeze({success:true,loss:0,state:settle(s)});}
  const loss=Math.ceil(cost*15/100);consume(s,loss);s.failedAttempts++;
  validate(s);return Object.freeze({success:false,loss,state:Object.freeze(s)});
 }
 function view(state){
  validate(state);const realm=registry.REALMS[Math.floor(state.index/10)],stage=state.index%10+1,required=threshold(state.index);
  return Object.freeze({...registry.describe(realm.id,stage),required,progress:state.complete?required:Math.min(state.balance,required),surplus:state.complete?state.balance:Math.max(0,state.balance-required),lifetime:state.lifetime,barrierReady:!state.complete&&state.index<89&&stage===10&&state.balance>=required,nextAttemptGuaranteed:state.failedAttempts===7,complete:state.complete});
 }
 function balanceTable(){
  let cumulative=0;
  return Object.freeze(registry.REALMS.map((realm,i)=>{let units=0;for(let stage=0;stage<10;stage++)units+=threshold(i*10+stage);cumulative+=units;return Object.freeze({realm:realm.name,units,cumulative,minutes:cumulative/2});}));
 }
 return Object.freeze({STATUS:'DESIGN_PREVIEW_NOT_APPROVED',POLICY,threshold,sourceUnits,readingDelta,newState,credit,breakthrough,view,balanceTable});
});
