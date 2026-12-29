// Camera 2 uses the original ribbon vertices. Reduce only the number of
// straight spans between them. Work happens once in the decode worker.
// Object-space tolerances in metres, including BOTH edge radii and sway.
const portrait=.00055,wide=.00125;

// Retain a single strip's mask across the worker transfer. Interpolation
// cannot exceed the largest displacement in any of the 193 authored frames.
export function windEnvelope({groups,tracks,weights}){
  const peak=new Float64Array(groups*3);
  for(let i=0;i<tracks.length;i+=3){
    const j=(i/3)%peak.length;
    peak[j]=Math.max(peak[j],Math.hypot(tracks[i],tracks[i+1],tracks[i+2])/65535);
  }
  return {peak,mask:weights.slice()};
}

export function curveLevels(strip,wind){
  const {positions:p,lengths,kind,tracks}=strip;
  if(kind||tracks.length||wind&&wind.mask.length!==p.length)return;
  const {peak,mask}=wind||{};
  const count=p.length/8;
  const keep=new Uint8Array(count);
  // Nested Douglas-Peucker splits. Sample both edges conservatively at
  // every skipped knot. A view-dependent ribbon offset is never longer
  // than its radius, even if the strand turns directly into the lens.
  function split(a,b,tier,depth){
    if(b<=a+1)return;
    const i=a*8,k=b*8,inv=1/(b-a);
    const x=p[i],y=p[i+1],z=p[i+2],r=p[i+7];
    const dx=p[k]-x,dy=p[k+1]-y,dz=p[k+2]-z,dr=p[k+7]-r;
    let worst=portrait,at=0;
    for(let n=a+1,j=i+8;n<b;n++,j+=8){
      const t=(n-a)*inv;
      const ex=p[j]-x-dx*t,ey=p[j+1]-y-dy*t,ez=p[j+2]-z-dz*t;
      let error=Math.sqrt(ex*ex+ey*ey+ez*ez)+p[j+7]+r+dr*t;
      if(mask){
        const group=mask[i+3];
        if(group!==mask[k+3]||group!==mask[j+3]){
          worst=Infinity;at=(a+b)>>1;
          break;
        }
        for(let l=0;l<3;l++){
          const delta=mask[j+l]-mask[i+l]-(mask[k+l]-mask[i+l])*t;
          error+=Math.abs(delta)*peak[group*3+l];
        }
      }
      if(error>worst){worst=error;at=n;}
    }
    if(!at)return;
    // A pathological curve must never overflow the worker's call stack.
    if(depth>=24){keep.fill(tier,a+1,b);return;}
    if(worst<=wide)tier=1;
    keep[at]=tier;
    split(a,at,tier,depth+1);
    split(at,b,tier,depth+1);
  }
  let first=0;
  for(const length of lengths){
    const last=first+length-1;
    keep[first]=keep[last]=2;
    split(first,last,2,0);
    first+=length;
  }
  function indices(level){
    let spans=-lengths.length;
    for(let i=0;i<count;i++)if(keep[i]>=level)spans++;
    if(spans>=count-lengths.length)return;
    const Type=count*2<=65536?Uint16Array:Uint32Array;
    const out=new Type(spans*6);
    let start=0,k=0;
    for(const length of lengths){
      let a=start*2;
      for(let j=start+1;j<start+length;j++){
        if(keep[j]<level)continue;
        const b=2*j;
        out[k++]=a;out[k++]=b;out[k++]=a+1;
        out[k++]=a+1;out[k++]=b;out[k++]=b+1;
        a=b;
      }
      start+=length;
    }
    return out;
  }
  return {portrait:indices(1),wide:indices(2)};
}

// Estimate rendered pixels per metre at the near side of the hair, with
// room for the head joint, sway, lens obliquity and off-centre duels.
// Hysteresis is entirely inside each half-pixel budget. Inspection,
// wound shots and unknown projections always use the source triangles.
export function hairLevel({cam,w,h,principals,backdrop,wound,blade},{x,y,z},current){
  if(!principals||!cam?.near||cam.ortho||backdrop?.inspect||wound||blade)return 'full';
  const {D,mid,s,c,tx,tz,F,cw,ch}=cam;
  const depth=D+(mid-y-1.6)*s-(x*tx+z*tz)*c-.65;
  const scale=Math.max(w/cw,h/ch)*Math.hypot(F,cw/2,ch/2)/depth;
  if(!(scale>0&&F>0)||scale>(current==='full'?840:885))return 'full';
  return scale<=(current==='wide'?380:342)?'wide':'portrait';
}
