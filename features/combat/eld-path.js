// Coordinates are in the map plane. One hex radius is 100 drawing units.
// Derive the entire trajectory once, including the point of interception.
export function eldPath({from, to, origin=from, kind='hit', eg=1, barrier}) {
  if (![from,to,origin].every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))) return null;
  const [x,y]=from, dx=to[0]-x, dy=to[1]-y;
  const range=Math.hypot(dx,dy);
  if (range<.01&&kind!=='fail') return null;
  const angle=Math.atan2(dy,dx);
  const ward=kind==='block'||kind==='reflect';
  const intercept=kind==='block'&&Number.isFinite(barrier)
    ? Math.max(.1,Math.min(.95,barrier)) : 1-Math.min(.39,76/Math.max(range,1));
  const stop=ward?[x+dx*intercept,y+dy*intercept]:to;
  const duration=(a,b)=>Math.min(.51,.13+Math.hypot(b[0]-a[0],b[1]-a[1])*.00049);
  const release=.245,flight=duration(from,stop),land=release+flight;
  const rebound=kind==='reflect'?duration(stop,origin)*.9:0;
  const impact=land+rebound;
  const scale=.86+.19*(Math.min(5,Math.max(1,Number(eg)||1))-1);
  return {from,stop,origin,kind,scale,angle,release,land,flight,rebound,impact,
    end:kind==='fail'?.72:impact+1.01};
}

// The tangent of the arc, rather than a left/right sign, orients the flame.
// Keep a small curve on short throws and avoid overshooting vertical targets.
export function eldPosition(path,t) {
  const {from,stop,origin,land,release,flight,rebound}=path;
  const returning=rebound>0&&t>=land;
  const [ux,uy]=returning?stop:from, [ex,ey]=returning?origin:stop;
  const dx=ex-ux,dy=ey-uy,span=Math.hypot(dx,dy);
  const u=Math.max(0,Math.min(1,returning?(t-land)/rebound:(t-release)/flight));
  const k=.9*u+.1*u*u;
  const lift=Math.min(returning?42:16,span*.077);
  const px=ux+dx*k,py=uy+dy*k-lift*Math.sin(k*Math.PI);
  const heading=Math.atan2(dy-lift*Math.PI*Math.cos(k*Math.PI),dx);
  return {ux,uy,ex,ey,px,py,heading,lift,returning};
}

export function eldSpell(data) {
  return data?.spell_key==='eld'||/^eld(?:\s*\(f\))?$/i.test(String(data?.spell_name||'').trim());
}

// Log is already restricted by encounter_board. A hidden secondary target
// must also pass the local visibility check when an effect is mounted.
export function eldCues(row) {
  const result=row?.details;
  if (row?.player_visible!==true||!row.actor_id||!eldSpell(result)||
      !['spell_attack','spell_after_antimagic'].includes(row.event_type)||result.awaiting_antimagic) return [];
  if (result.success===false) return [{actor:row.actor_id,target:row.actor_id,kind:'fail',eg:result.effect_grade}];
  if (result.success!==true||!Array.isArray(result.target_results)) return [];
  const targets=new Set(),cues=[];
  for (const item of result.target_results) {
    const target=item?.original_target_id||item?.target_id;
    if (!target||targets.has(target)) continue;
    const kind=item.blocked_by_beskyddare?'block':item.reflected?'reflect':'hit';
    const checks=result.barrier_checks?.find?.(c=>c.target_id===target)?.checks;
    targets.add(target);
    cues.push({actor:row.actor_id,target,kind,eg:item.effect_grade??result.effect_grade,checks});
  }
  return cues;
}

// Never play historical results on join, re-render, undo, or reconnect.
export function eldReader() {
  let fight=null,highest=0;
  return (id,rows,active)=>{
    const prior=fight===id?highest:Infinity;
    if (fight!==id) {fight=id;highest=0;}
    const cues=[];
    for (const row of rows) {
      const n=Number(row.id);
      if (!Number.isSafeInteger(n)||n<=0) continue;
      highest=Math.max(highest,n);
      if (active&&n>prior) cues.push(...eldCues(row));
    }
    return cues;
  };
}

export function firstBarrier(line,areas,checks,contains) {
  if (line.length<2||!Array.isArray(checks)) return;
  const blocked=new Set(checks.filter(c=>c.blocked).map(c=>c.area_id));
  const gates=areas.filter(a=>blocked.has(a.id));
  for (let i=1;i<line.length;i++) {
    if (gates.some(area=>contains(area,line[i-1])!==contains(area,line[i]))) return (i-.5)/(line.length-1);
  }
}
