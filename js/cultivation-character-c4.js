/* C4: read-only confirmed profile projection. No requests, storage or rewards. */
(function(root,factory){
 const commonjs=typeof module==='object'&&module.exports;
 const api=factory(commonjs?require('./personal-cultivation-reading-c3.js'):root?.DuduCultivationReadingC3);
 if(commonjs)module.exports=api;
 if(root)root.DuduCultivationCharacterC4=api;
})(typeof window!=='undefined'?window:null,function factory(adapter){
 'use strict';
 const neutral=status=>Object.freeze({status,account:null,progress:null,enabled:false});
 const integer=(n,min=0)=>Number.isSafeInteger(n)&&n>=min;
 function summarize(data){
  if(!data||typeof data!=='object'||Array.isArray(data))return neutral('unconfirmed');
  if(!integer(data.level,1)||!integer(data.exp))return neutral('invalid');
  const account=Object.freeze({level:data.level,exp:data.exp});
  try{
   if(!adapter?.snapshot)return neutral('unavailable');
   const p=adapter.snapshot(data);
   return Object.freeze({enrolled:!!p&&Number.isSafeInteger(data.storyStates?.__duduCultivationAuthority?.epoch),status:p?'recorded':'uninitialized',account,progress:p?Object.freeze({...p}):null});
  }catch(_){return neutral('invalid');}
 }
 function create(){
  let owner=null,value=neutral('unconfirmed');
  function begin(ticket,data){owner=ticket||null;value=owner&&data?summarize(data):neutral('unconfirmed');}
  function publish(ticket,data){if(!owner||ticket!==owner)return false;value=summarize(data);return true;}
  function clear(){owner=null;value=neutral('unconfirmed');}
  function read(ticket,{sandbox=false,signedIn=false,ready=false,sync='inactive',enabled=false}={}){
   if(sandbox)return neutral('sandbox');
   if(!signedIn)return neutral('guest');
   if(!ready||!owner||ticket!==owner||sync==='inactive')return neutral('pending');
   if(sync!=='synced')return neutral('syncing');
   return Object.freeze({...value,enabled:value.enrolled===true||enabled===true});
  }
  return Object.freeze({begin,publish,clear,read});
 }
 const num=n=>n.toLocaleString('vi-VN');
 function describe(view){
  const v=view||neutral('unavailable'),p=v.progress,acct=v.account;
  const labels={sandbox:'Sandbox · tiến trình riêng',guest:'Đăng nhập để xem Tu Vi',pending:'Đang chờ hồ sơ',syncing:'Đang đồng bộ hồ sơ',unconfirmed:'Chưa có hồ sơ xác nhận từ máy chủ',invalid:'Tiến trình cần đối soát',unavailable:'Chưa đọc được tiến trình',uninitialized:v.enabled?'Chưa có tiến trình tu luyện':'Tu luyện chưa mở'};
  const hint={sandbox:'Không dùng dữ liệu tài khoản thật.',guest:'Đọc truyện công khai vẫn khả dụng.',pending:'Chưa hiển thị dữ liệu tài khoản.',syncing:'Chờ xác nhận hồ sơ; không cộng thưởng lại.',unconfirmed:'Chưa dùng dữ liệu lưu cục bộ.',invalid:'Không hiển thị số liệu chưa hợp lệ.',unavailable:'Chưa xác định được cảnh giới.',uninitialized:v.enabled?'Bắt đầu bằng thời gian đọc hợp lệ.':'Chưa kích hoạt tích lũy Tu Vi.'};
  if(v.status!=='recorded'||!p)return {realm:labels[v.status]||labels.unavailable,amount:'',hint:hint[v.status]||hint.unavailable,account:acct?'Cấp '+num(acct.level)+' · '+num(acct.exp)+' EXP':'',meter:null};
  const remaining=Math.max(0,p.required-p.progress);
  const message=!v.enabled?'Tu Vi đã ghi nhận · Tích lũy đang khóa.':p.complete?'Đã hoàn thành Độ Kiếp.':p.barrierReady?(v.enrolled?'Đủ Tu Vi · Kiểm tra cửa ải Đột Phá.':'Đủ Tu Vi · Đột phá chưa mở.'):'Còn '+num(Math.ceil(remaining/2))+' phút đọc hợp lệ'+(p.stage===10?' để đủ điều kiện.':' để tiến tầng.');
  return {realm:p.label,amount:'Tu Vi '+num(p.progress)+' / '+num(p.required),hint:message+(p.surplus?' · Dư '+num(p.surplus):''),account:acct?'Cấp '+num(acct.level)+' · '+num(acct.exp)+' EXP':'',meter:{value:p.progress,max:p.required}};
 }
 function fillMeter(node,meter){
  node.hidden=!meter;
  if(meter){node.max=meter.max;node.value=meter.value;}
  else{node.max=1;node.value=0;}
 }
 function renderPhone(doc,view){
  const panel=doc.getElementById('cultivation-character-c4');
  if(!panel)return;
  const d=describe(view),set=(name,text)=>{const n=panel.querySelector('[data-c4-'+name+']');if(n)n.textContent=text;};
  panel.dataset.c4Source=view?.status||'unavailable';
  set('realm',d.realm);set('account',d.account);set('amount',d.amount);set('hint',d.hint);
  const meter=panel.querySelector('progress');if(meter)fillMeter(meter,d.meter);
  const action=panel.querySelector('button');if(action)action.disabled=!view?.account;
 }
 function mountFrame(doc,{read,subscribe,openCharacter}={}){
  if(typeof read!=='function'||typeof subscribe!=='function')throw Error('c4-frame-adapters-required');
  if(read()?.status==='sandbox')return ()=>{};
  const oldRealm=doc.getElementById('realm-view'),oldText=doc.getElementById('cultivation-text'),oldBar=doc.getElementById('cultivation-bar');
  if(!oldRealm||!oldText||!oldBar)throw Error('c4-frame-nodes-missing');
  const create=(tag,id)=>{const n=doc.createElement(tag);n.id=id;return n;};
  const realm=create('p','c4-character-realm'),text=create('span','c4-character-amount'),bar=create('progress','c4-character-bar');
  bar.setAttribute('aria-label','Tiến trình Tu Vi đã ghi nhận');
  oldRealm.hidden=oldText.hidden=oldBar.hidden=true;
  oldRealm.after(realm);oldText.after(text);oldBar.after(bar);
  const button=doc.getElementById('breakthrough'),home=doc.getElementById('home-screen');
  const liveAction=create('button','c8-character-action');
  liveAction.type='button';liveAction.hidden=true;
  liveAction.onclick=()=>{if(read()?.enrolled===true)openCharacter?.();};
  button?.after(liveAction);
  function paint(){
   const view=read(),d=describe(view);
   realm.textContent=d.realm;
   text.textContent=[d.account,d.amount,d.hint].filter(Boolean).join(' · ');
   fillMeter(bar,d.meter);
   liveAction.hidden=view?.enrolled!==true||typeof openCharacter!=='function';
   liveAction.textContent=view?.progress?.barrierReady?'Đột Phá':'Nhân vật và phó bản';
   if(button)button.hidden=!liveAction.hidden;
   if(home)home.dataset.c4Source=view?.status||'unavailable';
   if(button){button.disabled=true;button.title=view?.progress?.barrierReady?'Đủ Tu Vi; cơ chế đột phá chưa mở.':'Đột phá chưa triển khai';}
  }
  paint();
  const unsub=subscribe(paint);
  return ()=>{if(typeof unsub==='function')unsub();liveAction.remove();realm.remove();text.remove();bar.remove();};
 }
 return Object.freeze({neutral,create,describe,renderPhone,mountFrame});
});
