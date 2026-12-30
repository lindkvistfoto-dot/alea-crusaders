// Display time only. Zero is the attempted release of Lyra's fire clip.
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
export const releaseClock=2.88,preparedClock=2.45,castSpeed=2.06;
export const tail=1.24;
export function falter(kind,t,fumble){
  const rise=smooth((t+.26)/.37),sink=smooth((t-.12)/.55);
  const flash=fumble?smooth((t+.035)/.085)*(1-smooth((t-.05)/.21)):0;
  const drain=smooth((t-.035)/.53);
  const strength=smooth((t+.32)/.21)*(1-smooth((t-.24)/.48));
  const tremor=Math.sin(59*t)*Math.sin(17*t)*strength;
  const charge=Math.max(0,strength*(.81+.16*tremor)+flash*1.52);
  return {kind,t,fumble,flash,rise,sink,drain,strength,tremor,charge};
}

export function failureFrame(kind,t,fumble){
  const failure=falter(kind,t,fumble);
  // Stay below the throw key, reach once more, then let the arms fall.
  const gather=2.58+.08*Math.sin(16*t)*failure.strength;
  const clock=gather*(1-smooth((t-.22)/.98));
  return {clip:'fire',t:clock,charge:failure.charge,rim:failure.flash,failure};
}

// Same deterministic 3D paths in both views. The lights and the base
// volume are part of the rig. Only small molten strands and ash use sprites.
export function castParticles(p,screen,unit,flash,smoke,nodeX,nodeZ){
  const f=p.data.failure,at=p.marker?.failure;
  if(!at||f.t<0||f.t>=tail)return;
  const {kind,t,fumble}=f,c=Math.cos(p.angle),s=Math.sin(p.angle);
  const foot=p.terrainY||0;
  const base=(p.lift||0)+foot;
  const [x,y,z]=at;
  const put=(pool,u,v,w,width,height,color,alpha,rotation=0)=>{
    if(alpha<.006)return;
    const point=screen(nodeX+c*u+s*w,Math.max(foot,v+base),nodeZ+c*w-s*u);
    pool.put(point[0],point[1],width*unit,height*unit,color,alpha,rotation);
  };
  if(kind==='orb'){
    for(let i=0;i<11;i++){
      const dt=t-.034*i;
      if(dt<0)break;
      const life=1-smooth((dt-.39)/.22),side=Math.sin(i*2.4);
      const h=y-4.9*dt*dt,dx=x+side*(.033+.18*dt),dz=z+.105*dt;
      if(h+base<foot){
        put(flash,dx,foot-base,dz,.16,.066,0xff5607,life);
        continue;
      }
      put(flash,dx,h,dz,.126,.14,0xff5006,life);
      put(flash,dx,h,dz,.04,.055,0xffe994,life);
      if(dt>.025)put(flash,dx,h+.065,dz,.034,.16,0xff850e,.72*life);
    }
  }
  if(fumble){
    const [hx,hy,hz]=p.marker.hand||at;
    const u=smooth(t/.38);
    put(flash,hx,hy,hz,1.35,1.35,0xffbe40,f.flash);
    for(let i=0;i<24;i++){
      const a=2.4*i,r=u*(.32+.06*(i%7));
      put(flash,hx+r*Math.cos(a),hy+r*Math.sin(a)-t*t,hz-.58*u,.12,.038,
        i%2?0xffdb62:0xff510c,1-u,a);
    }
  }
  for(let i=0;i<16;i++){
    const dt=t-.21-.019*i;
    if(dt<0)break;
    const a=2.4*i,wall=kind==='wall',orb=kind==='orb';
    const u=wall?.78*Math.sin(a)*(1-f.sink):x+.16*Math.cos(a);
    const v=orb?Math.max(foot-base,y-4.9*dt*dt):.09;
    const w=wall?.91:z,life=1-smooth(dt/.71);
    if(!orb)put(flash,u,v+dt*(.65+.32*Math.sin(a)),w+.11*Math.cos(a),
      .056,.029,0xff9836,life,a);
    const d=.12+.49*dt;
    put(smoke,u+.14*dt*Math.sin(a),v+dt*.65,w+.06*Math.sin(a),d,d*1.38,
      i%2?0x68534c:0x938272,.24*life*smooth(dt/.18));
  }
}
