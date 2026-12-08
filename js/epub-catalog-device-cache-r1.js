// Device-only published catalog metadata. Never tokens, content, permissions or publish proof.
(function(root){
 'use strict';
 const TTL=6*60*60*1000,ID=/^[A-Za-z0-9][A-Za-z0-9_-]{3,120}$/,BOOK=/^epub-[a-f0-9]{32}$/,REV=/^r-[a-f0-9]{32}$/;
 const fail=()=>{throw Error('INVALID_DEVICE_CATALOG');};
 const text=(v,max)=>{if(typeof v!=='string'||v.length>max)fail();return v;};
 function project(books,r2){
  if(!Array.isArray(books)||books.length>5000)fail();const seen=new Set();
  return books.map(b=>{
   if(!b||!ID.test(b.id||'')||seen.has(b.id)||b._cloudV49!==true||!!b._r2V1!==r2||!Array.isArray(b.chapters)||!b.chapters.length||b.chapters.length>(r2?160:5000))fail();seen.add(b.id);
   if(r2&&(!BOOK.test(b.id)||!REV.test(b._r2Revision||'')))fail();
   const chapterIds=new Set(),chapters=b.chapters.map((c,i)=>{if(!ID.test(c?.id||'')||chapterIds.has(c.id)||!Number.isFinite(c.wordCount)||c.wordCount<0||c.wordCount>220000)fail();chapterIds.add(c.id);return {id:c.id,title:text(c.title,140),wordCount:c.wordCount,order:i};});
   const cover=typeof b.coverImage==='string'&&b.coverImage.length<32000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(b.coverImage)?b.coverImage:'';
   const result={id:b.id,title:text(b.title,140),author:text(b.author,140),desc:text(b.desc||'',3000),genre:text(b.genre||'',220),status:text(b.status||'',80),updatedAt:text(b.updatedAt||'',80),createdAt:text(b.createdAt||'',80),_cloudV49:true,coverImage:r2?'':cover,_ownerUidV49:r2?'':text(b._ownerUidV49||'',128),chapters};
   if(r2){if(b._r2CoverAssetId&&!ID.test(b._r2CoverAssetId))fail();Object.assign(result,{_r2V1:true,_r2Revision:b._r2Revision,_r2CoverAssetId:b._r2CoverAssetId||''});}return result;
  });
 }
 function inflate(books){return books.map(b=>({...b,introData:{title:'VĂN ÁN',code:'ARCHIVE',text:b.desc},characters:[],chapters:b.chapters.map(c=>({...c,content:null,characterIds:[],storyItemIds:[]}))}));}
 function pack(uid,scope,data,at){const record={schema:1,uid,scope,savedAt:at,v49:project(data.v49,false),r2:project(data.r2,true)};if(JSON.stringify(record).length>32*1024*1024)fail();return record;}
 function unpack(record,uid,scope,now){
  if(!record||record.schema!==1||record.uid!==uid||record.scope!==scope||!Number.isFinite(record.savedAt)||record.savedAt>now||now-record.savedAt>=TTL)return null;
  const clean=pack(uid,scope,record,record.savedAt);return {savedAt:clean.savedAt,v49:inflate(clean.v49),r2:inflate(clean.r2)};
 }
 function create({scope,indexedDB:factory=root?.indexedDB,now=Date.now,timeoutMs=1800}={}){
  if(typeof scope!=='string'||scope.length>512)fail();let dbPromise;
  const key=uid=>{if(typeof uid!=='string'||!uid||uid.length>128)fail();return JSON.stringify([scope,uid]);};
  function open(){if(!factory)return Promise.resolve(null);if(!dbPromise)dbPromise=new Promise(resolve=>{
   let settled=false;const finish=db=>{if(settled){db?.close();return;}settled=true;clearTimeout(timer);resolve(db);};
   const timer=setTimeout(()=>finish(null),timeoutMs);let request;try{request=factory.open('dudu-published-catalog-r1',2);}catch{finish(null);return;}
   request.onupgradeneeded=event=>{
    const db=request.result;
    if(event.oldVersion===0){db.createObjectStore('catalogs');return;}
    const store=request.transaction.objectStore('catalogs');
    const cursor=store.openCursor();
    cursor.onsuccess=()=>{
     const row=cursor.result;
     if(!row)return;
     if(typeof row.key==='string'){
      const record=row.value;
      for(const name of ['v49','r2']){
       try{
        const part=pack(record.uid,record.scope,{v49:[],r2:[],[name]:record[name]},record.savedAt);
        if(new Blob([JSON.stringify(part)]).size<=16*1024*1024)store.put(part,[row.key,name]);
       }catch{/* malformed source is fetched again after authorization */}
      }
      row.delete();
     }
     row.continue();
    };
   };
   request.onerror=()=>finish(null);request.onblocked=()=>finish(null);request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();dbPromise=null;};finish(db);};
  });return dbPromise;}
  async function operation(mode,fn,valid=()=>true){
   const db=await open();if(!db||!valid())return null;
   return new Promise(resolve=>{let tx,done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value);};const timer=setTimeout(()=>{try{tx?.abort();}catch{}finish(null);},timeoutMs);
    try{tx=db.transaction('catalogs',mode);const req=fn(tx.objectStore('catalogs'));let value;req.onsuccess=()=>{value=req.result;};req.onerror=()=>finish(null);tx.oncomplete=()=>finish(valid()?{value}:null);tx.onerror=tx.onabort=()=>finish(null);}catch{finish(null);}
   });
  }
  // Keep each backend independently replaceable, even if the other is offline.
  const sourceKey=(uid,name)=>[key(uid),name];
  async function readSource(uid,name,{valid=()=>true}={}){
   try{
    const hit=await operation('readonly',s=>s.get(sourceKey(uid,name)),valid);
    if(!hit||!valid())return null;
    const record=unpack(hit.value,uid,scope,now());
    return record?{books:record[name],savedAt:record.savedAt}:null;
   }catch{return null;}
  }
  async function writeSource(uid,name,books,{valid=()=>true}={}){
   try{
    const record=pack(uid,scope,{v49:[],r2:[],[name]:books},now());
    // Bound the total encoded metadata for both sources to 32 MiB per UID.
    if(new Blob([JSON.stringify(record)]).size>16*1024*1024)return false;
    return !!await operation('readwrite',s=>s.put(record,sourceKey(uid,name)),valid);
   }catch{return false;}
  }
  async function removeSource(uid,name){return operation('readwrite',s=>s.delete(sourceKey(uid,name)));}
  async function read(uid,options){
   const [v49,r2]=await Promise.all(['v49','r2'].map(n=>readSource(uid,n,options)));
   return v49&&r2?{v49:v49.books,r2:r2.books,savedAt:Math.min(v49.savedAt,r2.savedAt)}:null;
  }
  async function write(uid,data,options){
   return (await Promise.all(['v49','r2'].map(n=>writeSource(uid,n,data[n],options)))).every(Boolean);
  }
  async function remove(uid){
   await Promise.all(['v49','r2'].map(n=>removeSource(uid,n)));
   return !!await operation('readwrite',s=>s.delete(key(uid)));
  }
  return Object.freeze({read,write,remove,readSource,writeSource,removeSource,maxAgeMs:TTL});
 }
 const api={create,pack,unpack,maxAgeMs:TTL};if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.DuduEpubCatalogDeviceCacheR1=api;
})(typeof window!=='undefined'?window:null);
