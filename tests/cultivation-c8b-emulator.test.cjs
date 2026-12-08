const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');

test('private settlement and published ACL on demo Firestore', {skip:!process.env.C8B_EMULATOR},async()=>{
 const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
 const {relayAcceptedWindow,settleAcceptedReading}=await import('../cloudflare/src/settle-verified-reading-c8b.mjs');
 const env=await initializeTestEnvironment({projectId:'demo-dudu-c8b',firestore:{host:'127.0.0.1',port:8194,
  rules:readFileSync(path.resolve(__dirname,'../security/firestore-cultivation-candidate.rules'),'utf8')}});
 const uid='reader-a',doc='profiles_v2/'+uid,epoch=1,start=1800000000000;
 const policy={id:'personal-reading-v1',expPerMinute:2,dailyMaxMinutes:180};
 try{
  const client=env.authenticatedContext(uid).firestore().doc(doc);
  await assertFails(client.set({name:'new'})); // Unapproved new identity.
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore(),profile=db.doc(doc);
   await profile.set({name:'Fixture',currency:50,inventory:[],exp:0,level:1,storyStates:{}});

  });
  await client.update({'storyStates.bookmark':1});
  for(const k of ['__duduCultivationAuthority','__duduCultivationT1','__duduCultivationBreakthroughC5','__duduCultivationGearG3B'])
   await assertFails(client.update({['storyStates.'+k]:{version:1}}));
  await assertFails(env.authenticatedContext('reader-b').firestore().doc(doc).get());
  await assertFails(client.collection('verified_reading_receipts').doc('one').set({awardExp:2}));
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   const {enrollCultivation}=await import('../cloudflare/src/cultivation-enrollment.mjs');
   const enroll=()=>enrollCultivation(db,uid,()=>start);
   await assert.rejects(enroll(),/denied/);
   await db.doc('cultivation_releases/current').set({enableEnrollment:true,issuerVerified:true,legacyWritersMigrated:true,balanceApproved:true,
    epoch,formula:'c2-draft-v1',characterPolicy:'c6-draft-v1',reading:policy});
   assert.equal(await enroll(),'enrolled');
   assert.equal(await enroll(),'already-enrolled');
   const {fixture}=await import('../cloudflare/tests/fixtures/signed-reading-ledger.mjs');
   const evidence=fixture();
   evidence.setNow(start+60000);
   const event={...evidence.base(),uid,progressEpoch:epoch,startedAt:start,endedAt:start+60000,verifiedActiveMs:60000};
   const accepted=await evidence.ledger.ingestSignedEvidence(await evidence.sign(event));
   assert.equal(accepted.ok,true);
   const ledger=evidence.ledger;
   assert.equal(await relayAcceptedWindow({ledger,db,uid,eventId:event.eventId}),'relayed');
   assert.equal(await relayAcceptedWindow({ledger,db,uid,eventId:event.eventId}),'already-relayed');
   await assertFails(client.collection('verified_reading_inbox').doc(event.eventId).set({}));
   const settle=()=>settleAcceptedReading({ledger,db,uid,eventId:'read_event_1',now:()=>start+60000});
   const results=await Promise.all([settle(),settle()]);
   assert.deepEqual(results.map(r=>r.status).sort(),['already-settled','applied']);
   const data=(await db.doc(doc).get()).data();
   assert.equal(data.exp,2);assert.equal(data.currency,50);assert.equal(data.storyStates.__duduCultivationT1.progress.lifetime,2);
   assert.equal(data.storyStates.bookmark,1);
   await assert.rejects(settleAcceptedReading({ledger,db,uid:'reader-b',eventId:'read_event_1'}),/missing/);
   for(const patch of [{exp:3},{level:2},{currency:6},{inventory:[{id:'unverified'}]},{honorV1:{}}])await assertFails(client.update(patch));
   await assertFails(client.update({'storyStates.__duduReadingP2B':{}}));
   await assertFails(client.update({storyStates:{bookmark:2}}));
   await client.update({'storyStates.bookmark':2});
   const {characterCommand}=await import('../cloudflare/src/cultivation-character-command.mjs');
   const command=input=>characterCommand(db,uid,input);
   assert.equal((await command({kind:'view'})).battle,null);
   await db.doc(doc+'/cultivation_authority/current').update({characterPolicy:'c6-draft-v1',encounter:{
    version:'c8-combat-v1',skills:['cleave'],skillUnlockAt:{cleave:0},rewardXu:3,lootId:'f1',
    enemy:{id:'test-opponent',label:'Fixture',maxHp:1,attack:1,defense:0,intents:['basic']}}});
   const buy={kind:'purchase',requestId:'buy1',itemId:'g3-gear-sword'};
   await Promise.all([command(buy),command(buy)]);
   await command({kind:'equip',requestId:'equip1',itemId:'g3-gear-sword'});
   const view=await command({kind:'view'});
   assert.equal(view.gear.currency,30);
   assert.equal(view.gear.slots.find(s=>s.key==='weapon').item.id,'g3-gear-sword');
   await command({kind:'enter',requestId:'run1'});
   const resumed=await command({kind:'view'});
   assert.equal(resumed.battle.hp,view.stats.effectiveMaxHp);
   assert.equal(resumed.battle.character.attack,view.stats.stats.atk);
   await assert.rejects(command({kind:'turn',requestId:'bad',runId:'run1',revision:0,action:'ward'}),/locked/);
   const turn={kind:'turn',requestId:'action1',runId:'run1',revision:0,action:'cleave'};
   const [win,replay]=await Promise.all([command(turn),command(turn)]);
   assert.equal(win.status,'WON');assert.deepEqual(win,replay);
   assert.equal((await command({kind:'view'})).gear.currency,33);
   assert.equal((await db.doc(doc).get()).data().inventory.filter(i=>i.instanceId==='dungeon-run1').length,1);
   await command({kind:'remove',requestId:'remove1',itemId:'g3-gear-sword'});
   await db.doc(doc+'/cultivation_authority/current').update({honorPolicy:'cultivation-honor-draft-v1'});
   for(const offset of [60000,360000]){
    const begin=start+offset,end=begin+300000;
    evidence.setNow(end);
    const next={...evidence.base(),uid,progressEpoch:epoch,startedAt:begin,endedAt:end,verifiedActiveMs:300000};
    assert.equal((await ledger.ingestSignedEvidence(await evidence.sign(next))).ok,true);
    await settleAcceptedReading({ledger,db,uid,eventId:next.eventId,now:()=>end});
   }
   const badge=(await command({kind:'view'})).honors[0];
   assert.equal(badge.id,'cult-ach-realm-luyen-khi');
   await command({kind:'pin',requestId:'pin1',itemId:badge.id});
   await command({kind:'title',requestId:'title1',itemId:badge.id});
   const latest=(await db.doc(doc).get()).data();
   assert.equal(latest.honorV1.equipped,'cult-realm-luyen-khi');
   assert.deepEqual(latest.honorV1.pinned,[badge.id]);
   if(process.env.C8B_BROWSER)await require('./browser-cultivation-emulator.cjs')(command);
   await db.doc('approved_accounts_v1/'+uid).set({enabled:false});
   await assert.rejects(settle(),/access-denied/);
  });
  await assertFails(client.get());
 }finally{await env.cleanup();}
});
