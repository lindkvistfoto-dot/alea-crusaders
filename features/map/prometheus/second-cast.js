import {subjectHeights as height} from './second-lens.js';

// Only use poses already submitted to the board. The secondary view has no
// access to off-board actors, hidden summons or an independent combat clock.
const near=3*Math.sqrt(3),far=2*near;
const distance=(p,a)=>Math.hypot(p.x-a.x,p.y-a.y);

export function secondCast(rect,items,s,actors,{inspect,constrained,reduced,theme,lights,levels}={}){
  const {cam,cx,cy,r}=rect;
  const [a,b]=actors;
  rect.principals=actors.length;
  rect.localLights=lights||[];
  rect.emitters=[];
  rect.cameraTheme=theme;
  rect.cameraStill=!!reduced;
  const wide=!inspect&&!cam.face;
  const depth=p=>((p.x+(p.dx||0)-cx)*cam.tx+(p.y+(p.dy||0)-cy)*cam.tz)/r;
  const range=Math.max(Math.abs(depth(a)),b?Math.abs(depth(b)):0);
  // Keep the entire duel sharp as the lens orbits and the attacker leans.
  rect.supportFocus=inspect||constrained||reduced?0:wide?range+1:.65;
  const contributors=[],candidates=[],sources=[];
  for(const p of items){
    if(!p.shown||p.id===a.id||p.id===b?.id||!Object.hasOwn(height,p.model))continue;
    const d=Math.min(distance(p,a),b?distance(p,b):Infinity)/r;
    if(!(d<=far+.001)||p.model==='fire'&&!s.visibleFire?.(p.id))continue;
    // A visible light outside the shot may still illuminate the principals.
    const emitter=(p.marker?.fire?.strength>.01||p.marker?.hand&&p.data?.charge>.005)&&
      d<4.8*(p.scale||1);
    if(emitter){
      if(!s.cameraVisible(p))continue;
      sources.push({p,d});
    }
    if(!wide||d>near+.001&&constrained)continue;
    // Don't walk a spectator across the lens or move one to a better spot.
    // Cull actors wholly outside the rear field using the same basis as
    // project(), including actual lift, stance offset and elemental scale.
    const v=depth(p);
    if(!(v<-range-.45))continue;
    const u=((p.x+(p.dx||0)-cx)*cam.tz-(p.y+(p.dy||0)-cy)*cam.tx)/r;
    const k=p.scale||1,lift=(p.lift||0)+(p.terrainY||0),top=lift+height[p.model]*k;
    const z=cam.D+(cam.mid-lift)*cam.s-v*cam.c;
    if(Math.abs(u)>cam.cw*.5*z/cam.F+.38*k||
      ((cam.mid-lift)*cam.c+v*cam.s)*cam.F<-.5*cam.ch*z||
      ((cam.mid-top)*cam.c+v*cam.s)*cam.F>.5*cam.ch*z)continue;
    // Only consult the SVG discovery region for objects in range of the
    // shot or its lights. Each admitted extra is checked exactly once.
    if(emitter||s.cameraVisible(p))candidates.push({p,d});
  }
  // Favor the nearest pair. One distant rig can fill a quiet horizon,
  // but never gets its own shadow pass. Under pressure keep only one.
  candidates.sort((a,b)=>a.d-b.d);
  for(const {p,d} of candidates){
    // Avoid reloading rigs at the three-hex boundary while a move or
    // stance sway takes a spectator just across the previous cutoff.
    const delta=levels?.has(p.id)?(levels.get(p.id)?-.25:.25)*Math.sqrt(3):0;
    const distant=d>near+delta+.001;
    levels?.set(p.id,distant);
    actors.push({...p,background:true,distant});
    contributors.push(p.id);
    if(constrained||distant||actors.length>=rect.principals+2)break;
  }
  if(levels)for(const id of levels.keys())if(!contributors.includes(id))levels.delete(id);
  sources.sort((a,b)=>a.d-b.d);
  for(const {p} of sources){
    if(actors.some(actor=>actor.id===p.id))continue;
    rect.emitters.push(p);
    contributors.push(p.id);
    if(rect.emitters.length===2)break;
  }
  return contributors;
}
