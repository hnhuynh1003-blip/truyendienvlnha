// Internal release operation. No callable or browser export. The rollout
// control document is provisioned only after Owner approval and writer migration.
export async function enrollCultivation(db,uid,now=Date.now){
 if(typeof uid!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(uid))throw Error('invalid-account');
 const profile=db.collection('profiles_v2').doc(uid);
 const grant=profile.collection('cultivation_authority').doc('current');
 const access=db.collection('approved_accounts_v1').doc(uid);
 const control=db.collection('cultivation_releases').doc('current');
 const startMs=Math.ceil(now()/10000)*10000;
 return db.runTransaction(async tx=>{
  const [current,policyDoc,approval,prior]=await Promise.all([profile,control,access,grant].map(r=>tx.get(r)));
  if(!current.exists||!policyDoc.exists||(approval.exists&&approval.data().enabled!==true))throw Error('enrollment-denied');
  const policy=policyDoc.data(),data=current.data(),states=data.storyStates||{};
  if(policy.enableEnrollment!==true||policy.legacyWritersMigrated!==true||policy.issuerVerified!==true||
     policy.balanceApproved!==true||policy.formula!=='c2-draft-v1'||policy.characterPolicy!=='c6-draft-v1'||
     !Number.isSafeInteger(policy.epoch)||policy.epoch<0||policy.reading?.id!=='personal-reading-v1'||
     policy.reading.expPerMinute!==2||policy.reading.dailyMaxMinutes!==180)throw Error('release-not-ready');
  if(prior.exists){
   const old=prior.data();
   if(old.uid!==uid||old.enabled!==true||old.epoch!==policy.epoch||states.__duduCultivationAuthority?.epoch!==old.epoch)
    throw Error('enrollment-review-required');
   return 'already-enrolled';
  }
  if(!states||typeof states!=='object'||Array.isArray(states)||Object.keys(states).length>=499||
     ['__duduCultivationAuthority','__duduCultivationT1','__duduCultivationBreakthroughC5','__duduCultivationGearG3B'].some(k=>Object.hasOwn(states,k)))
   throw Error('existing-lineage-review-required');
  const options={uid,enabled:true,epoch:policy.epoch,startMs,formula:policy.formula,characterPolicy:policy.characterPolicy,reading:policy.reading,
   honorPolicy:policy.honorPolicy||null,encounter:policy.encounter||null};
  const authority={epoch:policy.epoch,gearUnlockAt:policy.gearUnlockAt||{}};
  tx.set(grant,options);
  tx.update(profile,{'storyStates.__duduCultivationAuthority':authority});
  return 'enrolled';
 });
}
