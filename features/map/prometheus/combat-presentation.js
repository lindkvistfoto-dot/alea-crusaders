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
  const defences=new Map();
  function observe(view,cue,items,recovered){
    const b=items.find(p=>p.target&&(p.kind==='parry'||p.attemptedParry));
    if(!b?.shown)return;
    const a=items.find(p=>p.id===(cue?.row?.combatant_id||cue?.source)||
      p.cue?.source===p.id&&p.cue.target===b.id);
    if(!a?.shown)return;
    const id=strikeId(a,b,cue);
    if(!id)return;
    let entry=defences.get(id);
    if(!entry){
      entry={failed:!!b.attemptedParry,map:{},camera:{}};
      defences.set(id,entry);
    }
    const seen=entry[view],dt=b.t-b.beat;
    if(dt>=-.32&&dt<-.045)seen.raised=true;
    if(dt>=0&&dt<=.10)seen.contact=true;
    if(recovered)seen.recovered=true;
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
        if(seen.raised&&seen.contact)row.complete++;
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
    return {map:map.size,camera:camera.size,wounds:wounds.size,...(parries&&{parries}),
      rolls:Object.entries(rolls).map(([phase,row])=>({phase,...row}))};
  }
  return {roll,draw,snapshot};
}
