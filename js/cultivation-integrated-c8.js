/* C8: session-fenced confirmed profile projection only. No requests or writes. */
(function(root,factory){
 const cjs=typeof module==='object'&&module.exports;
 const api=factory(cjs?require('./reading-journey-g1.js'):root?.DuduReadingJourneyG1,
  cjs?require('./shared-inventory-g2.js'):root?.DuduSharedInventoryG2,
  cjs?require('./inventory-model-v42.js'):root?.DuduInventoryV42,
  cjs?require('./personal-cultivation-gear-g3b.js'):root?.DuduPersonalCultivationGearG3B);
 if(cjs)module.exports=api;
 if(root)root.DuduCultivationIntegratedC8=api;
})(typeof window!=='undefined'?window:null,function(journey,inventory,model,gear){
 'use strict';
 const unavailable=(sandbox=false)=>({ready:false,journey:{available:false,sandbox},inventory:{available:false,items:[]},gear:null});
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 function capture(data){
  if(!object(data))return null;
  // Keep only necessary display inputs; no chapter/NPC profile copy.
  const states={};
  for(const k of ['__duduReadingP2B',gear.META])
   if(Object.hasOwn(data.storyStates||{},k))states[k]=structuredClone(data.storyStates[k]);
  return structuredClone({level:data.level,exp:data.exp,currency:data.currency,
   inventory:Array.isArray(data.inventory)&&data.inventory.length<=1000?data.inventory:null,storyStates:states});
 }
 function create(){
  let owner=null,confirmed=null;
  function begin(ticket,data){owner=ticket||null;confirmed=owner?capture(data):null;}
  function publish(ticket,data){if(!owner||ticket!==owner)return false;confirmed=capture(data);return true;}
  function clear(){owner=null;confirmed=null;}
  function read(ticket,{sandbox=false,signedIn=false,ready=false,sync='inactive',policy,now=Date.now()}={}){
   if(sandbox||!signedIn||!ready||sync!=='synced'||!owner||ticket!==owner||!confirmed)return unavailable(sandbox);
   return {ready:true,journey:journey.summarize({ready:true,profile:confirmed,policy,now}),
    inventory:inventory.project({ready:true,inventory:confirmed.inventory,model}),gear:gear.snapshot(confirmed)};
  }
  return Object.freeze({begin,publish,clear,read});
 }
 function renderGear(doc,state){
  const host=doc.getElementById('cultivation-gear-g3');if(!host)return;
  const el=(tag,text)=>{const n=doc.createElement(tag);n.textContent=text;return n;};
  const v=state?.gear,head=el('p',v?'Kho pháp khí từ hồ sơ đã xác nhận.':'Chưa có hồ sơ pháp khí đã xác nhận.');
  head.setAttribute('role','status');
  const note=el('p','Chỉ xem · Chưa mở mua, lắp, tháo hoặc sử dụng trong chiến đấu.');
  const grid=doc.createElement('div');grid.className='dudu-c8-gear-grid';
  for(const [key,label,open] of gear.SLOTS){
   const s=v?.slots.find(x=>x.key===key),cell=doc.createElement('section');
   cell.append(el('strong',label),el('p',!open?'Chưa mở khóa':!v?'—':s?.item?.name||'Ô trống'));grid.append(cell);
  }
  const items=doc.createElement('ul');
  if(v)for(const p of v.catalog)items.append(el('li',p.name+' · '+(p.inconsistent?'Cần đối soát':p.equipped?'Đang lắp':p.owned?'Đã sở hữu':!p.open?'Chưa mở khóa':'Chưa sở hữu')));
  host.replaceChildren(head,note,grid,items);
 }
 return Object.freeze({create,unavailable,renderGear});
});
