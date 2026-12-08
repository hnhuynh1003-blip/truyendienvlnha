(() => {
 'use strict';
 let dialog;
 function open(hallOnly=false){
  const sync=window.DuduCanonicalProfileP4A3A2,ticket=sync?.capture();
  if(!ticket||sync.cultivationView()?.enrolled!==true)return;
  dialog?.close();
  const node=document.createElement('dialog'),body=document.createElement('section');
  dialog=node;node.style.cssText='max-width:min(34rem,94vw);max-height:85dvh;overflow:auto';
  const add=(tag,text,parent=body)=>{const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;};
  const close=add('button','Đóng',node);close.onclick=()=>node.close();
  node.append(body);document.body.append(node);node.showModal();
  const live=()=>node.open&&sync.current(ticket)&&sync.cultivationView()?.enrolled===true;
  const reset=()=>{if(node.open&&!sync.current(ticket))node.close();};
  window.addEventListener('dudu-cultivation-c4-changed',reset);
  node.addEventListener('close',()=>{window.removeEventListener('dudu-cultivation-c4-changed',reset);node.remove();},{once:true});
  const call=firebase.app().functions('asia-southeast1').httpsCallable('cultivationCharacter');
  const button=(label,fn)=>{const b=add('button',label);b.type='button';b.className='btn';b.onclick=fn;return b;};
  async function request(payload){
   if(!live())return;
   body.replaceChildren();add('p','Đang đồng bộ nhân vật…');
   try{
    const response=await call(payload);
    if(!live())return;
    if(payload.kind!=='view'){
     await sync.afterCommit(ticket);
     if(live())await request({kind:'view'});
     return;
    }
    const {stats,gear,breakthrough,battle,skills}=response.data;
    body.replaceChildren();
    if(hallOnly===true){
     add('h2','Sổ Vinh Danh · Tu Tiên');
     if(!response.data.honors.length)add('p','Chưa có thành tựu Tu Tiên.');
     for(const row of response.data.honors){
      add('h3',row.name);
      button(row.pinned?'Bỏ ghim':'Ghim',()=>request({kind:row.pinned?'unpin':'pin',itemId:row.id,requestId:crypto.randomUUID()}));
      if(row.title)button(row.equipped?'Đang dùng · '+row.title:'Dùng · '+row.title,()=>request({kind:'title',itemId:row.id,requestId:crypto.randomUUID()}));
     }
     return;
    }
    add('h2',stats.realm+' · tầng '+stats.stage);
    add('p','Lực chiến '+stats.power+' · HP '+stats.effectiveMaxHp+' · ATK '+stats.stats.atk+' · DEF '+stats.stats.def+' · SPD '+stats.stats.spd+' · QI '+stats.stats.qi);
    if(stats.injury.active)add('p','Nội thương đến '+new Date(stats.injury.untilMs).toLocaleTimeString('vi-VN'));
    const action=(label,data)=>button(label,()=>request({...data,requestId:crypto.randomUUID()}));
    if(breakthrough.ready)action('Đột Phá',{kind:'breakthrough',attemptId:breakthrough.attemptId});
    add('h3','Pháp Khí Các · '+gear.currency+' Xu');
    for(const item of gear.catalog){
     if(!item.open){add('p',item.name+' · Chưa mở ô');continue;}
     const kind=item.equipped?'remove':item.owned?'equip':'purchase';
     action(item.name+' · '+(item.equipped?'Tháo':item.owned?'Lắp':'Mua '+item.price+' Xu'),{kind,itemId:item.id});
    }
    add('h3','Phó bản');
    if(battle?.state==='ACTIVE'){
     add('p','Lượt '+battle.turn+' · HP '+battle.hp+' · Linh Lực '+battle.ll+' · HP địch '+battle.enemyHp);
     const labels={basic:'Đánh thường',guard:'Phòng thủ',retreat:'Rút lui',cleave:'Liệt Phong Trảm',ward:'Thạch Giáp Quyết',suppress:'Hàn Tuyền Chú'};
     for(const move of ['basic','guard',...skills,'retreat'])action(labels[move],{kind:'turn',action:move,revision:battle.revision,runId:battle.id});
    }else{
     if(battle)add('p',({WON:'Đã thắng',LOST:'Đã thua',RETREATED:'Đã rút lui'})[battle.state]||'Đã kết thúc');
     action('Vào phó bản',{kind:'enter'});
    }
   }catch{
    if(!live())return;
    body.replaceChildren();add('p','Chưa xác nhận được giao dịch.');
    button('Thử lại',()=>request(payload));button('Đọc lại nhân vật',()=>request({kind:'view'}));
   }
  }
  void request({kind:'view'});
 }
 window.addEventListener('dudu-cultivation-c4-changed',()=>{
  const link=document.getElementById('cultivation-honor-link');
  if(link)link.hidden=window.DuduCanonicalProfileP4A3A2?.cultivationView()?.enrolled!==true;
 });
 window.DuduCultivationActions=Object.freeze({open});
})();
