// Expert, Magi s. 3–7. Keep strength separate from the cost of the whole cast.
export function total(data){
  return Math.max(1,Number(data.effect_grade)||1)+(data.range_eg??0)+(data.duration_eg??0);
}
function options(data){
  const reach=/^S\s*([x×*\/])\s*([1-9]\d*)\s*(ruta|rutor|km|kilometer)$/i.exec(data.range_text?.trim());
  const time=/^S\s*(?:[x×*]\s*1|\/\s*4)\s*(SR|minuter?|timmar|dygn|veckor)$/i.exec(data.duration_text?.trim());
  return {effect_grade:true,range_eg:!!reach,duration_eg:!!time&&!data.effect_duration_rounds};
}
export function valid(data,allocation){
  if(!allocation||data.item_magic||!data.spell_key||allocation.spell_key!==data.spell_key)return false;
  const allowed=options(data);
  return Object.keys(allowed).every(key=>Number.isSafeInteger(allocation[key])&&
    allocation[key]>=(key==='effect_grade'?1:0)&&(allowed[key]||!allocation[key]))&&Number.isSafeInteger(total(allocation));
}
export function measure(data,key){
  const time=key==='duration',raw=(time?data.duration_text:data.range_text)||'';
  if(time&&data.effect_duration_rounds)return data.effect_duration_rounds+' SR';
  const match=/^S\s*([x×*\/])\s*([1-9]\d*)\s*(ruta|rutor|km|kilometer|SR|minuter?|timmar|dygn|veckor)$/i.exec(raw.trim());
  if(!match||!(Number(data.spell_fv)>0))return raw;
  const [,op,factor,unit]=match;
  const base=op==='/'?data.spell_fv/factor:data.spell_fv*factor;
  const n=(/^rut/i.test(unit)?Math.floor(base):base)*(1+(data[key+'_eg']??0));
  return n.toLocaleString('sv-SE')+' '+unit;
}
function button(actor,action){
  const d=action.source_data;
  if(!actor||action.status!=='planned'||!d.spell_prepared||d.item_magic||
      !(combatCanManage()||globalThis.aleaPlayerTurns?.can(actor))||!combatIsActiveTurn(actor))return '';
  const allowed=options(d);
  if(!allowed.range_eg&&!allowed.duration_eg)return '';
  return '<button class="spell-split" type="button" onclick="aleaGrades.open()">Fördela EG · '+total(d)+'</button>';
}
const labels={effect_grade:'Styrka',range_eg:'Räckvidd',duration_eg:'Varaktighet'};
function open(){
  const actor=combatActiveActor(),action=combatChosenAction(actor);
  if(!action||!button(actor,action))return;
  const d=action.source_data,allowed=options(d);
  const draft={spell_key:d.spell_key,effect_grade:Number(d.effect_grade)||1,range_eg:d.range_eg??0,duration_eg:d.duration_eg??0};
  const spell=combatSpellOptions(actor).find(s=>combatSpellKey(s)===d.spell_key);
  if(!spell)return;
  const dialog=document.createElement('dialog');
  dialog.className='spell-allocation';
  dialog.setAttribute('aria-labelledby','spell-allocation-title');
  dialog.innerHTML='<h3 id="spell-allocation-title"></h3>'+Object.entries(labels).map(([key,label])=>
    '<div class="allocation-row" data-stat="'+key+'"><span>'+label+'<small></small></span>'+
    '<button aria-label="Minska '+label.toLowerCase()+'">−</button><b></b><button aria-label="Öka '+label.toLowerCase()+'">+</button></div>'
  ).join('')+'<output aria-live="polite"></output><footer><button>Avbryt</button><button>Tillämpa</button></footer>';
  dialog.querySelector('h3').textContent=d.spell_name+' · Fördela EG';
  const [cancel,apply]=dialog.querySelectorAll('footer button');
  function draw(){
    const next={...d,...draft},eg=total(next),check=combatMagicCastPreflight(actor,spell,eg);
    for(const row of dialog.querySelectorAll('.allocation-row')){
      const key=row.dataset.stat,min=key==='effect_grade'?1:0;
      const [less,more]=row.querySelectorAll('button');
      row.querySelector('b').textContent=draft[key];
      row.querySelector('small').textContent=key==='effect_grade'?'Grundeffekt':measure(next,key.split('_')[0])||'Fast';
      less.disabled=draft[key]<=min;
      more.disabled=!allowed[key]||!combatMagicCastPreflight(actor,spell,eg+1).valid;
      less.onclick=()=>{draft[key]--;draw()};
      more.onclick=()=>{draft[key]++;draw()};
    }
    dialog.querySelector('output').textContent='Totalt '+eg+' EG · CL '+Math.max(1,d.spell_fv+check.casting.cl_modifier)+' · '+eg+' PSY'+
      (check.valid?'':' · '+check.errors.join(' · '));
    apply.disabled=!check.valid||!valid(d,draft);
  }
  cancel.onclick=()=>dialog.close();
  apply.onclick=async()=>{
    const active=combatActiveActor(),current=active&&combatChosenAction(active);
    dialog.close();
    if(active?.id!==actor.id||current?.id!==action.id||current?.source_data?.spell_key!==draft.spell_key)return;
    await window.stepCombatSpellEffect(actor.id,0,draft);
  };
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  draw();
  dialog.showModal();
}
globalThis.aleaGrades={total,valid,measure,open,button};
