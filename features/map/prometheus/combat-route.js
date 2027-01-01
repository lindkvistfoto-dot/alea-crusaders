// One cycle contains two steps. The map can cross an entire hex in
// 120 ms. Cap the cadence instead of speeding up the rig to a sprint.
const cadence=156/120000; // steps/minute to two-step cycles/ms
export const strides={astrid:.60,guard:.57,lyra:.46,evalin:.32};
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);

// Keep the original SVG timeline across both redraws and appended legs.
// Only differences between the points are independent of the anchor cell.
export function combatRoute(start,points,duration,times,quick,visualClock){
  const route={start,from:points[0],to:points.at(-1)};
  if(!(duration>0)||!Number.isFinite(start+duration))return route;
  const legs=[],n=points.length-1;
  let at=0,offset=0;
  for(let i=0;i<n;i++){
    const end=times?.length===n+1?times[i+1]:duration*(i+1)/n;
    const dx=points[i+1][0]-points[i][0],dy=points[i+1][1]-points[i][1];
    const length=Math.hypot(dx,dy);
    if(!(end>at&&length>0)||!Number.isFinite(end+length))return route;
    legs.push({at,end,x:points[i][0],y:points[i][1],dx,dy,length,offset,angle:Math.atan2(dx,dy)});
    offset+=length;
    at=end;
  }
  return {...route,duration,legs,quick,visualClock};
}

const fraction=(leg,elapsed)=>Math.min(1,Math.max(0,(elapsed-leg.at)/(leg.end-leg.at)));

// Only used on untransformed ground tokens whose linear animation is
// scrubbed by the board. Avoid a synchronous SVG layout read after each
// currentTime write. The browser continues to own all other transforms.
export function positionWalker(pos,travel){
  const clock=travel?.visualClock,walk=clock?.walk;
  const leg=walk&&travel.legs?.[walk.index];
  if(!leg)return false;
  const f=fraction(leg,clock.elapsed);
  pos.originX=pos.x;pos.originY=pos.y;
  pos.x+=leg.x+leg.dx*f;pos.y+=leg.y+leg.dy*f;
  pos.travel=travel;pos.moving=true;
  return true;
}

function turn(a,b,t){
  return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*ease(t);
}

export function routePose(p,now){
  const base=strides[p.model],level=p.visual?.dataset?.icarus;
  if(!base||!p.travel?.legs||level&&level!=='ground'||p.target||
    (p.cue||p.active)&&!p.cue?.travel)return;
  const {start,duration,legs,quick,from,visualClock}=p.travel,elapsed=visualClock?.elapsed??(now-start);
  if(elapsed<0||elapsed>=duration)return;
  // In live Pixi combat the position cursor already includes both ramps
  // and every corner. The advancing map cancels the planted foot's local
  // velocity exactly on a straight, even during a change of speed.
  const walk=visualClock?.walk;
  if(walk&&p.r>0){
    const i=walk.index,leg=legs[i];
    if(!leg)return;
    const {angle,length,offset}=leg;
    const f=fraction(leg,elapsed);
    const approach=(offset+f*length)/p.r;
    const last=legs[legs.length-1];
    const remaining=Math.max(0,(last.offset+last.length)/p.r-approach);
    const stop=walk.recover?legs[walk.recover.last]:last;
    const settleRemaining=(stop.offset+stop.length)/p.r-approach;
    const {stride,weight,carry,finish}=walk;
    const phase=approach/(2*stride)+(p.model==='evalin' ? .5 : 0);
    // Interpolate across the shortest arc, symmetric about the waypoint.
    // The marker itself always visits the centre of every confirmed cell.
    const blend=.16;
    const heading=f<blend&&i?turn(legs[i-1].angle,angle,.5+f/(2*blend)):
      f>1-blend&&legs[i+1]?turn(angle,legs[i+1].angle,(f-1+blend)/(2*blend)):angle;
    return {heading,gait:{phase,weight,stride,look:0,carry,approach,remaining,settleRemaining,finish}};
  }
  let phase=0;
  for(let i=0;i<legs.length;i++){
    const {at,end,dx,dy,length,angle}=legs[i],ms=end-at;
    const distance=length/p.r;
    const stride=base*(1+.1*ease((distance*1000/ms-1.6)/3));
    const cycles=Math.min(distance/(2*stride),ms*cadence);
    // Center a passing step on short moves, keeping that offset when
    // the same route is extended or rebound midway through the step.
    if(!i)phase=Math.max(0,.25-cycles/2);
    if(elapsed>=end){phase+=cycles;continue;}
    let f=(elapsed-at)/ms;
    phase+=cycles*f;
    if(!i&&quick&&p.originX!=null&&!visualClock){
      // The first leg alone can use CSS ease-out. Sample its actual
      // transform for cornering without accelerating an already fast gait.
      const x=p.x-p.originX-from[0],y=p.y-p.originY-from[1];
      f=Math.max(0,Math.min(1,(x*dx+y*dy)/(length*length)));
    }
    // A very short slide blends only partway into guard. Never snap a
    // shield all the way up and back in the space of a single fast hex.
    const weight=ease(Math.min(elapsed,duration-elapsed)/115);
    const heading=f<.42&&i?turn(legs[i-1].angle,angle,.5+f/.84):
      f>.58&&legs[i+1]?turn(angle,legs[i+1].angle,(f-.58)/.84):angle;
    return {heading,gait:{phase,weight,stride,look:0}};
  }
}
