export function pixels(a,b){
  if(!a?.length||a.length%4||a.length!==b?.length)throw Error('Olika bildstorlekar');
  let changed=0,large=0,sum=0,peak=0,inkA=0,inkB=0;
  for(let i=0;i<a.length;i+=4){
    inkA+=a[i+3];inkB+=b[i+3];
    let worst=0;
    for(let j=i;j<i+4;j++){
      const delta=Math.abs(a[j]-b[j]);
      sum+=delta;
      worst=Math.max(worst,delta);
    }
    if(worst)changed++;
    if(worst>8)large++;
    peak=Math.max(peak,worst);
  }
  if(!inkA||!inkB)throw Error('Tom kamerabild');
  return {total:a.length/4,changed,large,mean:sum/a.length,peak};
}
export function percentile(values,fraction=.95){
  if(!values.length)return null;
  return values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*fraction)-1];
}
export function timing(stamps){
  if(stamps.length<2)throw Error('För få bildpar');
  const gaps=stamps.slice(1).map((value,i)=>value-stamps[i]);
  return {pairs:stamps.length,fps:1000*gaps.length/(stamps.at(-1)-stamps[0]),
    p95:percentile(gaps),long:gaps.filter(t=>t>50).length,max:Math.max(...gaps)};
}

// Pose before rasterisation. No per-pixel read, joint projection or
// getImageData belongs in the live animation loop or the timed interval.
export function guardStats(actor,rect){
  const {w,h,cam:{s,c,tx,tz,mid,D,F,k,cw,ch,ortho}}=rect;
  const stats={total:0,area1:0,area3:0,edge1:0,edge3:0};
  actor.skeleton.updateWorld();
  const m=actor.skeleton.worldMatrix;
  const world=actor.node.getGlobalTransform().elements;
  for(const mesh of actor.node.children){
    if(!mesh.visible||actor.clipped?.has(mesh))continue;
    const g=mesh.geometry,joints=g.attributes.aJoints.buffer.data;
    const pos=g.attributes.aPosition.buffer.data,xy=new Float32Array(pos.length/3*2);
    for(let i=0,j=0;i<pos.length;i+=3,j+=2){
      const o=12*joints[j*2],x=pos[i],y=pos[i+1],z=pos[i+2];
      const a=m[o]*x+m[o+1]*y+m[o+2]*z+m[o+3];
      const b=m[o+4]*x+m[o+5]*y+m[o+6]*z+m[o+7];
      const d=m[o+8]*x+m[o+9]*y+m[o+10]*z+m[o+11];
      const X=world[0]*a+world[4]*b+world[8]*d+world[12];
      const Y=world[1]*a+world[5]*b+world[9]*d+world[13];
      const Z=world[2]*a+world[6]*b+world[10]*d+world[14];
      const v=X*tx+Z*tz,r=ortho?k:F/(D+(mid-Y)*s-v*c);
      xy[j]=r*(X*tz-Z*tx)*w/cw;
      xy[j+1]=r*((mid-Y)*c+v*s)*h/ch;
    }
    const idx=g.indices;
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i]*2,b=idx[i+1]*2,d=idx[i+2]*2;
      const x=xy[b]-xy[a],y=xy[b+1]-xy[a+1],u=xy[d]-xy[a],v=xy[d+1]-xy[a+1];
      const area=Math.abs(x*v-y*u)*.5,edge=Math.max(x*x+y*y,u*u+v*v,(u-x)**2+(v-y)**2);
      stats.total++;if(area<1)stats.area1++;if(area<3)stats.area3++;
      if(edge<1)stats.edge1++;if(edge<9)stats.edge3++;
    }
  }
  return stats;
}
