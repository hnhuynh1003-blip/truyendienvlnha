'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const c2=require('../js/cultivation-progression-c2-preview.js'),c3=require('../js/personal-cultivation-reading-c3.js'),c5=require('../js/personal-cultivation-breakthrough-c5.js'),gear=require('../js/personal-cultivation-gear-g3b.js'),c6=require('../js/cultivation-character-stats-c6.js');
const at=Date.UTC(2026,11,8,6);
const profile=(units=0)=>({currency:1000,level:99,exp:9800,inventory:[],storyStates:{
 __duduReadingP2B:{version:1,policyId:'personal-reading-v1',expPerMinute:2,dailyMaxMinutes:180,lifetimeObservedMs:units*30000},
 [c3.META]:{version:1,formulaVersion:c3.FORMULA,epoch:c3.EPOCH,sourcePolicyId:'personal-reading-v1',originMs:0,cursorMs:units*30000,progress:{...c2.credit(c2.newState(),units)}}
}});
const patch=(d,r)=>({...d,...r.patch});
const buy=(d,id)=>patch(d,gear.plan(d,{kind:'purchase',itemId:'g3-gear-'+id,now:at}));
const equip=(d,id)=>patch(d,gear.plan(d,{kind:'equip',itemId:'g3-gear-'+id,now:at}));
const wear=(d,id)=>equip(buy(d,id),id);
const view=(d,now=at)=>c6.project(d,now);
const breakthrough=(d,roll,now=at)=>patch(d,c5.plan({data:d,attemptId:c5.attemptFor(d,now).attemptId,at:now,roll}));
test('C6 90 stages, nondecreasing five stats with diminishing stage growth',()=>{
 let prev;for(let r=1;r<=9;r++)for(let s=1;s<=10;s++){
  const v=c6.baseFor(r,s);assert.ok(Object.values(v).every(x=>Number.isSafeInteger(x)&&x>0));
  if(prev){for(const k of Object.keys(v))assert.ok(v[k]>=prev[k]);assert.ok(v.hp>prev.hp);}
  prev=v;
 }
 const delta=(r,s)=>c6.baseFor(r,s+1).hp-c6.baseFor(r,s).hp;
 assert.ok(delta(1,2)>delta(4,2)&&delta(4,2)>delta(7,2));
 assert.throws(()=>c6.baseFor(10,1),/invalid-cultivation-stage/);
});
test('C6 raw account level, EXP, currency and unequipped inventory never grant stats',()=>{
 const d=profile(),a=view(d);
 assert.deepEqual(a.stats,c6.baseFor(1,1));
 const b=view({...d,level:999,exp:999999,currency:0});assert.deepEqual(b.stats,a.stats);
 assert.deepEqual(view(buy(d,'sword')).stats,a.stats);
 assert.throws(()=>view({...d,storyStates:{}}),/cultivation-not-initialized/);
});
test('C6 actual C2 advancement and C5 successful crossing increase base stats',()=>{
 const a=view(profile()),b=view(profile(20));assert.equal(b.stage,2);assert.ok(b.stats.hp>a.stats.hp);
 const d=profile(290),before=view(d),after=view(breakthrough(d,0));assert.equal(after.realmIndex,2);assert.equal(after.stage,1);assert.ok(after.stats.atk>before.stats.atk);
});
test('C6 actual G3B purchase/equip receipt grants one catalog bonus, removal clears it',()=>{
 let d=wear(profile(),'sword'),v=view(d);
 assert.equal(v.equipment.slots.length,1);assert.equal(v.stats.atk,32);assert.equal(v.stats.spd,11);assert.equal(v.stats.hp,120);
 const again=gear.plan(d,{kind:'equip',itemId:'g3-gear-sword'});assert.equal(again.patch,null);
 d=patch(d,gear.plan(d,{kind:'remove',itemId:'g3-gear-sword'}));assert.deepEqual(view(d).stats,c6.baseFor(1,1));
});
test('C6 2/4 resonance replaces lower tier and caps stacking at 15%',()=>{
 let d=wear(wear(profile(),'sword'),'robe'),v=view(d);assert.equal(v.resonance.percent,5);assert.equal(v.stats.hp,147);
 d=wear(wear(d,'jade'),'ring');v=view(d);assert.equal(v.resonance.percent,10);assert.equal(v.resonance.active[0].tier,4);assert.equal(v.stats.hp,162);
 assert.equal(c6.resonance(['Kim','Kim','Mộc','Mộc','Lôi','Lôi']).percent,15);
 assert.equal(c6.resonance(['Kim','Kim','Kim','Kim','Kim']).percent,10);
 assert.equal(c6.ELEMENTS.length,8);assert.throws(()=>c6.resonance(['fake']),/invalid-elements/);
});
test('C6 duplicate/missing gear, forged metadata and locked slots fail closed',()=>{
 const d=wear(profile(),'sword'),item=d.inventory[0];
 assert.throws(()=>view({...d,inventory:[item,item]}),/gear-ownership-invalid/);
 assert.throws(()=>view({...d,inventory:[]}),/gear-ownership-invalid/);
 const forged=structuredClone(d);forged.inventory[0].rank='S';assert.throws(()=>view(forged),/gear-ownership-invalid/);
 assert.throws(()=>gear.plan(d,{kind:'purchase',itemId:'g3-gear-necklace'}),/chưa mở/);
 const locked=structuredClone(d);locked.storyStates[gear.META].equipped.necklace='g3-gear-necklace';assert.throws(()=>view(locked),/gear-ownership-invalid/);
});
test('C6 gear bonus uses catalog, not caller record attributes',()=>{
 const d=wear(profile(),'sword'),a=view(d);d.inventory[0].attack=999999;d.inventory[0].hp=999999;d.inventory[0].element='Lôi';
 assert.deepEqual(view(d).stats,a.stats);assert.equal(view(d).equipment.slots[0].element,'Mộc');
});
test('C6 injury changes effective encounter HP only; expiration restores HP, no loss of power',()=>{
 const d=breakthrough(profile(290),99),a=view(d),b=view(d,at+c5.INJURY_MS);
 assert.equal(a.injury.active,true);assert.equal(a.effectiveMaxHp,Math.floor(a.stats.hp*.9));assert.equal(b.effectiveMaxHp,b.stats.hp);assert.equal(a.power,b.power);assert.deepEqual(a.stats,b.stats);
 assert.equal(c6.prepareEncounter(d,at).character.maxHp,a.effectiveMaxHp);
});
test('C6 invalid C5 receipt or reading lineage cannot produce combat snapshot',()=>{
 const d=breakthrough(profile(290),0),bad=structuredClone(d);delete bad.storyStates[c5.META];
 assert.throws(()=>c6.prepareEncounter(bad,at),/breakthrough-history-gap/);
 d.storyStates[c3.META].cursorMs+=10000;assert.throws(()=>view(d),/lineage-gap/);
});
test('C6 immutable preview snapshot, no power multiplier or profile mutation',async()=>{
 const d=wear(profile(),'sword'),before=structuredClone(d),s=c6.prepareEncounter(d,at);
 assert.equal(s.environment,'C6_PREVIEW_ONLY');assert.ok(Object.isFrozen(s.character));assert.equal(Object.hasOwn(s.character,'power'),false);assert.deepEqual(d,before);
 const {damage}=await import('../prototypes/tutien-combat-s/combat-core.mjs');assert.equal(damage(s.character.attack,1,10),22);
 d.inventory=[];assert.equal(s.character.attack,32);
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.doesNotMatch(h,/cultivation-character-stats-c6\.js/);assert.match(h,/personal-cultivation-gear-g3b\.js\?v=c8-readonly-1/);
});
