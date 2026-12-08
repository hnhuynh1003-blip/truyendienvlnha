import {initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {onCall,HttpsError} from 'firebase-functions/v2/https';
import {characterCommand} from '../cloudflare/src/cultivation-character-command.mjs';

initializeApp();
export const cultivationCharacter=onCall({region:'asia-southeast1',enforceAppCheck:true,maxInstances:2},async request=>{
 if(!request.auth?.uid)throw new HttpsError('unauthenticated','Đăng nhập để mở nhân vật.');
 try{return await characterCommand(getFirestore(),request.auth.uid,request.data);}
 catch(e){
  if(e.message==='access-denied')throw new HttpsError('permission-denied','Tài khoản chưa có quyền.');
  throw new HttpsError('failed-precondition','Giao dịch chưa hoàn tất. Hãy kiểm tra trạng thái nhân vật.');
 }
});

import {onDocumentCreated} from 'firebase-functions/v2/firestore';
import {settleAcceptedReading} from '../cloudflare/src/settle-verified-reading-c8b.mjs';

export const cultivationVerifiedReading=onDocumentCreated({
 document:'profiles_v2/{uid}/verified_reading_inbox/{eventId}',
 region:'asia-southeast1',retry:true,maxInstances:2
},async event=>{
 const {uid,eventId}=event.params,row=event.data?.data();
 if(!row||row.uid!==uid||row.event_id!==eventId||!/^[a-f0-9]{64}$/.test(row.digest)||
    !Number.isSafeInteger(row.started_at)||!Number.isSafeInteger(row.ended_at)||
    row.ended_at<=row.started_at||row.ended_at-row.started_at>300000)return;
 // Eventarc supplies the protected document creation snapshot. The UID and
 // event ID must match its path before it can serve as the accepted window.
 const ledger={acceptedWindow:(owner,id)=>owner===uid&&id===eventId?row:null};
 try{
  await settleAcceptedReading({ledger,db:getFirestore(),uid,eventId});
 }catch(error){
  // Permanent denials are retained for audit. Infrastructure failures retry.
  if(!['reading-access-denied','reading-cutover-required','exact-active-slots-required','invalid-reading-window'].includes(error.reason||error.message))throw error;
  await event.data.ref.collection('settlement').doc('decision').set({status:'held',reason:error.reason||error.message});
 }
});
