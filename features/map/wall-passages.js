// Derive a temporary floor from the authored map. Never put these fragments
// into the editor's undo stack or the saved geometry. The database uses the
// same door-local rectangle before it checks a route or clips a player's fog.
export const defaultPassageDepth=1.5;

function isRevealedOpening(row){
  return row.secret_door&&row.player_visible&&row.opening?.grade===-1;
}

export function thresholdDepth(row){
  // The player projection contains only the visible threshold, in metres.
  if(row.opened)return Number(row.passage_depth_m??0);
  if(!isRevealedOpening(row)||row.light_blocking!==false)return 0;
  return Number(row.passage_depth_m??defaultPassageDepth);
}

export function wallPassages(rows,definition){
  const passages=[];
  for(const row of rows){
    if(!isRevealedOpening(row))continue;
    const width=Number(definition(row)?.width_m)*Number(row.scale_factor);
    const depth=Number(row.passage_depth_m??defaultPassageDepth);
    if(!(width>0&&depth>0))continue;
    passages.push({x:+row.x,y:+row.y,rotation:+row.rotation,width,depth,
      movement:row.movement_blocking===false,light:row.light_blocking===false});
  }
  return passages;
}

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

// Split a solid into the portions outside each side of the opening. The
// newly exposed jambs are blockers, so diagonal rays cannot cut a corner.
function cutShape(shape,planes){
  const {points,closed}=shape;
  if(!points?.length||planes.some(f=>points.every(p=>f(p)>0)))return [shape];
  const parts=[];
  if(!closed){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      let enter=0,exit=1;
      for(const f of planes){
        const x=f(a),y=f(b);
        if(x>0&&y>0){enter=1;break;}
        if(x>0)enter=Math.max(enter,x/(x-y));
        if(y>0)exit=Math.min(exit,x/(x-y));
      }
      const keep=(lo,hi)=>{
        if(hi-lo<1e-9)return;
        const piece={...shape,points:[mix(a,b,lo),mix(a,b,hi)]};
        if(shape.face?.length===2&&points.length===2){
          const [u,v]=shape.face;
          piece.face=[mix(u,v,lo),mix(u,v,hi)];
        }
        parts.push(piece);
      };
      if(enter>=exit)keep(0,1);
      else{keep(0,enter);keep(exit,1);}
    }
    return parts;
  }
  let remaining=points;
  for(const f of planes){
    const outside=[],inside=[];
    let a=remaining.at(-1),x=f(a);
    for(const b of remaining){
      const y=f(b);
      if((x>0)!==(y>0)){
        const hit=mix(a,b,x/(x-y));
        outside.push(hit);inside.push(hit);
      }
      (y>0?outside:inside).push(b);
      a=b;x=y;
    }
    if(inside.length<3)return [shape];
    if(outside.length>=3)parts.push({...shape,points:outside});
    remaining=inside;
  }
  return parts;
}

// One extra free run per intersected scanline. No full-size bitmap copy.
function addFloor(runs,mask,map,{x,y},w,h,c,s){
  const dx=map.width/mask.width,dy=map.height/mask.height;
  const span=Math.abs(s)*w+Math.abs(c)*h;
  const start=Math.max(0,Math.ceil((y-span)/dy-.5));
  const stop=Math.min(mask.height-1,Math.floor((y+span)/dy-.5));
  for(let i=start;i<=stop;i++){
    const v=(i+.5)*dy-y;
    let low=-x,high=map.width-x;
    for(const [a,b,r] of [[c,s*v,w],[-s,c*v,h]]){
      if(Math.abs(a)<1e-10){if(Math.abs(b)>r)low=Infinity;continue;}
      low=Math.max(low,-b/a-r/Math.abs(a));
      high=Math.min(high,-b/a+r/Math.abs(a));
    }
    const first=Math.ceil((x+low)/dx-.5-1e-8),last=Math.floor((x+high)/dx-.5+1e-8);
    if(last>=first)runs.push([i*mask.width+first,last-first+1]);
  }
}

export function throughWalls(map,config,passages,mode){
  if(!config||!passages?.some(p=>p[mode]))return config;
  const ppm=Number(config.pixelsPerMeter||map.pixels_per_meter||map.height/45);
  if(!(ppm>0))return config;
  const mask=config.freeSight,added=[];
  let geometry=config.geometry||[];
  for(const p of passages){
    if(!p[mode])continue;
    const w=p.width*ppm/2,h=p.depth*ppm/2;
    const r=p.rotation*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
    const planes=[[c,s,w],[-c,-s,w],[-s,c,h],[s,-c,h]].map(([u,v,d])=>
      ([x,y])=>u*(x-p.x)+v*(y-p.y)-d);
    geometry=geometry.flatMap(shape=>{
      const blocks=shape[mode]||(mode==='light'&&shape.sight);
      return blocks?cutShape(shape,planes):[shape];
    });
    if(mask?.runs?.length)addFloor(added,mask,map,p,w,h,c,s);
  }
  return {...config,geometry,freeSight:added.length?{...mask,runs:[...mask.runs,...added]}:mask};
}
