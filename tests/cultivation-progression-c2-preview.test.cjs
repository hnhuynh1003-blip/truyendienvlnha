'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const registry=require('../js/cultivation-realm-registry-v1.js');
const api=require('../js/cultivation-progression-c2-preview.js');
const checks=function checks(api,assert,registry){
 const profile=(ms,exp=0,level=1)=>({exp,level,storyStates:{__duduReadingP2B:{version:1,policyId:api.POLICY.id,expPerMinute:2,dailyMaxMinutes:180,lifetimeObservedMs:ms}}});
 return [
 ['90 costs increase within each realm; entry costs increase across realms',()=>{assert(api.balanceTable().length===9);for(let i=0;i<90;i++){assert(api.threshold(i)>0);if(i%10)assert(api.threshold(i)>=api.threshold(i-1));else if(i)assert(api.threshold(i)>api.threshold(i-10));}assert(api.view(api.newState()).realmId===registry.REALMS[0].id);}],
 ['reading lineage excludes raw account EXP and level',()=>{assert(api.sourceUnits(profile(60000,999999,900))===2);assert(api.readingDelta(profile(50000,100,2),profile(60000,0,3))===2);assert(api.readingDelta(profile(60000,0),profile(60000,10000))===0);assert(api.sourceUnits({exp:100000,level:900})===0);}],
 ['invalid policy or regressed reading lineage rejected',()=>{let n=0;for(const f of [()=>api.sourceUnits({storyStates:{__duduReadingP2B:{version:2}}}),()=>api.readingDelta(profile(120000),profile(60000)),()=>api.sourceUnits(profile(50001))]){try{f()}catch{n++;}}assert(n===3);}],
 ['minor stage preserves remainder and lifetime',()=>{const init=api.newState(),s=api.credit(init,api.threshold(0)+2);assert(s.index===1&&s.balance===2&&s.spent===api.threshold(0)&&s.lifetime===s.spent+s.balance&&init.index===0);}],
 ['large credit cannot auto-cross major realm',()=>{const s=api.credit(api.newState(),100000);assert(s.index===9&&api.view(s).barrierReady&&!s.complete);}],
 ['seven losses and guaranteed eighth; lifetime unchanged',()=>{let s=api.credit(api.newState(),100000);const t=s.lifetime,cost=api.threshold(9);for(let i=0;i<7;i++){const r=api.breakthrough(s,false);assert(!r.success&&r.loss===Math.ceil(cost*0.15));s=r.state;assert(s.lifetime===t&&s.index===9&&s.failedAttempts===i+1);}assert(api.view(s).nextAttemptGuaranteed);const r=api.breakthrough(s,false);assert(r.success&&r.state.index>=10&&r.state.failedAttempts===0&&r.state.lifetime===t);}],
 ['invalid credit or ineligible breakthrough cannot mutate state',()=>{const s=api.newState();let n=0;for(const f of [()=>api.breakthrough(s,true),()=>api.credit(s,-1),()=>api.credit(s,1.5)]){try{f()}catch{n++;}}assert(n===3&&s.lifetime===0);}],
 ['8 manual boundaries, final completion and surplus preserved',()=>{let s=api.credit(api.newState(),api.balanceTable().at(-1).cumulative+2);for(let i=0;i<8;i++){assert(s.index===i*10+9);s=api.breakthrough(s,true).state;}const v=api.view(s);assert(s.index===89&&s.complete&&s.balance===2&&s.lifetime===s.spent+s.balance&&v.finalStage&&v.progress===v.required&&v.surplus===2);}],
 ['identical reading time adds zero; explicit prospective cursor',()=>{const before=profile(3600000);assert(api.readingDelta(before,before)===0);assert(api.credit(api.newState(),api.readingDelta(before,profile(3660000))).lifetime===2);}]
 ];
};
for(const [name,fn] of checks(api,assert.ok,registry))test('C2 preview: '+name,fn);
