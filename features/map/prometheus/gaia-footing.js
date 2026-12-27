// Display coordinates only. Nothing here changes the token, destination,
// movement cost, ICARUS altitude or animation clock. Filter in world space
// so a paused step, a dropped frame and a second lens agree at the same time.
const kernel=[1,6,15,20,15,6,1];
function bodyLevel(surface,x,z,fallback){
  let sum=0;
  for(let i=0;i<7;i++)for(let j=0;j<7;j++){
    sum+=kernel[i]*kernel[j]*(surface(x+(i-3)*.125,z+(j-3)*.125)??fallback);
  }
  return sum/4096;
}

function reflected(p){
  const kit=p.kit||'right-dual';
  if(p.model==='astrid')return kit.startsWith('left-');
  if(p.model==='guard')return kit.startsWith('left-')===kit.includes('-same-');
  return !!p.data?.mirror;
}

export function groundPose(surface,p,r){
  if(!surface||!(r>0)||p.lift)return;
  const level=p.visual?.dataset?.icarus;
  if(level&&level!=='ground')return;
  if(p.model!=='astrid'&&p.model!=='guard'&&p.model!=='lyra'&&p.model!=='evalin')return;
  const x=(p.x+(p.dx||0))/r,z=(p.y+(p.dy||0))/r;
  const base=surface(x,z);
  if(!Number.isFinite(base))return;
  const c=Math.cos(p.angle||0),s=Math.sin(p.angle||0),sign=reflected(p)?-1:1;
  function local(u,v){
    return surface(x+sign*c*u+s*v,z-sign*s*u+c*v)??base;
  }
  // The authored neutral soles are at different levels. Keep ankle
  // adjustments small on flat stones and leave the swing arc to the rig.
  const neutral=p.model==='astrid'?-.02:p.model==='guard'?.002:0;
  let y=bodyLevel(surface,x,z,base)-neutral,pitch=0;
  if(p.target&&p.kind==='down'&&p.t>1.5&&(p.model==='astrid'||p.model==='guard')){
    // Both fall tracks pivot backwards. Blend into the area under the
    // shoulders, hips and feet rather than driving a prone body by one boot.
    const t=Math.min(1,(p.t-1.5)/.9),blend=t*t*(3-2*t);
    const bed=[];
    let moment=0;
    for(let i=-10;i<=8;i++){
      const z=i*.1,h=Math.max(local(-.15,z),local(0,z),local(.15,z));
      bed.push(h);
      moment+=h*(i+1);
    }
    // Fit a single rigid plane over the body. The second moment of
    // the 19 equally spaced samples is 570 in decimetre coordinates.
    const slope=Math.max(-.25,Math.min(.25,moment/57));
    let support=-Infinity;
    for(let i=0;i<bed.length;i++)support=Math.max(support,bed[i]-(i-10)*.1*slope);
    pitch=-Math.atan(slope)*blend;
    y+=(support-neutral-y)*blend;
  }
  function height(u,v){return local(u,v)-y;}
  function foot(u,v,sole=0,front=.18,heel=.07,halfWidth=.05){
    // Support a rigid sole at heel, arch and toe, including both edges.
    // Taper the end rows to avoid snagging a rectangular corner on a chip.
    let top=-Infinity;
    for(let i=0;i<=6;i++){
      const along=v-heel+(heel+front)*i/6;
      const side=halfWidth*(i===0||i===6?.54:.95);
      top=Math.max(top,local(u-side,along),local(u,along),local(u+side,along));
    }
    return top-y-sole;
  }
  return {y,foot,height,pitch};
}
