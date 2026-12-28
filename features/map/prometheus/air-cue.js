import {astrid} from './events.js';

// groundVisual deliberately excludes all spells. Accept a separate, exact
// token here without making a preparing caster eligible for a melee duel.
export function airToken(s,map,actor){
  if(!s.enabled||!s.motion||s.planning||!astrid(actor))return;
  const visual=map.querySelector('.combat-token-group[data-token-id="'+CSS.escape(String(actor.id))+
    '"]:not(.movement-planning):not(.defeated) [data-icarus="ground"][data-preparing="1"]');
  const id=visual?.dataset.castingId;
  if(!id)return;
  const row=s.actions?.find(a=>a.id===id&&a.combatant_id===actor.id&&a.combat_id===s.fight.id&&
    a.player_visible===true&&a.action_type==='spell'&&a.slot_key==='primary'&&
    a.status==='planned'&&a.round_number<=s.fight.round_number&&a.source_data?.casting_spell===true);
  const d=row?.source_data;
  if(!row?.id||d.action_key!=='spell_cast'||d.magic_casting?.quick===true)return;
  // A binding takes precedence over translated labels. Older rows carry a
  // spell key or only the display name. Do not match other air spells.
  const key=d.magic_binding?.code;
  const name=String(d.spell_name||'').trim().normalize('NFC');
  if(!(key?key==='spell_luftvag':d.spell_key?d.spell_key==='luftvag':/^luftväg(?:\s*\(f\))?$/iu.test(name)))return;
  return visual;
}

// Track one spell across SVG refreshes, turn changes and round transitions.
// The visual clock never resolves or extends the actual spell.
export function airPreparation(){
  let current;
  function reset(){current=undefined;}
  function sample(s,items,now,cue){
    const hero=items.find(a=>a.airId);
    if(!hero)return reset();
    if(current?.id!==hero.airId||current.actor!==hero.id||current.fight!==s.fight.id)
      current={id:hero.airId,actor:hero.id,fight:s.fight.id,start:now};
    if(cue?.a?.id===hero.id||cue?.b?.id===hero.id||hero.gait?.weight||hero.moving||hero.incoming||
       hero.t||hero.windup||hero.brace||s.planning)return;
    hero.motion='air-path';
    hero.motionTime=Math.max(0,(now-current.start)/1000);
  }
  sample.reset=reset;
  return sample;
}
