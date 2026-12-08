import {randomInt} from 'node:crypto';
import items from '../../js/item-catalog-v2.js';
import hall from '../../js/personal-honor-c46.js';
import honor from '../../js/personal-cultivation-honor-c7.js';
import stats from '../../js/cultivation-character-stats-c6.js';
import gear from '../../js/personal-cultivation-gear-g3b.js';
import breakthrough from '../../js/personal-cultivation-breakthrough-c5.js';
import {battleFromSnapshot,applyAction} from '../../prototypes/tutien-combat-s/combat-core.mjs';

const idOK=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const requireState=(valid,message)=>{if(!valid)throw Error(message);};

// uid comes only from the verified callable context. Prices, targets and stats
// come from the transaction snapshot or the protected per-account policy.
export async function characterCommand(db,uid,input){
 if(!idOK(uid)||!input||!['view','purchase','equip','remove','breakthrough','enter','turn','pin','unpin','title'].includes(input.kind))
  throw Error('invalid-command');
 const {kind,requestId,itemId,attemptId,action,revision,runId}=input;
 if(kind!=='view'&&!idOK(requestId))throw Error('request-id-required');
 if(![itemId,attemptId,action,runId].every(v=>v===undefined||(typeof v==='string'&&v.length<=128))||
    (revision!==undefined&&(!Number.isSafeInteger(revision)||revision<0)))throw Error('invalid-command');
 const signature=JSON.stringify([kind,itemId,attemptId,action,revision,runId]);
 const profile=db.collection('profiles_v2').doc(uid);
 const grant=profile.collection('cultivation_authority').doc('current');
 const encounter=profile.collection('cultivation_authority').doc('active_run');
 const receipt=kind==='view'?null:profile.collection('cultivation_actions').doc(requestId);
 const at=Date.now(),roll=kind==='breakthrough'?randomInt(100):null;
 return db.runTransaction(async tx=>{
  const [account,policyDoc,access,run,prior]=await Promise.all([profile,grant,db.collection('approved_accounts_v1').doc(uid),encounter,receipt].map(r=>r?tx.get(r):null));
  requireState(account.exists&&policyDoc.exists&&(!access.exists||access.data().enabled===true),'access-denied');
  const policy=policyDoc.data(),data=account.data();
  requireState(policy.enabled===true&&policy.uid===uid&&policy.characterPolicy===stats.POLICY&&
   Number.isSafeInteger(policy.epoch)&&data.storyStates?.__duduCultivationAuthority?.epoch===policy.epoch,'character-disabled');
  if(prior?.exists){
   const old=prior.data();
   requireState(old.epoch===policy.epoch&&old.signature===signature,'request-id-reused');
   return old.result;
  }
  const current=run.exists&&run.data().epoch===policy.epoch?run.data().battle:null;
  const honorRows=policy.honorPolicy===honor.POLICY?hall.C7_DRAFT.entries.filter(row=>data.honorV1?.earned?.includes(row.achievement.id)):[];
  if(kind==='view')return {stats:stats.project(data,at),gear:gear.snapshot(data),breakthrough:breakthrough.attemptFor(data,at),honors:honorRows.map(row=>({id:row.achievement.id,name:row.achievement.name,title:row.title?.name||null,pinned:data.honorV1.pinned.includes(row.achievement.id),equipped:!!row.title&&data.honorV1.equipped===row.title.id})),battle:current,skills:current?run.data().skills:[]};
  let result;
  if(['purchase','equip','remove'].includes(kind)){
   const planned=gear.plan(data,{kind,itemId,now:at});
   if(planned.patch)tx.update(profile,planned.patch);
   result={status:planned.status};
  }else if(kind==='breakthrough'){
   const planned=breakthrough.plan({data,attemptId,at,roll});
   if(planned.patch){
    const patch={...planned.patch};
    if(policy.honorPolicy===honor.POLICY)Object.assign(patch,honor.protectedGrant({uid,data:{...data,...patch},at}).patch);
    tx.update(profile,patch);
   }
   result={status:planned.status,receipt:planned.receipt};
  }else if(['pin','unpin','title'].includes(kind)){
   const row=honorRows.find(r=>r.achievement.id===itemId),old=data.honorV1;
   requireState(row,'honor-not-earned');
   let {pinned,equipped}=old;
   if(kind==='title'){
    requireState(row.title,'title-unavailable');equipped=row.title.id;
   }else if(kind==='pin'&&!pinned.includes(itemId)){
    requireState(pinned.length<hall.MAX_PINNED,'pin-limit');pinned=[...pinned,itemId];
   }else if(kind==='unpin')pinned=pinned.filter(id=>id!==itemId);
   tx.update(profile,{honorV1:{...old,equipped,pinned}});
   result={status:'applied'};
  }else if(kind==='enter'){
   requireState(!current||current.state!=='ACTIVE','encounter-active');
   const config=policy.encounter,snapshot=stats.prepareEncounter(data,at);
   requireState(config?.version==='c8-combat-v1'&&Array.isArray(config.skills)&&Number.isSafeInteger(config.rewardXu)&&config.rewardXu>=0&&config.rewardXu<=1000000,'encounter-disabled');
   const index=(snapshot.realmIndex-1)*10+snapshot.stage-1;
   const skills=config.skills.filter(skill=>{
    const minimum=config.skillUnlockAt?.[skill];
    return ['cleave','ward','suppress'].includes(skill)&&Number.isInteger(minimum)&&minimum>=0&&minimum<=index;
   });
   const battle=battleFromSnapshot({id:requestId,rulesVersion:config.version,character:snapshot.character,enemy:config.enemy});
   const lootId=config.lootId||null,item=lootId?items.byId(lootId):null;
   requireState(!lootId||(item?.published===true&&item.scope==='COMMON'&&!item.archived&&!item.unique&&!item.maxOwned),'invalid-encounter-loot');
   if(lootId)requireState(Array.isArray(data.inventory)&&data.inventory.length<500,'inventory-full');
   tx.set(encounter,{lootId,epoch:policy.epoch,battle,skills,rewardXu:config.rewardXu,capturedAt:at});
   result={status:'entered',runId:requestId};
  }else{
   requireState(current&&current.id===runId&&current.state==='ACTIVE','encounter-inactive');
   requireState(['basic','guard','retreat'].includes(action)||(['ward','cleave','suppress'].includes(action)&&run.data().skills.includes(action)),'action-locked');
   const {battle}=applyAction(current,{action,expectedRevision:revision});
   const turn=battle.log.pop(); // Store each turn once in its immutable receipt.
   const day=new Date(at).toISOString().slice(0,10);
   const dayRef=profile.collection('cultivation_reward_days').doc(day);
   const firstWin=battle.state==='WON'&&!(await tx.get(dayRef)).exists;
   const reward=firstWin?run.data().rewardXu:0;
   if(firstWin)tx.set(dayRef,{epoch:policy.epoch,runId,at});
   if(reward){
    requireState(Number.isSafeInteger(data.currency)&&data.currency>=0&&data.currency+reward<=1000000000,'wallet-cap');
    tx.update(profile,{currency:data.currency+reward});
   }
   const lootId=firstWin?run.data().lootId:null;
   if(lootId){
    requireState(Array.isArray(data.inventory)&&data.inventory.length<500,'inventory-full');
    const item={...items.byId(lootId),instanceId:'dungeon-'+runId,obtainedFrom:{kind:'DUNGEON',runId}};
    tx.update(profile,{inventory:[item,...data.inventory]});
   }
   tx.update(encounter,{battle});
   result={status:battle.state,runId,revision:battle.revision,turn,lootId,rewardXu:reward};
  }
  tx.set(receipt,{epoch:policy.epoch,signature,result,createdAt:at});
  return result;
 });
}
