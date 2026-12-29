import {village} from '../../features/map/prometheus/gaia-layout.js';

// A deterministic public set. No campaign, game session or stored settings.
const cast=[
  ['lyra','Lyra Gråväv',2,4],['astrid','Astrid Eldhjärta',4,3],
  ['evalin','Evalin Hugger från Caddo',5,4],['fire','Eldsalamander',3,4],
  ['a','Skelettvakt 1',1,4],['b','Skelettvakt 2',1,5],
  ['c','Skelettvakt 3',2,5],['d','Skelettvakt 4',3,3]
];
export const radius=83.6;
export const size=15*radius;
export function encounter(mobile=false){
  // Keep the entire six-actor party in frame throughout the 200% orbit.
  const actors=cast.map(([id,name_snapshot,q,r],i)=>{
    if(mobile&&(id==='astrid'||id==='evalin'))q=3;
    const cell=village.cells.find(p=>p.q===q&&p.r===r&&p.kind==='open');
    return {id,name_snapshot,q,r,x:radius*cell.x,y:radius*cell.z,current_kp:9,status:'active',
      source_type:i<3?'character':i===3?'npc':'monster',side:i<4?'heroes':'enemies',
      visible_to_players:true,state:i===3?{summon_template_key:'eldsalamander_frammanad',effect_grade:1}:{}};
  }).filter(({id})=>!mobile||id!=='fire'&&id!=='d');
  const fight={id:'trial',campaign_id:'isolated',active_actor_id:'lyra',round_number:4};
  const actions=[{id:'spell',combat_id:fight.id,combatant_id:'lyra',action_type:'spell',slot_key:'primary',
    player_visible:true,status:'planned',source_data:{action_key:'spell_cast',casting_spell:true,spell_name:'Eld'}}];
  const room={village:{...village,floor:true}};
  return {fight,actions,actors,room};
}

export function mount(map,{actors},zoom){
  const span=size/zoom;
  map.setAttribute('viewBox',zoom===1?'0 0 '+size+' '+size:
    [actors[0].x-span/2,actors[0].y-span/2,span,span].join(' '));
  const svg=(parent,name,attrs)=>{
    const node=map.ownerDocument.createElementNS(map.namespaceURI,name);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    parent.append(node);
    return node;
  };
  map.replaceChildren();
  for(const {x,z,kind} of village.cells){
    const points=Array.from({length:6},(_,i)=>[radius*(x+Math.sin(i*Math.PI/3)),radius*(z+Math.cos(i*Math.PI/3))].join(','));
    svg(map,'polygon',{class:'combat-hex '+kind,points:points.join(' ')});
  }
  for(const {id,x,y,side} of actors){
    const token=svg(map,'g',{class:'combat-token-group','data-token-id':id});
    // Feed the production inlay path with the same six-corner cells as combat.
    const tone=id==='lyra'?'turn':id==='fire'?'sapphire':side==='heroes'?'emerald':'ruby';
    const ring=svg(token,'g',{'data-living-marker':tone,'pointer-events':'none'});
    const corners=Array.from({length:6},(_,i)=>[x+radius*.95*Math.sin(i*Math.PI/3),y+radius*.95*Math.cos(i*Math.PI/3)].join(','));
    svg(ring,'polygon',{points:corners.join(' '),fill:'none','stroke-width':2,
      stroke:{turn:'#ffde87',sapphire:'#7ec9ff',ruby:'#ff795f',emerald:'#8cdda0'}[tone]});
    const body=svg(token,'g',{'data-icarus':'ground','data-size':radius,'data-x':x,'data-y':y,
      'data-preparing':id==='lyra'?1:0,'data-casting-id':id==='lyra'?'spell':''});
    const face=svg(body,'g',{'data-face':''});
    if(id==='fire')svg(svg(face,'g',{'data-fire-size':1}),'g',{'data-summon-pose':''});
    const color=side==='heroes'?'#9bdda4':'#ea8871';
    svg(face,'circle',{cx:x,cy:y,r:radius*.34,fill:'#291c15',stroke:color,'stroke-width':3});
    const label={lyra:'L',astrid:'A',evalin:'E',fire:'✦'}[id]||'♙';
    svg(face,'text',{x,y:y+11,'text-anchor':'middle',fill:color,'font-size':32}).textContent=label;
    const bar=svg(token,'g',{class:'combat-indicator-status'});
    svg(bar,'rect',{x:-17,y:-3,width:34,height:5,rx:2,fill:color,stroke:'#251a12'});
  }
}

// A fixed-time orbit keeps the camera path independent of frame rate.
export const yawAt=(elapsed,duration)=>Math.min(1,Math.max(0,elapsed/duration))*Math.PI*2;
const terrainTiers=['base','3d','max'];
const modes=['base3d','real3d','max3d'];
export const label=value=>({'2d':'2D',base:'BAS','3d':'3D',max:'MAX',base3d:'BAS',real3d:'3D',max3d:'MAX',off:'Av'})[value];
export function passes(plan,{terrain,quality,lens}={}){
  const one=(terrain,quality,lens)=>({terrain,quality,lens});
  if(plan==='flat'){
    const levels=['real3d','max3d'];
    return levels.flatMap(q=>levels.map(l=>one('2d',q,l)));
  }
  if(plan==='cross'){
    // Keep the 3D reference fixed and change exactly one setting in each test.
    return [one('3d','real3d','real3d'),one('3d','real3d','base3d'),one('3d','real3d','max3d'),
      one('base','real3d','real3d'),one('max','real3d','real3d'),
      one('3d','base3d','real3d'),one('3d','max3d','real3d')];
  }
  if(plan==='all'){
    // Keep the main scene alive for nine runs at a time. Reverse the lens
    // order on alternate rows to avoid reloading a lens across terrain changes.
    return modes.flatMap(q=>terrainTiers.flatMap((t,i)=>
      (i%2?[...modes].reverse():modes).map(l=>one(t,q,l))));
  }
  if((terrain!=='2d'&&!terrainTiers.includes(terrain))||!modes.includes(quality))throw Error('Okänd huvudvy');
  if(plan==='single'&&(lens==='off'||modes.includes(lens)))return [one(terrain,quality,lens)];
  if(plan==='pair'&&modes.includes(lens))return [one(terrain,quality,'off'),one(terrain,quality,lens)];
  throw Error('Okänt kameraprov');
}

export function assess(report,{dual,max,actors,duration,lens=max?'max3d':'real3d'}){
  const row=report.scene[0],camera=report.camera2;
  if(report.scene.length!==1||!row?.interval||row.actors!==actors||report.events.retry||
    report.events.fallback||report.events.stop||report.events.start||report.releases.room||
    report.events.flat||report.events.suspend||report.gaps?.pauses)return 'Ofullständig huvudvy';
  if(dual&&(!camera?.frames||!camera.profiles?.length||camera.profiles.some(p=>p.mode!==lens)))return 'Kamera 2 saknas eller bytte profil';
  if(!dual&&camera?.frames)return 'En extra kamera var aktiv';
  if(row.software||camera?.profiles.some(p=>p.software))return 'Mjukvarurendering';
  if(row.interval.count<60||!(row.fps>0)||row.interval.count*1000/row.fps<duration*.95)return 'För kort mätserie';
  if(row.fps>=57&&row.interval.p95<=18.5&&row.over50<=.01*row.interval.count)return 'Inom testgränserna';
  if(row.goal===30&&row.fps>=28.5&&row.interval.p95<=37&&row.over50<=.01*row.interval.count)return 'Inom BAS-målet';
  return 'Utanför testgränserna';
}

// No room goes to either renderer. The camera still projects the SVG hexes.
export function trialRoom(trial,terrain){
  return terrain==='2d'?undefined:trial.room;
}
