import {Geometry3D,Material3D,Mesh3D} from '@pixi/3d';

export const tau=Math.PI*2;
export const tint=hex=>[16,8,0].map(shift=>((hex>>shift&255)/255)**2.2);
export const add=([x,y,z],[a,b,c],f=1)=>[x+f*a,y+f*b,z+f*c];
export const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const unit=p=>p.map(x=>x/Math.hypot(...p));

// Right handed local frame. D runs with the fibres, U/V around the cut end.
export function axis(start,end,roll=0){
  const vector=add(end,start,-1),length=Math.hypot(...vector),D=unit(vector);
  const x=unit(cross(Math.abs(D[1])<.95?[0,1,0]:[0,0,1],D)),y=cross(D,x);
  const U=add(x.map(n=>n*Math.cos(roll)),y,Math.sin(roll)),V=cross(D,U);
  return {length,D,U,V,at:(d,u,v)=>add(add(add(start,D,d),U,u),V,v)};
}

export const chamfer=[[-.82,-1],[.82,-1],[1,-.82],[1,.82],[.82,1],[-.82,1],[-1,.82],[-1,-.82]];
const hexEdge=Math.sqrt(3)/2-.001;
export function part(){
  const positions=[],normals=[],colors=[],indices=[],uvs=[];
  function face(points,colour,shade=1){
    const [a,b,c]=points,normal=cross(add(b,a,-1),add(c,a,-1));
    const n=Math.hypot(...normal);
    if(n<1e-10)return;
    const start=positions.length/3;
    for(const [x,y,z,value=1,u=0,v=0] of points){
      const k=hexEdge/Math.max(hexEdge,Math.abs(x),Math.abs(x)*.5+Math.abs(z)*Math.sqrt(3)/2);
      positions.push(x*k,y,z*k);
      normals.push(normal[0]/n,normal[1]/n,normal[2]/n);
      uvs.push(u,v);
      const gain=shade*value;
      colors.push(Math.min(1,gain*colour[0]),Math.min(1,gain*colour[1]),Math.min(1,gain*colour[2]),1);
    }
    for(let i=2;i<points.length;i++)indices.push(start,start+i-1,start+i);
  }
  // Sweep a closed, counterclockwise profile with an explicit seam for
  // grain along each stave, beam or curved felloe. Ends can be fractured.
  function sweep(count,sides,point,colour,caps=true,cut=colour){
    let last;
    for(let i=0;i<=count;i++){
      const row=[];
      for(let j=0;j<=sides;j++)row.push(point(i/count,j%sides,j/sides,i));
      // The seam has two UV coordinates but only one physical position.
      row[sides].splice(0,4,...row[0].slice(0,4));
      if(i)for(let j=0;j<sides;j++){
        const paint=typeof colour==='function'?colour(i,j):colour;
        face([last[j],last[j+1],row[j+1],row[j]],paint);
      }
      if(caps&&(!i||i===count)){
        const end=row.slice(0,-1);
        if(!i)end.reverse();
        const middle=end.reduce((p,q)=>add(p,q,1/sides),[0,0,0]);
        for(let j=0;j<sides;j++){
          const a=end[j],b=end[(j+1)%sides];
          face([a,b,[...middle,.69,0,0]],typeof cut==='function'?cut(i,j):cut);
        }
      }
      last=row;
    }
  }
  function mount(root,label,surface,metallic=0){
    if(!indices.length)return;
    const geometry=new Geometry3D({dynamic:true,positions:new Float32Array(positions),normals:new Float32Array(normals),
      colors:new Float32Array(colors),uvs:new Float32Array(uvs),
      indices:positions.length/3>65535?new Uint32Array(indices):new Uint16Array(indices),
      interleave:false,quantizeNormals:false});
    const material=new Material3D({vertexColors:true,metallic,roughness:metallic?.61:.82,extraBits:surface?[surface]:[]});
    const mesh=root.addChild(new Mesh3D({geometry,material,castShadow:true,receiveShadow:true}));
    mesh.label=label;
  }
  return {sweep,face,mount};
}

export const iron=tint(0x514b44),oxide=tint(0x825132),rim=tint(0x635e53),soot=tint(0x211c1a);
export function nail(metal,start,end,radius){
  const {at,length}=axis(start,end);
  metal.sweep(2,7,(t,j,s)=>{
    const r=radius*(t===1?.59:1);
    return [...at(length*t,Math.cos(s*tau)*r,Math.sin(s*tau)*r),.52+t*.78,t*length,s*.04];
  },rim);
}
