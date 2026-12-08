'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const honor=require('../js/personal-honor-c46.js'),c2=require('../js/cultivation-progression-c2-preview.js'),c3=require('../js/personal-cultivation-reading-c3.js'),c5=require('../js/personal-cultivation-breakthrough-c5.js'),c7=require('../js/personal-cultivation-honor-c7.js');
const at=Date.UTC(2026,11,8,7),uid='reader-a';
const profile=(units=0)=>({username:uid,level:999,exp:99999,currency:100,inventory:[{id:'keep'}],title:'Lữ Khách Trang Sách',readRewards:{a:true},honorV1:{version:1,earned:['read-one','legacy-id'],equipped:'reader',pinned:['read-one']},storyStates:{
 __duduReadingP2B:{version:1,policyId:'personal-reading-v1',expPerMinute:2,dailyMaxMinutes:180,lifetimeObservedMs:units*30000},
 [c3.META]:{version:1,formulaVersion:c3.FORMULA,epoch:c3.EPOCH,sourcePolicyId:'personal-reading-v1',originMs:0,cursorMs:units*30000,progress:{...c2.credit(c2.newState(),units)}}
}});
const cross=(data,t=at)=>{const r=c5.plan({data,attemptId:c5.attemptFor(data,t).attemptId,at:t,roll:0});return {...data,...r.patch};};
const input=data=>({uid,data,at});
const preview=data=>c7.preview(input(data));
function enabledFixture(){
 const f=path.join(__dirname,'../js/personal-cultivation-honor-c7.js'),s=fs.readFileSync(f,'utf8'),marker='const C7_ENABLED=false;';
 assert.equal(s.split(marker).length,2);
 const m={exports:{}};
 vm.runInThisContext('(function(require,module,exports){'+s.replace(marker,'const C7_ENABLED=true;')+'\n})',{filename:f})(createRequire(f),m,m.exports);
 return m.exports;
}
const fixture=enabledFixture();
const proofFor=d=>fixture.preview(input(d)).binding;
// A test-only verifier accepts one fixture-issued proof by identity, not raw
// caller claims. This is deliberately not a real trusted issuer.
function verifierFor(d){
 const proof=Object.freeze({opaque:'fixture-only'}),claims=proofFor(d);
 return {proof,planner:fixture.createPlanner({verifyAttestedState:async p=>p===proof?claims:null})};
}
test('C7 draft has 9 stable titles, 10 achievements, no collisions or tenth realm',()=>{
 const d=honor.C7_DRAFT;
 assert.equal(d.titles.length,9);assert.equal(d.entries.length,10);
 const a=d.entries.map(x=>x.achievement.id),t=d.titles.map(x=>x.id);
 assert.equal(new Set(a).size,10);assert.equal(new Set(t).size,9);
 assert.ok(t.every(id=>/^cult-realm-/.test(id)&&!honor.TITLES.some(x=>x.id===id)));
 assert.ok(a.every(id=>id.length<=64&&!honor.CATALOG.some(x=>x.id===id)));
 assert.ok(d.entries.every(x=>x.requirement.realmIndex<=9));
});
test('C7 remains disabled, not imported and legacy local discovery cannot grant it',async()=>{
 assert.equal(c7.enabled(),false);
 let called=false;const p=c7.createPlanner({verifyAttestedState:async()=>{called=true;}});
 await assert.rejects(p.plan({...input(profile(20)),proof:{}}),/cultivation-honor-disabled/);assert.equal(called,false);
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.doesNotMatch(h,/personal-cultivation-honor-c7\.js/);
 const d=profile(20);assert.equal(honor.discovered(d).some(x=>x.startsWith('cult-')),false);
 assert.equal(honor.titleUnlocked('cult-realm-luyen-khi',['cult-ach-realm-luyen-khi']),false);
 assert.ok(honor.view(d).titles.find(t=>t.id==='reader').unlocked);
});
test('C7 first genuine minor advancement not starter realm or raw account EXP',()=>{
 assert.deepEqual(preview(profile()).eligibleIds,[]);
 assert.deepEqual(preview(profile(20)).eligibleIds,['cult-ach-realm-luyen-khi']);
 assert.throws(()=>preview({...profile(),storyStates:{}}),/cultivation-not-initialized/);
});
test('C7 major achievement follows actual C5 committed crossing, not barrier readiness',()=>{
 const d=profile(290);assert.equal(preview(d).eligibleIds.length,1);
 const crossed=cross(d);assert.deepEqual(preview(crossed).eligibleIds,['cult-ach-realm-luyen-khi','cult-ach-realm-truc-co']);
 const forged=structuredClone(crossed);delete forged.storyStates[c5.META];
 assert.throws(()=>preview(forged),/breakthrough-history-gap/);
});
test('C7 all nine realms and actual terminal completion grant distinct eligibility only',()=>{
 let d=profile(30190);
 for(let i=0;i<8;i++)d=cross(d);
 assert.equal(c3.snapshot(d).complete,true);assert.equal(preview(d).eligibleIds.length,10);
 assert.ok(preview(d).eligibleIds.includes('cult-ach-do-kiep-complete'));
 let partial=profile(30190-2);
 for(let i=0;i<8;i++)partial=cross(partial);
 assert.equal(c3.snapshot(partial).complete,false);assert.equal(preview(partial).eligibleIds.length,9);
});
test('C7 attested fixture plans narrow Honor patch, preserves selection/pins/old IDs and all profile data',async()=>{
 const d=cross(profile(290)),before=structuredClone(d),{proof,planner}=verifierFor(d);
 const r=await planner.plan({...input(d),proof});
 assert.equal(r.status,'applied');assert.deepEqual(Object.keys(r.patch),['honorV1']);
 assert.deepEqual(r.newIds,['cult-ach-realm-luyen-khi','cult-ach-realm-truc-co']);
 assert.deepEqual(r.patch.honorV1.earned,['read-one','legacy-id',...r.newIds]);
 assert.equal(r.patch.honorV1.equipped,'reader');assert.deepEqual(r.patch.honorV1.pinned,['read-one']);
 assert.deepEqual(d,before);assert.ok(Object.isFrozen(r.patch.honorV1.earned));
 const n={...d,...r.patch};const retry=await planner.plan({...input(n),proof});
 assert.equal(retry.status,'already-applied');assert.deepEqual(retry.newIds,[]);assert.equal(retry.patch,null);
});
test('C7 missing/foreign/modified proof or wrong UID is rejected',async()=>{
 const d=profile(20),{proof,planner}=verifierFor(d);
 await assert.rejects(planner.plan(input(d)),/attestation-required/);
 await assert.rejects(planner.plan({...input(d),proof:{...proofFor(d)}}),/attestation-mismatch/);
 await assert.rejects(planner.plan({uid:'reader-b',data:{...d,username:'reader-b'},at,proof}),/attestation-mismatch/);
 await assert.rejects(planner.plan({uid:'reader-b',data:d,at,proof}),/profile-uid-mismatch/);
 await assert.rejects(planner.plan({...input(profile(42)),proof}),/attestation-mismatch/);
 assert.throws(()=>fixture.createPlanner(),/trusted-verifier-required/);
});
test('C7 binding excludes account EXP/title/Xu/gear but includes canonical lineage',()=>{
 const d=profile(20),a=preview(d).binding;
 assert.deepEqual(preview({...d,level:1,exp:0,currency:0,title:'Fake',inventory:[]}).binding,a);
 assert.notEqual(preview(profile(42)).binding.stateDigest,a.stateDigest);
 const wrong=structuredClone(d);wrong.storyStates[c3.META].cursorMs+=10000;
 assert.throws(()=>preview(wrong),/lineage-gap/);
});
test('C7 capacity and malformed old ledger fail closed, no eviction or downgrade',async()=>{
 const d=profile(20),{proof,planner}=verifierFor(d);
 d.honorV1.earned=Array.from({length:100},(_,i)=>'old-'+i);d.honorV1.pinned=[];
 await assert.rejects(planner.plan({...input(d),proof}),/honor-capacity/);
 d.honorV1.earned=['read-one'];d.honorV1.pinned=['unknown'];
 await assert.rejects(planner.plan({...input(d),proof}),/honor-migration-required/);
});
test('C7 rules and old Honor active catalog remain closed to proposed IDs',()=>{
 const rule=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
 for(const t of honor.C7_DRAFT.titles)assert.ok(!rule.includes("'"+t.id+"'"));
 for(const a of honor.C7_DRAFT.entries)assert.ok(!rule.includes("'"+a.achievement.id+"'"));
 assert.ok(honor.CATALOG.some(a=>a.id==='read-one'));assert.ok(honor.TITLES.some(t=>t.id==='reader-master'));
});
