import {randomInt} from 'node:crypto';
import items from '../../js/item-catalog-v2.js';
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
 if(!idOK(uid)||!input||!['view','purchase','equip','remove','breakthrough','enter','turn'].includes(input.kind))
  throw Error('invalid-command');
 const {kind,requestId,itemId,attemptId,action,revision,runId}=input;
 if(kind!=='view'&&!idOK(requestId))throw Error('request-id-required');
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
  if(kind==='view')return {stats:stats.project(data,at),gear:gear.snapshot(data),breakthrough:breakthrough.attemptFor(data,at),battle:current,skills:current?run.data().skills:[]};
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
  }else if(kind==='enter'){
   requireState(!current||current.state!=='ACTIVE','encounter-active');
   const config=policy.encounter,snapshot=stats.prepareEncounter(data,at);
   requireState(config?.version==='c8-combat-v1'&&Array.isArray(config.skills)&&Number.isSafeInteger(config.rewardXu)&&config.rewardXu>=0&&config.rewardXu<=1000000,'encounter-disabled');
   const battle=battleFromSnapshot({id:requestId,rulesVersion:config.version,character:snapshot.character,enemy:config.enemy});
   const lootId=config.lootId||null,item=lootId?items.byId(lootId):null;
   requireState(!lootId||(item?.published===true&&item.scope==='COMMON'&&!item.archived&&!item.unique&&!item.maxOwned),'invalid-encounter-loot');
   if(lootId)requireState(Array.isArray(data.inventory)&&data.inventory.length<500,'inventory-full');
   tx.set(encounter,{lootId,epoch:policy.epoch,battle,skills:config.skills,rewardXu:config.rewardXu,capturedAt:at});
   result={status:'entered',runId:requestId};
  }else{
   requireState(current&&current.id===runId&&current.state==='ACTIVE','encounter-inactive');
   requireState(['basic','guard','retreat'].includes(action)||(['ward','cleave','suppress'].includes(action)&&run.data().skills.includes(action)),'action-locked');
   const {battle}=applyAction(current,{action,expectedRevision:revision});
   const turn=battle.log.pop(); // Store each turn once in its immutable receipt.
   const reward=battle.state==='WON'?run.data().rewardXu:0;
   if(reward){
    requireState(Number.isSafeInteger(data.currency)&&data.currency>=0&&data.currency+reward<=1000000000,'wallet-cap');
    tx.update(profile,{currency:data.currency+reward});
   }
   const lootId=battle.state==='WON'?run.data().lootId:null;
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
