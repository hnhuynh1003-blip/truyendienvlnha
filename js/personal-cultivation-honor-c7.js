'use strict';
/* C7: draft, Node-only attested-state planner. The trusted verifier is NOT
 * implemented or installed. No active catalog, runtime import, or grant. */
module.exports=(function factory(honor,c3,c5,hash){
 'use strict';
 // This is an unimported backend candidate; no Firestore writes.
 // Never flip this before a trusted issuer/verifier and protected ledger exist.
 const C7_ENABLED=false;
 const POLICY='cultivation-honor-draft-v1';
 const check=(ok,reason)=>{if(!ok)throw Object.assign(Error(reason),{reason});};
 const validUid=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
 const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const ids=xs=>Array.isArray(xs)&&new Set(xs).size===xs.length&&xs.every(x=>typeof x==='string'&&x.length>0&&x.length<=64);
 const draft=honor.C7_DRAFT,rows=draft.entries;
 function context({uid,data,at}={}){
  check(validUid(uid)&&plain(data),'invalid-account');
  if(Object.hasOwn(data,'username'))check(data.username===uid,'profile-uid-mismatch');
  const v=c3.snapshot(data);
  check(!!v,'cultivation-not-initialized');
  c5.attemptFor(data,at); // Validate ordered receipts, loss, history and clock.
  const m=data.storyStates[c3.META],p=m.progress;
  const receipts=data.storyStates[c5.META]?.receipts||[];
  // Whitelisted primitive fields in fixed order; never hash user-controlled
  // labels, title strings, level, EXP, inventory, power, or local profile.
  const canonical=[uid,POLICY,m.version,m.formulaVersion,m.epoch,m.sourcePolicyId,m.originMs,m.cursorMs,
   p.index,p.balance,p.spent,p.lifetime,p.failedAttempts,p.complete,
   receipts.map(r=>[r.id,r.boundary,r.ordinal,r.at,r.success,r.loss,r.injuryUntilMs,r.hpPenaltyPercent])];
  const binding=Object.freeze({uid,policy:POLICY,stateDigest:hash(JSON.stringify(canonical))});
  const eligible=rows.filter(({requirement:r})=>
   v.realmIndex>=r.realmIndex&&(v.realmIndex>r.realmIndex||v.stage>=r.stage)&&(!r.complete||v.complete));
  return {binding,eligible};
 }
 function preview(input){
  const {binding,eligible}=context(input);
  return Object.freeze({status:draft.status,binding,eligibleIds:Object.freeze(eligible.map(x=>x.achievement.id))});
 }
 function ledger(data){
  if(!Object.hasOwn(data,'honorV1'))return honor.norm(undefined);
  const h=data.honorV1;
  check(plain(h)&&h.version===honor.VERSION&&Object.keys(h).length===4&&ids(h.earned)&&ids(h.pinned)&&
   h.earned.length<=honor.MAX_EARNED&&h.pinned.length<=honor.MAX_PINNED&&h.pinned.every(id=>h.earned.includes(id))&&
   typeof h.equipped==='string'&&h.equipped.length>0&&h.equipped.length<=64,'honor-migration-required');
  // Preserve all old earned IDs and selected title, including unknown legacy
  // IDs; do not silently trim or normalize a persisted ledger.
  return h;
 }
 function earnedPatch(snapshot,eligible){
   const old=ledger(snapshot);
   const newIds=eligible.map(x=>x.achievement.id).filter(id=>!old.earned.includes(id));
   check(old.earned.length+newIds.length<=honor.MAX_EARNED,'honor-capacity');
   if(!newIds.length)return Object.freeze({status:'already-applied',newIds:Object.freeze([]),patch:null});
   const next=Object.freeze({version:old.version,earned:Object.freeze([...old.earned,...newIds]),
    equipped:old.equipped,pinned:Object.freeze([...old.pinned])});
   return Object.freeze({status:'applied',newIds:Object.freeze(newIds),patch:Object.freeze({honorV1:next})});
 }
 // Backend caller must load an enrolled, write-protected progression snapshot
 // inside the same transaction that commits this patch.
 function protectedGrant(input){
  const {eligible}=context(input);
  return earnedPatch(input.data,eligible);
 }
 function createPlanner({verifyAttestedState}={}){
  check(typeof verifyAttestedState==='function','trusted-verifier-required');
  async function plan({uid,data,at,proof}={}){
   check(C7_ENABLED,'cultivation-honor-disabled');
   check(proof!==null&&proof!==undefined,'attestation-required');
   // Detach the transaction input before asynchronous verification.
   const snapshot=structuredClone(data);
   const {binding,eligible}=context({uid,data:snapshot,at});
   const claims=await verifyAttestedState(proof);
   check(plain(claims)&&claims.uid===binding.uid&&claims.policy===binding.policy&&claims.stateDigest===binding.stateDigest,'attestation-mismatch');
   return earnedPatch(snapshot,eligible);

  }
  return Object.freeze({plan});
 }
 return Object.freeze({POLICY,preview,protectedGrant,createPlanner,enabled:()=>C7_ENABLED});
})(require('./personal-honor-c46.js'),require('./personal-cultivation-reading-c3.js'),require('./personal-cultivation-breakthrough-c5.js'),s=>require('node:crypto').createHash('sha256').update(s,'utf8').digest('hex'));
