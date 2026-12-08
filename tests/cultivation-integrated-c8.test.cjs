'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const c2=require('../js/cultivation-progression-c2-preview.js'),c3=require('../js/personal-cultivation-reading-c3.js'),c4=require('../js/cultivation-character-c4.js'),c5=require('../js/personal-cultivation-breakthrough-c5.js'),c6=require('../js/cultivation-character-stats-c6.js'),c7=require('../js/personal-cultivation-honor-c7.js'),c8=require('../js/cultivation-integrated-c8.js'),gear=require('../js/personal-cultivation-gear-g3b.js');
const start=Date.UTC(2026,11,8,1),at=start+3*3600000,policy=c2.POLICY,uid='reader-a';
const initial=()=>({username:uid,name:'Reader',level:1,exp:0,currency:100,inventory:[],title:'Lữ Khách Trang Sách',honorV1:{version:1,earned:['read-one'],equipped:'reader',pinned:['read-one']},storyStates:{book:{chapter:1}}});
function fixture(file,marker,replacement,override={}){
 const filename=path.join(__dirname,'../js',file),src=fs.readFileSync(filename,'utf8'),mod={exports:{}},req=createRequire(filename);
 assert.equal(src.split(marker).length,2);
 vm.runInThisContext('(function(require,module,exports){'+src.replace(marker,replacement)+'\n})',{filename})(id=>Object.hasOwn(override,id)?override[id]:req(id),mod,mod.exports);
 return mod.exports;
}
const p2b=fixture('personal-reading-reward-p2b.js','const CULTIVATION_C3_ENABLED=false;','const CULTIVATION_C3_ENABLED=true;');
const c5on=fixture('personal-cultivation-breakthrough-c5.js','const C5_ENABLED=false;','const C5_ENABLED=true;',{'node:crypto':{randomInt:()=>0},'./personal-reading-reward-p2b.js':p2b});
const c7on=fixture('personal-cultivation-honor-c7.js','const C7_ENABLED=false;','const C7_ENABLED=true;');
function dbFixture(){
 let data=initial(),writes=0,queue=Promise.resolve();const auth={currentUser:{uid}};
 const db={collection(name){assert.equal(name,'profiles_v2');return{doc(id){assert.equal(id,uid);return id;}};},runTransaction(fn){
  const task=queue.then(async()=>{let patch;const tx={get:async()=>({exists:true,data:()=>structuredClone(data)}),update:(id,p)=>{assert.equal(id,uid);patch=structuredClone(p);}};const r=await fn(tx);if(patch){data={...data,...patch};writes++;}return r;});queue=task.catch(()=>{});return task;
 }};
 return {db,auth,state:()=>structuredClone(data),writes:()=>writes};
}
const scope={signedIn:true,ready:true,sync:'synced',policy,now:at};
test('C8 end-to-end single profile: reading transaction, gear, breakthrough, combat reducer and Honor planner (isolated fixture)',async()=>{
 const f=dbFixture(),opts={db:f.db,auth:f.auth,uid,policy,now:()=>at};
 for(let offset=0;offset<870;offset+=60){
  const slots=Array.from({length:Math.min(60,870-offset)},(_,i)=>start+(offset+i)*10000);
  const r=await p2b.run({...opts,slots});assert.equal(r.status,'applied');
 }
 let d=f.state();assert.equal(c3.snapshot(d).lifetime,290);assert.equal(c3.snapshot(d).barrierReady,true);assert.equal(d.level,2);assert.equal(d.exp,190);assert.equal(d.currency,130);
 const oldWrites=f.writes(),duplicate=await p2b.run({...opts,slots:[start]});
 assert.equal(duplicate.status,'already-credited');assert.equal(f.writes(),oldWrites);
 const gearOpts={db:f.db,auth:f.auth,uid,isCurrent:()=>true,itemId:'g3-gear-sword',now:at};
 await gear.run({...gearOpts,kind:'purchase'});await gear.run({...gearOpts,kind:'purchase'});await gear.run({...gearOpts,kind:'equip'});
 d=f.state();assert.equal(d.currency,110);assert.equal(d.inventory.length,1);assert.equal(c6.project(d,at).equipment.slots.length,1);
 const id=c5.attemptFor(d,at).attemptId,bargs={db:f.db,auth:f.auth,uid,attemptId:id,now:()=>at};
 const b=await c5on.run(bargs),retry=await c5on.run(bargs);assert.equal(b.receipt.success,true);assert.equal(retry.status,'already-applied');assert.deepEqual(retry.receipt,b.receipt);
 d=f.state();assert.equal(c3.snapshot(d).realmIndex,2);assert.equal(c3.snapshot(d).lifetime,290);assert.equal(d.exp,190);assert.equal(d.currency,110);
 const t=Object.freeze({}),store=c8.create(),character=c4.create();store.begin(t,d);character.begin(t,d);
 assert.equal(store.read(t,scope).inventory.equipment,1);assert.equal(store.read(t,scope).journey.reading.seconds,8700);assert.equal(character.read(t,{...scope,enabled:true}).progress.realmIndex,2);
 const encounter=c6.prepareEncounter(d,at),combat=await import('../prototypes/tutien-combat-s/combat-core.mjs');
 // Explicitly synthetic battle; existing mock persistence never touched.
 const battle=combat.newBattle('c8-fixture');battle.character={...encounter.character};battle.hp=encounter.character.maxHp;battle.ll=encounter.character.maxLl;
 const action=combat.applyAction(battle,{action:'basic',expectedRevision:0},0);
 assert.equal(action.battle.log[0].dealt,combat.damage(encounter.character.attack,1,battle.enemy.defense));
 assert.equal(action.consumed,0);assert.deepEqual(f.state(),d);
 const preview=c7.preview({uid,data:d,at});assert.deepEqual(preview.eligibleIds,['cult-ach-realm-luyen-khi','cult-ach-realm-truc-co']);
 const proof={},planner=c7on.createPlanner({verifyAttestedState:async token=>token===proof?preview.binding:null});
 const grant=await planner.plan({uid,data:d,at,proof});assert.deepEqual(Object.keys(grant.patch),['honorV1']);assert.equal(grant.patch.honorV1.equipped,'reader');assert.deepEqual(grant.patch.honorV1.pinned,['read-one']);
 assert.deepEqual(f.state(),d);
 store.clear();character.clear();assert.equal(store.read(t,scope).ready,false);assert.equal(character.read(t,scope).progress,null);
});
test('C8 confirmed projection hides pending, wrong owner, sandbox and reset; UTC reading rollover',()=>{
 const d=initial(),t={},other={},s=c8.create();
 s.begin(t,d);d.currency=9999;assert.equal(s.read(t,scope).journey.coins,100);
 for(const [ticket,flags] of [[other,scope],[t,{...scope,sandbox:true}],[t,{...scope,sync:'reading'}],[t,{...scope,signedIn:false}],[t,{...scope,ready:false}]]){
  const v=s.read(ticket,flags);assert.equal(v.ready,false);assert.equal(v.gear,null);assert.equal(v.inventory.available,false);
 }
 s.clear();assert.equal(s.publish(t,d),false);s.begin(other,{...initial(),currency:5});
 assert.equal(s.read(t,scope).ready,false);assert.equal(s.read(other,{...scope,now:at+86400000}).journey.reading.seconds,0);assert.equal(s.read(other,scope).journey.coins,5);
});
test('C8 browser gear surface has no plan/run/mount; C3/C5/C7 gates unchanged',()=>{
 const code=fs.readFileSync(path.join(__dirname,'../js/personal-cultivation-gear-g3b.js'),'utf8'),window={};vm.runInNewContext(code,{window});
 const browser=window.DuduPersonalCultivationGearG3B;
 assert.equal(typeof browser.snapshot,'function');assert.equal(typeof browser.productFor,'function');
 for(const k of ['plan','run','mount'])assert.equal(browser[k],undefined);
 assert.equal(require('../js/personal-reading-reward-p2b.js').cultivationEnabled(),false);assert.equal(c5.enabled(),false);assert.equal(c7.enabled(),false);
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 for(const f of ['personal-cultivation-breakthrough-c5','cultivation-character-stats-c6','personal-cultivation-honor-c7'])assert.ok(!html.includes(f+'.js'));
});
