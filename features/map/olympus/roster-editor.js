import {button,choose,node} from './panels.js';
import {category,encounterProfile,sourceField} from './roster-model.js';

// Resolve only the requested campaign instance when the SL opens the editor.
// Keep the full combat runtime in its own document, including its validation.
export async function readActor(v,row){
  const {readEncounterSources}=await import('../adventure-encounter.js');
  const sources=await readEncounterSources(v.campaign,[row]);
  const source_type=category(row),source_id=row[sourceField(row)];
  if(!sources[source_type==='npc'?'npcs':'monsters'].has(source_id))throw Error('Figuren saknas i kampanjens register.');
  const actor={id:row.id,status:'active',source_type,source_id};
  const stats=encounterProfile(v,row,combatSourceStats(actor,sources));
  return {...actor,...stats,name_snapshot:stats.name_snapshot||row.name,
    state:{attributes:stats.attributes,attack_profile:stats.attack_profile,smi:stats.smi,sty:stats.sty}};
}

export function instanceForm(doc,actor,save,reset,cancel){
  const form=node(doc,'form');
  const alert=node(doc,'p');
  alert.setAttribute('role','alert');
  const profile=combatAttackProfile(actor);
  function group(parent,caption){
    const box=node(doc,'fieldset');
    box.append(node(doc,'legend',caption));parent.append(box);return box;
  }
  function field(parent,key,label,value,max,min=0,weapon=false){
    const wrapper=node(doc,'label',label),input=node(doc,'input');
    if(weapon)input.dataset.w=key;else input.name=key;
    if(max!=null){
      input.type='number';input.min=min;input.max=max;input.required=true;
    }else input.maxLength=100;
    input.value=value??'';
    wrapper.append(input);parent.append(wrapper);return input;
  }
  const main=group(form,'Figur i den här striden');
  field(main,'name','Namn',actor.name_snapshot).required=true;
  field(main,'current_kp','KP nu',actor.current_kp,9999,1);
  field(main,'max_kp','KP max',actor.max_kp,9999,1);
  field(main,'current_psy','PSY nu',actor.current_psy??0,9999);
  field(main,'max_psy','PSY max',actor.max_psy??0,9999);
  const move=field(main,'movement_max','Förflyttning',actor.movement_max,9999);
  const remaining=node(doc,'input');remaining.type='hidden';remaining.name='movement_remaining';form.append(remaining);
  const attrs=group(form,'Grundegenskaper');
  for(const key of ['STY','FYS','STO','SMI','INT','PSY','KAR'])
    field(attrs,'attr_'+key,key,combatBaseAttribute(actor,key)??actor.state.attributes?.[key]??10,100,1);
  const hands=[['none','I packningen'],['left','Vänster'],['right','Höger']];
  const weapons=node(doc,'div');
  function add(w={},index=-1){
    const box=group(weapons,'Vapen');box.className='combat-npc-edit-weapon';box.dataset.original=index;
    field(box,'name','Vapen',w.name,null,0,true).required=true;
    field(box,'fv','FV',w.fv??10,100,0,true);
    field(box,'damage','Skada',w.damage,null,0,true);
    field(box,'range','Räckvidd',w.range,null,0,true);
    const kind=choose(doc,[['melee','Närstrid'],['projectile','Projektil'],['thrown','Kastvapen']],
      w.weaponCategory||w.category||'melee',()=>{},'Vapentyp');
    if(!kind.value)kind.value='melee';
    kind.dataset.w='category';
    const hand=choose(doc,[...hands,['both','Två händer']],w.hand||'none',()=>{},'Vapenhand');
    hand.dataset.w='hand';
    box.append(kind,hand,button(doc,'Ta bort vapen',()=>box.remove()));
  }
  (profile.weapons||[]).forEach(add);
  form.append(weapons,button(doc,'+ Vapen',()=>add()));
  const shield=group(form,'Utrustning'),item=profile.shields?.[0];
  field(shield,'shield_name','Sköld',item?.name);
  field(shield,'shield_fv','FV',item?.fv??10,100);
  field(shield,'shield_bv','BV',item?.bv??0,999);
  const hand=choose(doc,hands,item?.hand||'none',()=>{},'Sköldhand');hand.name='shield_hand';
  const ambi=node(doc,'label','Ambidextriös'),check=node(doc,'input');
  check.type='checkbox';check.name='ambidextrous';check.checked=!!profile.ambidextrous;
  ambi.append(check);shield.append(hand,ambi);
  const submit=node(doc,'button','Spara för striden');submit.type='submit';
  form.append(alert,submit,button(doc,'Återställ från registret',reset),button(doc,'Avbryt',cancel));
  form.onsubmit=e=>{
    e.preventDefault();
    remaining.value=move.value;
    try{save(combatNpcEditParse(form,actor));}
    catch(error){alert.textContent=error.message;}
  };
  return form;
}
