'use strict';
/* C6 pure balance/encounter adapter, unimported. No real combat or writes. */
module.exports=(function factory(c3,c5,gear){
 'use strict';
 // Candidate calculation only. Never imported by production or used for grants.
 const POLICY='c6-draft-v1';
 const ELEMENTS=Object.freeze(['Kim','Mộc','Thủy','Hỏa','Thổ','Quang','Ám','Lôi']);
 const KEYS=Object.freeze(['hp','atk','def','spd','qi']);
 const nat=n=>Number.isSafeInteger(n)&&n>=0;
 const check=(ok,reason)=>{if(!ok)throw Object.assign(Error(reason),{reason});};
 const vector=(hp,atk,def,spd,qi)=>Object.freeze({hp,atk,def,spd,qi});
 const BONUS=Object.freeze({
  'g3-gear-sword':Object.freeze({element:'Mộc',stats:vector(0,8,0,1,0)}),
  'g3-gear-robe':Object.freeze({element:'Mộc',stats:vector(20,0,4,0,0)}),
  'g3-gear-jade':Object.freeze({element:'Mộc',stats:vector(0,3,0,0,8)}),
  'g3-gear-ring':Object.freeze({element:'Mộc',stats:vector(8,0,1,3,3)}),
  'g3-gear-necklace':Object.freeze({element:'Thủy',stats:vector(15,0,3,0,10)}),
  'g3-gear-bracelet':Object.freeze({element:'Lôi',stats:vector(0,5,1,5,0)})
 });
 // Piecewise diminishing returns per stage. Realm crossings add a bounded
 // bonus. Account level, EXP and Tu Vi surplus are not combat attributes.
 function baseFor(realmIndex,stage){
  check(Number.isSafeInteger(realmIndex)&&realmIndex>=1&&realmIndex<=9&&Number.isSafeInteger(stage)&&stage>=1&&stage<=10,'invalid-cultivation-stage');
  const i=(realmIndex-1)*10+stage-1;
  const growth=4*Math.min(i,30)+3*Math.min(Math.max(i-30,0),30)+2*Math.max(i-60,0)+12*(realmIndex-1);
  return vector(120+2*growth,24+growth,8+Math.floor(growth/2),10+Math.floor(growth/3),30+Math.floor(growth/2));
 }
 function resonance(elements){
  check(Array.isArray(elements)&&elements.length<=6&&elements.every(x=>ELEMENTS.includes(x)),'invalid-elements');
  const counts=Object.fromEntries(ELEMENTS.map(e=>[e,0]));
  for(const e of elements)counts[e]++;
  const active=ELEMENTS.filter(e=>counts[e]>=2).map(element=>Object.freeze({element,pieces:counts[element],tier:counts[element]>=4?4:2,percent:counts[element]>=4?10:5}));
  // 4-piece replaces, not stacks with 2-piece. Global resonance soft cap.
  return Object.freeze({active:Object.freeze(active),percent:Math.min(15,active.reduce((s,a)=>s+a.percent,0))});
 }
 function equipmentFor(data){
  const v=gear.snapshot(data);
  check(v&&v.catalog.every(p=>!p.inconsistent),'gear-ownership-invalid');
  const slots=[],seen=new Set(),sum=vector(0,0,0,0,0),total={...sum};
  for(const slot of v.slots){
   if(!slot.item)continue;
   const p=v.catalog.find(x=>x.id===slot.item.id);
   const effect=BONUS[p?.id];
   check(slot.open&&p?.owned&&p.equipped&&p.slot===slot.key&&effect&&!seen.has(p.id),'gear-equipment-invalid');
   seen.add(p.id);
   for(const k of KEYS)total[k]+=effect.stats[k];
   slots.push(Object.freeze({slot:slot.key,id:p.id,name:p.name,element:effect.element,stats:effect.stats}));
  }
  // Invalid equip pointer must fail rather than silently masquerade as empty.
  const claimed=Object.keys(data.storyStates?.[gear.META]?.equipped||{}).length;
  check(claimed===slots.length,'gear-equipment-invalid');
  return Object.freeze({slots:Object.freeze(slots),stats:Object.freeze(total)});
 }
 function project(data,at){
  const p=c3.snapshot(data);
  check(!!p,'cultivation-not-initialized');
  // C5 verifies receipt history, spent conservation, failures and injury.
  // It is a draft client lineage, not server-attested authority.
  const b=c5.attemptFor(data,at),base=baseFor(p.realmIndex,p.stage),equipment=equipmentFor(data),r=resonance(equipment.slots.map(x=>x.element));
  const total={};
  for(const k of KEYS){
   const subtotal=base[k]+equipment.stats[k];
   total[k]=subtotal+(['hp','atk','def'].includes(k)?Math.floor(subtotal*r.percent/100):0);
   check(nat(total[k])&&total[k]>0,'invalid-stat');
  }
  const stats=Object.freeze(total);
  // Power is for display only; no combat coefficient uses it.
  const power=Math.floor(stats.hp/5)+stats.atk*3+stats.def*3+stats.spd*2+stats.qi;
  const effectiveMaxHp=Math.max(1,Math.floor(stats.hp*(100-b.hpPenaltyPercent)/100));
  return Object.freeze({status:'DESIGN_PREVIEW_NOT_APPROVED',policy:POLICY,realm:p.realm,realmIndex:p.realmIndex,stage:p.stage,phase:p.phase,
   base,equipment,resonance:r,stats,power,injury:Object.freeze({active:b.injured,untilMs:b.injuryUntilMs,hpPenaltyPercent:b.hpPenaltyPercent}),
   effectiveMaxHp});
 }
 function prepareEncounter(data,at){
  const v=project(data,at);
  // Snapshot shape for a FUTURE reviewed real encounter. No mock owner,
  // existing run mutation, item grant or persistence.
  return Object.freeze({environment:'C6_PREVIEW_ONLY',policy:POLICY,realmIndex:v.realmIndex,stage:v.stage,
   capturedAt:at,character:Object.freeze({maxHp:v.effectiveMaxHp,maxLl:v.stats.qi,attack:v.stats.atk,defense:v.stats.def,speed:v.stats.spd}),
   equipmentIds:Object.freeze(v.equipment.slots.map(x=>x.id)),injury:v.injury});
 }
 return Object.freeze({POLICY,ELEMENTS,BONUS,baseFor,resonance,project,prepareEncounter});
})(require('./personal-cultivation-reading-c3.js'),require('./personal-cultivation-breakthrough-c5.js'),require('./personal-cultivation-gear-g3b.js'));
