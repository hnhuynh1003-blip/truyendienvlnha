'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const api=require('../js/cultivation-character-c4.js');
const ticket=()=>Object.freeze({});
const scope={signedIn:true,ready:true,sync:'synced',enabled:true};
function data(){return {level:12,exp:80,storyStates:{
 __duduReadingP2B:{version:1,policyId:'personal-reading-v1',expPerMinute:2,dailyMaxMinutes:180,lifetimeObservedMs:600000},
 __duduCultivationT1:{version:1,formulaVersion:'c2-draft-v1',epoch:'prospective-v1',sourcePolicyId:'personal-reading-v1',originMs:0,cursorMs:600000,progress:{index:1,balance:0,spent:20,lifetime:20,failedAttempts:0,complete:false}}
}};}
test('C4 projects only valid committed reading lineage, separate account EXP',()=>{
 const t=ticket(),s=api.create(),d=data();s.begin(t,d);
 const v=s.read(t,scope),copy=api.describe(v);
 assert.equal(v.status,'recorded');assert.equal(copy.realm,'Luyện Khí · Tầng 2 · Sơ kỳ');assert.equal(copy.account,'Cấp 12 · 80 EXP');assert.deepEqual(copy.meter,{value:0,max:22});
 d.storyStates.__duduCultivationT1.progress.index=90;d.exp=900;assert.deepEqual(api.describe(s.read(t,scope)),copy);
});
test('C4 guest, sandbox, auth pending and in-flight reconciliation have no progress or account',()=>{
 const s=api.create(),t=ticket();s.begin(t,data());
 for(const [patch,status] of [[{signedIn:false},'guest'],[{sandbox:true},'sandbox'],[{ready:false},'pending'],[{sync:'reading'},'syncing'],[{sync:'pending'},'syncing'],[{sync:'inactive'},'pending']]){
  const v=s.read(t,{...scope,...patch});assert.equal(v.status,status);assert.equal(v.account,null);assert.equal(api.describe(v).meter,null);
 }
});
test('C4 stale ticket, reset, and new UID cannot display prior progress',()=>{
 const s=api.create(),a=ticket(),b=ticket();s.begin(a,data());s.clear();assert.equal(s.publish(a,data()),false);assert.equal(s.read(a,scope).progress,null);
 s.begin(b,{level:1,exp:0,storyStates:{}});assert.equal(s.publish(a,data()),false);assert.equal(s.read(a,scope).progress,null);assert.equal(s.read(b,scope).status,'uninitialized');assert.equal(s.read(b,scope).account.level,1);
});
test('C4 no cloud-confirmed profile means no cached account data',()=>{
 const s=api.create(),t=ticket();s.begin(t,null);const v=s.read(t,scope);assert.equal(v.status,'unconfirmed');assert.equal(v.account,null);
 assert.equal(s.publish(t,data()),true);assert.equal(s.read(t,scope).status,'recorded');
});
test('C4 corrupt or incompatible progression is not mapped from level',()=>{
 const d=data(),s=api.create(),t=ticket();d.storyStates.__duduCultivationT1.cursorMs=0;d.level=999;
 s.begin(t,d);assert.equal(s.read(t,scope).status,'invalid');assert.equal(api.describe(s.read(t,scope)).meter,null);
});
test('C4 disabled gate preserves recorded values but never advertises accrual',()=>{
 const s=api.create(),t=ticket();s.begin(t,data());const v=api.describe(s.read(t,{...scope,enabled:false}));
 assert.match(v.hint,/đang khóa/);assert.deepEqual(v.meter,{value:0,max:22});
 s.begin(t,{level:999,exp:99999,storyStates:{}});assert.equal(api.describe(s.read(t,{...scope,enabled:false})).realm,'Tu luyện chưa mở');
});
test('C4 source path uses confirmed snapshots and lifecycle fences, not raw profile fallback',()=>{
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),a=fs.readFileSync(path.join(__dirname,'../js/auth-v2.js'),'utf8'),i=fs.readFileSync(path.join(__dirname,'../js/tutien-integ-t0.js'),'utf8');
 assert.match(h,/cultivationStore\?\.publish\(controller\.capture\(\),data\)/);
 assert.match(h,/cultivationStore\?\.clear\(\);cultivationStore=null;controller\.reset\(\)/);
 assert.match(a,/snapshot\.metadata\?\.fromCache===false&&snapshot\.metadata\?\.hasPendingWrites===false/);
 assert.match(i,/disposeCultivation\?\.\(\)/);assert.match(i,/removeEventListener\('dudu-cultivation-c4-changed',fn\)/);
});
