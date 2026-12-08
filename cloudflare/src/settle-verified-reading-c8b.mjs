// Private server consumer. Call after G1 commits; replay the event ID on lost ACK.
// The trusted enrollment document is provisioned only after a reviewed cutover.
import reading from '../../js/personal-reading-reward-p2b.js';
import cultivation from '../../js/personal-cultivation-reading-c3.js';

import honor from '../../js/personal-cultivation-honor-c7.js';

export async function settleAcceptedReading({ledger,db,uid,eventId,now=Date.now}){
 const row=ledger.acceptedWindow(uid,eventId);
 if(!row)throw Error('verified-window-missing');
 const profile=db.collection('profiles_v2').doc(uid);
 const enrollment=profile.collection('cultivation_authority').doc('current');
 const receipt=profile.collection('verified_reading_receipts').doc(eventId);
 const approval=db.collection('approved_accounts_v1').doc(uid);
 const at=now();
 return db.runTransaction(async tx=>{
  const [account,grant,access,old]=await Promise.all([profile,enrollment,approval,receipt].map(ref=>tx.get(ref)));
  if(!account.exists||!grant.exists||(access.exists&&access.data().enabled!==true))throw Error('reading-access-denied');
  const policy=grant.data(),data=account.data(),marker=data.storyStates?.__duduCultivationAuthority;
  if(policy.enabled!==true||policy.uid!==uid||policy.epoch!==row.progress_epoch||
     policy.formula!==cultivation.FORMULA||marker?.epoch!==policy.epoch||
     !Number.isSafeInteger(policy.startMs)||row.started_at<policy.startMs)throw Error('reading-cutover-required');
  if(old.exists){
   if(old.data().digest!==row.digest)throw Error('reading-receipt-conflict');
   return {status:'already-settled',awardExp:old.data().awardExp};
  }
  // Only complete, aligned windows prove the exact P2B slots. A partial
  // duration alone gives no location for the active seconds within a window.
  if(row.active_ms!==row.ended_at-row.started_at||row.started_at%reading.SLOT_MS||
     row.ended_at%reading.SLOT_MS)throw Error('exact-active-slots-required');
  const slots=Array.from({length:row.active_ms/reading.SLOT_MS},(_,i)=>row.started_at+i*reading.SLOT_MS);
  const result=reading.plan({data,policy:policy.reading,slots,nowMs:at});
  if(result.status==='applied'){
   const {currency,exp,level,storyStates}=cultivation.project({data,result,policy:policy.reading});
   const patch={currency,exp,level,storyStates};
   if(policy.honorPolicy===honor.POLICY)Object.assign(patch,honor.protectedGrant({uid,data:{...data,...patch},at}).patch);
   tx.update(profile,patch);
  }
  tx.set(receipt,{digest:row.digest,epoch:row.progress_epoch,awardExp:result.awardExp,newSlots:result.newSlots,settledAt:at});
  return {status:result.status,awardExp:result.awardExp};
 });
}
// The service identity that owns G1 is the only writer permitted for this inbox.
// No browser route. A relay retry checks the immutable digest before returning.
export async function relayAcceptedWindow({ledger,db,uid,eventId}){
 const window=ledger.acceptedWindow(uid,eventId);
 if(!window)throw Error('verified-window-missing');
 const ref=db.collection('profiles_v2').doc(uid).collection('verified_reading_inbox').doc(eventId);
 return db.runTransaction(async tx=>{
  const prior=await tx.get(ref);
  if(prior.exists){
   if(prior.data().digest!==window.digest)throw Error('reading-receipt-conflict');
   return 'already-relayed';
  }
  tx.set(ref,window);
  return 'relayed';
 });
}
