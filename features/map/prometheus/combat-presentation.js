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
  function draw(view,cue,items,wound){
    const target=view==='map'?map:camera;
    if(cue?.row?.action_type==='attack'&&cue.row.id)target.add(cue.row.id);
    for(const p of items)if(p.cue?.rowId&&p.cue.resolution)target.add(p.cue.rowId);
    if(wound?.id)wounds.add(wound.id);
  }
  function snapshot(){
    return {map:map.size,camera:camera.size,wounds:wounds.size,
      rolls:Object.entries(rolls).map(([phase,row])=>({phase,...row}))};
  }
  return {roll,draw,snapshot};
}
