import {Geometry3D} from '@pixi/3d';

// The two strokes, corner gems and glow use only an annulus of the stamp.
// Each section of the ribbon clears the local paving on BOTH sides of the
// stroke. Leave the centre open and keep ordinary depth testing for boots,
// shields and walls. No actor, camera or world transforms enter the cache.
const steps=16,count=6*steps;
const u=new Float32Array(count),v=new Float32Array(count);
for(let i=0;i<6;i++){
  const a=i*Math.PI/3,b=(i+1)*Math.PI/3;
  for(let j=0;j<steps;j++){
    const t=j/steps,k=i*steps+j;
    u[k]=(1-t)*Math.sin(a)+t*Math.sin(b);
    v[k]=-(1-t)*Math.cos(a)-t*Math.cos(b);
  }
}

export function terrainInlay(){
  const positions=new Float32Array(count*6),uvs=new Float32Array(count*4),indices=new Uint16Array(count*6);
  for(let i=0;i<count;i++){
    const a=2*i,b=2*((i+1)%count);
    indices.set([a,b,a+1,b,b+1,a+1],6*i);
    for(let j=0;j<=1;j++){
      const radius=j?1:.66,x=u[i]*radius,z=v[i]*radius;
      positions.set([x,0,z],3*(a+j));
      uvs.set([.5+.5*x,.5+.5*z],2*(a+j));
    }
  }
  const geometry=new Geometry3D({positions,uvs,indices,dynamic:true,interleave:false});
  const heights=new Float32Array(count);
  let previous,cx,cz;
  function fit(surface,x,z){
    if(previous===surface&&cx===x&&cz===z)return;
    previous=surface;cx=x;cz=z;
    // The projected 165 px stroke on the 384 px stamp has a world radius
    // of 0.945. Sample across the inner line, the main line and the gems.
    for(let i=0;i<count;i++){
      let high=-Infinity;
      for(let j=0;j<=6;j++){
        const d=.855+j*.03;
        const h=surface?.(x+u[i]*d,z+v[i]*d);
        if(h>high)high=h;
      }
      heights[i]=high===-Infinity?0:high;
    }
    // Dilation across neighbouring samples bridges abrupt stone edges
    // between adjacent vertices. The same geometry survives camera moves.
    for(let i=0;i<count;i++){
      const y=.035+Math.max(heights[(i+count-1)%count],heights[i],heights[(i+1)%count]);
      positions[6*i+1]=positions[6*i+4]=y;
    }
    geometry.getBuffer('aPosition').update();
  }
  function sparkle(now){
    const t=(now%7800)*count/7800,i=Math.floor(t);
    return positions[6*i+1]*(1-(t-i))+positions[6*((i+1)%count)+1]*(t-i);
  }
  return {geometry,fit,sparkle};
}
