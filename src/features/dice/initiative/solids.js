// The same basis defines the engraved face, its UVs and its landing rotation.
// All six kinds of polyhedron are centred at the origin with +Y up, +Z out.
const dot=([x,y,z],[a,b,c])=>x*a+y*b+z*c;
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const scale=([x,y,z],s)=>[x*s,y*s,z*s];
const add=([x,y,z],[a,b,c])=>[x+a,y+b,z+c];
const unit=v=>scale(v,1/Math.hypot(...v));
const signs=[-1,1];
const cycle=([a,b,c])=>[[a,b,c],[b,c,a],[c,a,b]];
const cube=signs.flatMap(x=>signs.flatMap(y=>signs.map(z=>[x,y,z])));
const octa=signs.flatMap(x=>cycle([x,0,0]));
const tetra=cube.filter(([x,y,z])=>x*y*z===1);
const phi=(1+Math.sqrt(5))/2;
const icosa=signs.flatMap(x=>signs.flatMap(y=>cycle([0,x*phi,y])));
const dodeca=cube.concat(signs.flatMap(x=>signs.flatMap(y=>cycle([0,x/phi,y*phi]))));

// The alternating heights put the two shoulders of each kite in the same
// plane as its long tip and its tail. All ten planes touch one insphere.
const pole=1.15,step=Math.PI/5,height=pole*Math.tan(step/2)**2;
const belt=Array.from({length:10},(_,i)=>[Math.cos(step*i),Math.sin(step*i),i%2?height:-height]);
const kite=[belt.concat([[0,0,pole],[0,0,-pole]]),belt.map(([x,y,z])=>[x,y,-Math.sign(z)/(pole+height)])];

// A regular solid's dual provides its outward face normals.
const shapes=new Map([
  ['d3',[cube,octa]],['d4',[tetra,tetra.map(v=>scale(v,-1))]],['d6',[cube,octa]],
  ['d8',[octa,cube]],['d12',[dodeca,icosa]],['d20',[icosa,dodeca]],
  ['d10',kite],['d100',kite],['d0',kite]
]);

function facet(points,normal){
  const depths=points.map(p=>dot(p,normal));
  const depth=Math.max(...depths);
  const corners=depths.flatMap((z,i)=>depth-z<1e-6?[i]:[]);
  // Keep the square edge horizontal and point the longest kite tip up.
  let axis=points[corners[corners.length-1]];
  if(corners.length===4&&points.length===8)axis=add(points[corners[0]],points[corners[1]]);
  const right=unit(cross(axis,normal)),up=cross(normal,right);
  const x=i=>dot(points[i],right),y=i=>dot(points[i],up);
  corners.sort((a,b)=>Math.atan2(y(a),x(a))-Math.atan2(y(b),x(b)));
  const left=Math.min(...corners.map(x)),top=Math.max(...corners.map(y));
  const w=Math.max(...corners.map(x))-left,h=top-Math.min(...corners.map(y));
  const k=.92/Math.max(w,h);
  const polygon=corners.map(i=>[.5+k*(x(i)-left-w/2),.5+k*(top-y(i)-h/2)]);
  return {normal,up,corners,polygon};
}

function numberFaces(type,faces){
  const zeroBased=type==='d100'||type==='d0';
  const values=[];
  let next=zeroBased?0:1;
  for(const face of faces){
    const opposite=faces.findIndex(f=>dot(f.normal,face.normal)<-.99999);
    const other=values[opposite];
    const value=other===undefined?next++:type==='d3'?other:faces.length+(zeroBased?-1:1)-other;
    values.push(value);
    face.value=type==='d100'?value*10:value;
    face.label=String(face.value).padStart(type==='d100'?2:1,'0');
  }
}

export function solid(type){
  const shape=shapes.get(type);
  if(!shape)throw new RangeError('Unknown die '+type);
  const [points,axes]=shape;
  const faces=axes.map(axis=>facet(points,unit(axis)));
  numberFaces(type,faces);
  const tiles=Math.ceil(Math.sqrt(faces.length));
  const positions=[],normals=[],uvs=[],indices=[];
  // Inflate the core with cylindrical edges and spherical caps. A single
  // metal swatch inside tile zero's gutter colours the whole rounded rim.
  const radius=Math.max(...points.map(p=>Math.hypot(...p)));
  const bevel=type==='d4'?.08:.055;
  const core=points.map(p=>scale(p,(1-bevel)/radius));
  function vertex(i,n,u=.018,v=.018){
    positions.push(...add(core[i],scale(n,bevel)));
    normals.push(...n);
    uvs.push(u/tiles,v/tiles);
    return positions.length/3-1;
  }
  const caps=points.map((p,i)=>vertex(i,unit(p)));
  const edges=new Map();
  function roundEdge(a,b,normal){
    const key=Math.min(a,b)*points.length+Math.max(a,b);
    const adjacent=edges.get(key);
    if(!adjacent){edges.set(key,normal);return;}
    let p=vertex(a,normal),q=vertex(b,normal);
    const segments=4;
    for(let i=1;i<=segments;i++){
      const n=i===segments?adjacent:unit(add(scale(normal,segments-i),scale(adjacent,i)));
      const r=vertex(a,n),s=vertex(b,n);
      indices.push(q,p,r,q,r,s, r,p,caps[a],q,s,caps[b]);
      p=r;q=s;
    }
  }
  for(const [tile,{corners,normal,polygon}] of faces.entries()){
    const ids=corners.map((i,j)=>{
      const [u,v]=polygon[j];
      return vertex(i,normal,tile%tiles+u,Math.floor(tile/tiles)+v);
    });
    for(let i=2;i<ids.length;i++)indices.push(ids[0],ids[i-1],ids[i]);
    corners.forEach((a,i)=>roundEdge(a,corners[(i+1)%corners.length],normal));
  }
  return {
    positions:new Float32Array(positions),normals:new Float32Array(normals),
    uvs:new Float32Array(uvs),indices:new Uint16Array(indices),
    faces:faces.map(({value,label,normal,up,polygon})=>({value,label,normal,up,polygon}))
  };
}
