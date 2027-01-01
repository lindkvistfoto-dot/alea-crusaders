import {matchesParry} from './events.js';
import {strikeId} from './second-impact.js';

// Both perspectives use the same public roll vocabulary. The director only
// receives actor references and a phase. The authoritative board owns effects.
const stages={attack:'attack',melee:'attack',ranged:'attack',shield:'defence',parry:'defence',
  durability:'defence',body:'body',damage:'damage',magic:'magic',antimagic:'defence'};
export function presentRoll(engine,kind,stage,node){
  const phase=Object.hasOwn(stages,kind)&&stages[kind];
  if(!phase||stage!=='result')return;
  engine?.measurement?.roll?.(phase,node);
}

// Local to a single measurement. No IDs, faces, player names or hidden
// results enter the report. A frame opportunity isn't screen capture.
export function presentationCounts(){
  const rolls={},map=new Set(),camera=new Set(),wounds=new Set();
  function roll(phase,node){
    const row=rolls[phase]??={results:0,frames:0};
    row.results++;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(document.hidden||!node?.isConnected||!node.getClientRects().length)return;
      if(node.checkVisibility&&!node.checkVisibility({opacityProperty:true,visibilityProperty:true}))return;
      row.frames++;
    }));
  }
  const defences=new Map(),history=new Set();
  let fight,viewer;
  function expectDefence(id,failed){
    let entry=defences.get(id);
    if(!entry)defences.set(id,entry={failed,map:{},camera:{}});
    return entry;
  }
  // Seed the current log when starting a measurement. Register each NEW
  // public decision before a GPU slot or a rig is required. Never count
  // a hidden row, an undecided defence or a withdrawn target.
  function battle(s,visible){
    if(!s?.fight)return;
    const seed=s.fight.id!==fight||s.viewer!==viewer;
    if(seed){
      history.clear();fight=s.fight.id;viewer=s.viewer;
    }
    const actors=s.actors||[];
    for(const row of s.actions||[]){
      const r=row.result;
      if(row.combat_id!==fight||row.round_number!==s.fight.round_number||
        !row.id||row.action_type!=='attack'||row.status!=='resolved'||row.player_visible!==true||
        !r?.resolution_id||!r.hit_resolved||r.awaiting_parry!==false||history.has(row.id))continue;
      const failed=r.parry_decision==='failed';
      if((!failed&&r.parry_decision!=='parried')||r.parry?.success!==!failed||
        !matchesParry(row,s.actions))continue;
      history.add(row.id);
      if(seed||!s.enabled||!s.motion||s.planning||!visible)continue;
      const a=actors.find(p=>p.id===row.combatant_id),b=actors.find(p=>p.id===row.target_combatant_id);
      if(a&&b&&visible(a)&&visible(b))expectDefence(row.id,failed).expected=true;
    }
  }
  function observe(view,cue,items,recovered){
    const b=items.find(p=>p.target&&(p.kind==='parry'||p.attemptedParry));
    if(!b?.shown)return;
    const a=items.find(p=>p.id===(cue?.row?.combatant_id||cue?.source)||
      p.cue?.source===p.id&&p.cue.target===b.id);
    if(!a?.shown)return;
    const id=strikeId(a,b,cue);
    if(!id)return;
    const seen=expectDefence(id,!!b.attemptedParry)[view],dt=b.t-b.beat;
    if(dt>=-.32&&dt<-.045&&!seen.contact)seen.raised=true;
    if(dt>=0&&dt<=.10&&!seen.contact){
      seen.contact=true;
      seen.ordered=!!seen.raised;
      seen.recovered=!!recovered;
    }
    if(dt>.10&&seen.ordered)seen.follow=true;
  }
  function defenceReport(failed){
    const counts=()=>({raised:0,contact:0,complete:0,recovered:0});
    const result={failed,total:0,map:counts(),camera:counts()};
    for(const entry of defences.values())if(entry.failed===failed){
      result.total++;
      for(const view of ['map','camera']){
        const seen=entry[view],row=result[view];
        if(seen.raised)row.raised++;
        if(seen.contact)row.contact++;
        if(seen.ordered)row.complete++;
        if(seen.recovered)row.recovered++;
      }
    }
    return result;
  }
  function draw(view,cue,items,wound,recovered){
    observe(view,cue,items,recovered);
    const target=view==='map'?map:camera;
    if(cue?.row?.action_type==='attack'&&cue.row.id)target.add(cue.row.id);
    for(const p of items)if(p.cue?.rowId&&p.cue.resolution)target.add(p.cue.rowId);
    if(wound?.id)wounds.add(wound.id);
  }
  function snapshot(){
    const parries=defences.size?[defenceReport(false),defenceReport(true)].filter(r=>r.total):undefined;
    let audit;
    if(parries){
      audit={both:0,expected:0,unseen:0,reverse:0,follow:0,natural:0};
      for(const {expected,map:a,camera:b} of defences.values()){
        if(expected)audit.expected++;
        if(!a.contact&&!b.contact&&!a.raised&&!b.raised)audit.unseen++;
        if(a.contact&&!a.ordered||b.contact&&!b.ordered)audit.reverse++;
        if(a.ordered&&b.ordered){
          audit.both++;
          if(a.follow&&b.follow)audit.follow++;
          if(!a.recovered&&!b.recovered)audit.natural++;
        }
      }
    }
    return {map:map.size,camera:camera.size,wounds:wounds.size,...(parries&&{parries,audit}),
      rolls:Object.entries(rolls).map(([phase,row])=>({phase,...row}))};
  }
  return {roll,draw,battle,snapshot};
}
