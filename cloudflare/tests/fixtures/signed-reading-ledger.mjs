import {DatabaseSync} from 'node:sqlite';
import {G1VerifiedReadingLedger} from '../../src/verified-reading-ledger-g1.mjs';
export const START=1792000000000;
const SECRET='g1-test-private-service-signing-secret-44-characters';
export const textEncoder=new TextEncoder();
export function fixture(){
 const db=new DatabaseSync(':memory:');
 let now=START,insertFails=false;
 const sql={exec(query,...args){
  if(/^CREATE\s+(TABLE|INDEX)/i.test(query)){
   db.exec(query);return {toArray:()=>[]};
  }
  if(/^INSERT\s+INTO\s+g1_read_windows/i.test(query)&&insertFails)
   throw Error('simulated database failure');
  const stmt=db.prepare(query);
  if(/^SELECT/i.test(query))return {toArray:()=>stmt.all(...args)};
  stmt.run(...args);
  return {toArray:()=>[]};
 }};
 const transactionSync=fn=>{
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(err){db.exec('ROLLBACK');throw err;}
 };
 const ledger=new G1VerifiedReadingLedger({
  sql,transactionSync,secret:SECRET,now:()=>now
 });
 let seq=0;
 const base=()=>({
  version:1,eventId:'read_event_'+(++seq),
  proofId:'trusted_proof_'+seq,
  uid:'firebase_reader_A',storyId:'epub_001',chapterId:'chapter_001',
  contentRevision:'revision_r2_1',sourceMode:'EPUB_R2',
  progressEpoch:0,startedAt:START-90000,endedAt:START-30000,
  verifiedActiveMs:50000,evidenceSource:'STORY_READ_SERVICE'
 });
 async function sign(event,opts={}){
  const payload=opts.raw??JSON.stringify(event);
  const timestamp=String(opts.timestamp??now);
  const key=await crypto.subtle.importKey(
   'raw',textEncoder.encode(opts.secret??SECRET),
   {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=await crypto.subtle.sign('HMAC',key,
   textEncoder.encode(timestamp+'.'+payload));
  return {rawBytes:textEncoder.encode(payload),
   timestamp,signature:Buffer.from(sig).toString('hex')};
 }
 return {
  db,ledger,base,sign,setNow:n=>{now=n;},
  failInserts:yes=>{insertFails=yes;},
  count:()=>db.prepare('SELECT count(*) AS n FROM g1_read_windows').get().n,
  inspect:()=>db.prepare('SELECT uid,progress_epoch,active_ms FROM g1_read_windows').all()
 };
}

