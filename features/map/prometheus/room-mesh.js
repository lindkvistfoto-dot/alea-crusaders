// Procedural architectural surfaces in hex-radius units. Batch the courses,
// fittings and studs by finish so a wall does not need a draw per stone.
import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {finish} from './pixi-surfaces.js';

const palette={
  stone:[.88,0,'bone'],oak:[.68,.02,'oak'],iron:[.47,.72,'iron'],cloth:[.95,0,'cloth']
};
const linear=rgb=>[16,8,0].map(shift=>((rgb>>shift&255)/255)**2.2);
const square=[[-1,-1,0,0],[1,-1,0,0],[1,1,0,0],[-1,1,0,0]];
const octagon=[[-1,-1,1,0],[1,-1,-1,0],[1,-1,0,1],[1,1,0,-1],
  [1,1,-1,0],[-1,1,1,0],[-1,1,0,-1],[-1,-1,0,1]];

// Use flat normals across the bevels, varying the colour in linear light.
function batch(){
  const positions=[],indices=[],normals=[],colors=[];
  function face(points,tint,shade){
    const [[x,y,z],[a,b,c],[d,e,f]]=points;
    const nx=(b-y)*(f-z)-(c-z)*(e-y),ny=(c-z)*(d-x)-(a-x)*(f-z),nz=(a-x)*(e-y)-(b-y)*(d-x);
    const length=Math.hypot(nx,ny,nz);
    if(!(length>1e-10))return;
    const start=positions.length/3;
    for(const point of points){
      positions.push(...point);normals.push(nx/length,ny/length,nz/length);
      colors.push(tint[0]*shade,tint[1]*shade,tint[2]*shade,1);
    }
    for(let i=2;i<points.length;i++)indices.push(start,start+i-1,start+i);
  }
  function geometry(){
    return new Geometry3D({positions:new Float32Array(positions),normals:new Float32Array(normals),
      colors:new Float32Array(colors),indices:positions.length/3>65535?new Uint32Array(indices):new Uint16Array(indices),
      interleave:false,quantizeNormals:false});
  }
  return {face,geometry};
}

export function fittings(tier='max'){
  const batches=new Map();
  const full=tier==='max',simple=tier==='base';
  // Keep the outside dimensions, post spacing and swing origins identical.
  // Basic blocks use four corners, 3D chamfers them, MAX bevels both ends.
  const corners=simple?square:octagon;
  // Each ring must run clockwise as viewed from above (map X right, Z down).
  function solid(surface,color,rings,light=1){
    if(!batches.has(surface))batches.set(surface,batch());
    const {face}=batches.get(surface),tint=linear(color);
    face(rings[0],tint,light*.65);
    for(let k=1;k<rings.length;k++){
      const lo=rings[k-1],hi=rings[k];
      const shade=k===1&&rings.length>2?.76:1;
      for(let i=0;i<hi.length;i++){
        const j=(i+1)%hi.length;
        face([lo[i],hi[i],hi[j],lo[j]],tint,light*shade);
      }
    }
    face([...rings.at(-1)].reverse(),tint,light*1.03);
  }
  function block(surface,color,x,y,z,width,height,depth,bevel=.012,light=1){
    const edge=Math.min(width,height,depth);
    if(!(edge>.0001))return;
    const b=Math.min(edge*.20,bevel);
    const ring=(dy,shrink)=>corners.map(([i,j,u,v])=>[
      x+i*(width/2-shrink)+u*(b*1.55-shrink*.55),y+dy,
      z+j*(depth/2-shrink)+v*(b*1.55-shrink*.55)
    ]);
    const h=height/2;
    solid(surface,color,full?[ring(-h,b),ring(-h+b,0),ring(h-b,0),ring(h,b)]:[ring(-h,0),ring(h,0)],light);
  }
  function round(surface,color,x,y,z,radius,height,segments=16,bulge=0){
    if(!full)segments=Math.min(segments,simple?8:12);
    const edge=Math.min(.012,height*.25,radius*.14);
    const ring=(dy,r)=>Array.from({length:segments},(_,i)=>{
      const a=i/segments*Math.PI*2;
      return [x+r*Math.cos(a),y+dy,z+r*Math.sin(a)];
    });
    const h=height/2;
    const belly=bulge?[ring(0,radius+bulge)]:[];
    solid(surface,color,full?[ring(-h,radius-edge),ring(-h+edge,radius),
      ...belly,ring(h-edge,radius),ring(h,radius-edge)]:[ring(-h,radius),...belly,ring(h,radius)]);
  }
  function build(){
    const node=new Container3D();
    for(const [surface,data] of batches){
      const [roughness,metallic,name]=palette[surface];
      const material=new Material3D({roughness,metallic,vertexColors:true,
        extraBits:simple?[]:[finish(null,{name,metallic})]});
      node.addChild(new Mesh3D({geometry:data.geometry(),material,castShadow:true,receiveShadow:true}));
    }
    return node;
  }
  return {block,round,build};
}

const timber=0x875332,darkOak=0x4c3021,bronze=0xb58244,iron=0x524e4b;
export function masonry(length,h,d,wood,seed,tier='max'){
  const {block,build}=fittings(tier);
  if(wood){
    const n=Math.ceil(length/.25);
    for(let i=0;i<n;i++)block('oak',timber,(i+.5)*length/n-length*.5,h/2,0,length/n,h,d,.013,.83+.14*((i+seed)%3));
    for(const t of [.15,.78])block('oak',darkOak,0,t*h,0,length,.13,d+.06);
    block('oak',timber,0,h-.05,0,length,.13,d+.09);
  }else{
    // A solid recessed core is visible through the mortar joints.
    block('stone',0x444241,0,h*.48,0,length,.96*h,d*.86,.005);
    const colors=[0x867966,0x897e70,0x6a6857,0x736c60,0x62615b,0x756b61,0x9b8e79];
    const count=Math.max(1,Math.round(h/.27)),step=h/count;
    for(let row=0;row<count;row++){
      const cap=row===count-1;
      const n=Math.max(1,Math.round(length/(cap?.78:.54)));
      const half=row%2&&n>1;
      let left=-length/2;
      for(let j=0;j<n+Number(half);j++){
        const w=length/n*(half&&(j===0||j===n)?.5:1);
        const key=(seed+row*23+j*11)%colors.length;
        const depth=d*(cap?1.18:row===0?1.11:.94+key*.021);
        // Slightly offset tooling depth stops a running joint looking tiled.
        const wear=1+.09*Math.sin(row*1.41+seed*3.1+j*2.35);
        block('stone',cap?0xa39681:colors[key],left+w/2,step*(row+.5),0,w-.006,step-.005,depth,
          cap?.023:.014+.002*key,wear*Math.min(1,.52+row*.14));
        left+=w;
      }
    }
  }
  return build();
}

export function doorway(width,h,d,tier='max'){
  const {block,build}=fittings(tier);
  const post=Math.min(.135,width*.085);
  for(const sign of [-1,1]){
    const x=sign*(width-post)/2;
    block('oak',darkOak,x,h*.5,0,post,h,d);
    for(const t of [.09,.9])block('iron',bronze,x,t*h,0,post+.03,.07,d+.038);
    block('stone',0x867969,x,.09,0,post+.023,.18,d+.043);
    block('oak',timber,x,h-.035,0,post+.043,.105,d+.09);
    block('iron',bronze,x,h+.031,0,post+.064,.035,d+.113);
  }
  // An inset sill leaves the open passage legible in the tactical view.
  block('stone',0x958876,0,.014,0,width,.028,d+.023);
  return build();
}

export function leaf(width,h,surface,tier='max'){
  const {block,build}=fittings(tier);
  const count=surface==='stone'?2:Math.max(3,Math.round(width/.16));
  const color=surface==='oak'?0x91542b:surface==='iron'?0x5c6269:0x9b8b73;
  for(let i=0;i<count;i++)block(surface,color,(i+.5)*width/count,h/2,0,
    width/count,h,.093,.009,.78+(i%3)*.14);
  for(const y of [.14,.78]){
    block('iron',iron,width*.5,h*y,0,width,.106,.125);
    if(tier==='max')for(const side of [-1,1])for(const x of [.09,.50,.91])
      block('iron',bronze,width*x,h*y,.069*side,.036,.036,.024,.009);
  }
  for(const x of [.065,.935])block('iron',iron,width*x,h*.50,0,width*.049,h*.98,.113);
  block('iron',bronze,width*.5,h,0,width,.033,.116);
  if(width>.44&&tier!=='base')for(const side of [-1,1]){
    for(const t of [.20,.72])block('iron',bronze,width*.46,t*h,.055*side,width*.55,.034,.023);
    for(const x of [.19,.73])block('iron',bronze,width*x,h*.46,.054*side,.018,h*.52,.015);
  }
  for(const side of [-1,1]){
    block('iron',iron,width*.82,h*.46,.055*side,.105,.22,.034);
    block('iron',bronze,width*.82,h*.46,.089*side,.078,.073,.064,.016);
  }
  return build();
}

export function furnishing(kind,w,d,tier='max'){
  const {block,round,build}=fittings(tier);
  const oak=(...args)=>block('oak',timber,...args);
  const corners=(fn)=>{for(const x of [-.42*w,.42*w])for(const z of [-.42*d,.42*d])fn(x,z);};
  function boards(y,count){
    for(let i=0;i<count;i++)oak(0,y,((i+.5)/count-.5)*d,w,.075,d/count,.009,.87+.11*(i%3));
  }
  switch(kind){
    case 'table':
    case 'chair':{
      const seat=kind==='chair',h=seat?.42:.68;
      const t=Math.min(.09,.13*w,.13*d);
      corners((x,z)=>{
        oak(x,h/2,z,t,h,t);
        block('iron',iron,x,.064,z,t+.014,.049,t+.014);
      });
      boards(h,seat?3:5);
      if(seat){
        for(const x of [-.42*w,.42*w])oak(x,h+.23,-.42*d,t,.54,t);
        for(const y of [.24,.46])oak(0,h+y,-.42*d,w,.11,t);
      }else{
        if(tier!=='base')corners((x,z)=>round('iron',bronze,x,h+.041,z,.022,.012,8));
        for(const i of [-1,1]){
          oak(0,h-.096,i*.42*d,w*.84,.112,.049);
          oak(i*.42*w,h-.096,0,.049,.112,d*.84);
        }
      }
      break;
    }
    case 'barrel':{
      const r=Math.min(w,d)*.429,h=r*2.9;
      round('oak',timber,0,h*.5,0,r,h,18,.15*r);
      round('oak',darkOak,0,h+.001,0,r*.91,.012,18);
      for(let i=-2;i<=2;i++){
        const z=i*r*.32;
        oak(0,h+.014,z,2*Math.sqrt(.71*r*r-z*z),.015,r*.305,.003);
      }
      for(const t of [.09,.33,.67,.91])
        round('iron',iron,0,h*t,0,r*(1.045+.3*Math.min(t,1-t)),h*.06,18);
      break;
    }
    case 'column':{
      const r=Math.min(w,d)*.5;
      for(const y of [.09,2.24])block('stone',0x978e7a,0,y,0,w,.18,d,.027);
      for(let i=0;i<6;i++)round('stone',i%2?0xa29785:0x938777,0,.18+(i+.5)*1.97/6,0,r*(.69-i*.012),1.97/6,16);
      for(const y of [.24,.35,1.98,2.09])round('stone',0xb7aa93,0,y,0,.85*r,.1);
      break;
    }
    case 'bed':{
      corners((x,z)=>oak(x,.23,z,.09,.46,.09));
      oak(0,.27,0,w,.15,d);
      oak(0,.54,-d*.48,w,.65,.085);
      block('cloth',0xbca482,0,.40,0,w*.95,.18,d*.94,.04);
      block('cloth',0x614040,0,.49,d*.12,w*.98,.113,d*.69,.027);
      block('cloth',0x8c5a40,0,.55,-d*.17,w,.054,d*.10);
      block('cloth',0xd1b995,0,.53,-d*.34,w*.67,.15,d*.17,.043);
      break;
    }
    case 'chest':
    case 'crate':{
      const chest=kind==='chest',h=Math.min(.82,d*(chest?.82:1));
      block('oak',darkOak,0,h/2,0,w,h,d);
      const strap=chest?'iron':'oak',metal=chest?iron:timber;
      if(chest){
        oak(0,h+.072,0,w,.14,d*.93,.04);
        oak(0,h+.15,0,w,.078,d*.73,.028);
        block('iron',bronze,0,h*.81,d*.515,.122,.18,.045);
        block('iron',0x211b1b,0,h*.81,d*.515+.025,.031,.072,.016);
      }else boards(h,4);
      for(const s of [-1,1]){
        const end=s*.375*w;
        for(const side of [-1,1])
          block(strap,metal,end,h*.5,side*d*.5,.07,h,.04);
        block(strap,metal,end,h+(chest?.095:0),0,.072,chest?.204:.113,d+.02);
        block(strap,metal,0,(s<0?.08:.92)*h,0,w+.022,.06,d+.022);
        if(chest&&tier==='max')for(const y of [.12,.91])block('iron',bronze,end,h*y,d*.5+.023,.04,.04,.025);
      }
      break;
    }
  }
  return build();
}
