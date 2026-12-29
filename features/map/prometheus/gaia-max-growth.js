import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {wetLeaf,breeze} from './gaia-max-material.js';
import {verge} from './gaia-max-verge.js';

const tau=Math.PI*2,edge=Math.sqrt(3)/2;
const reach=(x,z)=>Math.max(Math.abs(x),Math.abs(x)*.5+Math.abs(z)*edge);
const rgb=value=>[16,8,0].map(shift=>((value>>shift&255)/255)**2.2);
const hedge=[0x315126,0x456228,0x3c5a27,0x52632b,0x30542b,0x364819].map(rgb);
const newLeaf=[0x7d9133,0x63893d,0x799142,0x9ca145].map(rgb);
const grass=[0x687d33,0x53752e,0x8c9d46,0x455722,0x879a3d,0x6a802e].map(rgb);
const moss=[0x626925,0x4d6121,0x6a7527,0x506721,0x3e551e].map(rgb);
const bloom=[0xeee3bf,0xe8c65c,0x9d96cb,0xe7dcb9,0x9d6476].map(rgb);
const bark=rgb(0x5c432a),gold=rgb(0xcb933c),water=rgb(0xbbd8dd);

// A clump shares one material with its stems, flowers and beads of dew.
function batch(capacity,tier){
  let pos=new Float32Array(3*capacity),norm=new Float32Array(3*capacity);
  let colors=new Float32Array(4*capacity),indices=new Uint32Array(2*capacity);
  let sway=new Float32Array(2*capacity);
  let vertices=0,count=0;
  function grow(a){
    const b=new a.constructor(a.length*2);
    b.set(a);
    return b;
  }
  function face(p,tint,gain=1,strip=false){
    const a=p[0],b=p[1],c=p[2];
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
    const u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
    let nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
    const length=Math.sqrt(nx*nx+ny*ny+nz*nz);
    if(length<1e-10)return;
    // A slim leaf transmits light to its underside. Soften the normals
    // towards the upper hemisphere, retaining the crease at its midrib.
    const flip=ny<0?-1:1;
    nx*=flip;ny=ny*flip+length*.26;nz*=flip;
    const inv=1/Math.sqrt(nx*nx+ny*ny+nz*nz);
    const start=vertices;
    if((start+p.length)*3>pos.length){pos=grow(pos);norm=grow(norm);colors=grow(colors);sway=grow(sway);}
    if(count+3*(p.length-2)>indices.length)indices=grow(indices);
    for(let i=0;i<p.length;i++){
      const pt=p[i],k=gain*(pt[3]??1),j=vertices*3,l=vertices*4;
      pos[j]=pt[0];pos[j+1]=pt[1];pos[j+2]=pt[2];
      norm[j]=nx*inv;norm[j+1]=ny*inv;norm[j+2]=nz*inv;
      colors[l]=Math.min(1,k*tint[0]);colors[l+1]=Math.min(1,k*tint[1]);
      colors[l+2]=Math.min(1,k*tint[2]);colors[l+3]=1;
      sway[2*vertices]=pt[4]??0;
      sway[2*vertices+1]=pt[5]??0;
      vertices++;
    }
    for(let i=2;i<p.length;i++){
      indices[count++]=strip?start+i-2+(i&1):start;
      indices[count++]=strip?start+i-1-(i&1):start+i-1;
      indices[count++]=start+i;
    }
  }
  function build(){
    const root=new Container3D();
    if(!count)return root;
    const geometry=new Geometry3D({dynamic:true,positions:pos.slice(0,vertices*3),normals:norm.slice(0,vertices*3),
      colors:colors.slice(0,vertices*4),indices:vertices>65535?indices.slice(0,count):new Uint16Array(indices.subarray(0,count)),
      uvs:sway.slice(0,vertices*2),interleave:false,quantizeNormals:false});
    const extraBits=tier==='max'?[wetLeaf,breeze]:tier==='3d'?[breeze]:[];
    const material=new Material3D({vertexColors:true,metallic:0,roughness:.65,extraBits});
    if(tier!=='base')material.data.gaiaSeconds=0;
    material.state.culling=false;
    const mesh=root.addChild(new Mesh3D({geometry,material,castShadow:true,receiveShadow:true}));
    mesh.label='GAIA MAX · undergrowth';
    return root;
  }
  return {face,build};
}

function plant(cell,soilHeight,roadDistance,isPaved,face,absolute,tier){
  const full=tier==='max',basic=tier==='base';
  const {x:cx,z:cz,kind}=cell;
  const open=kind==='open',rubble=kind==='rubble';
  const X=absolute?cx:0,Z=absolute?cz:0;
  let seed=(cell.seed^0xb64d7c1d)>>>0;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=list=>list[Math.floor(rand()*list.length)];
  const range=(a,b)=>a+(b-a)*rand();
  const floor=(x,z)=>soilHeight(x+cx,z+cz);
  const lane=(x,z)=>roadDistance(x+cx,z+cz);
  const stone=(x,z)=>isPaved?.(x+cx,z+cz);
  const cap=open?.31:rubble?.52:.88;
  function point(x,y,z,lum=1){
    let scale=(edge-.001)/Math.max(edge-.001,reach(x,z));
    if(open&&x*x+z*z<.52**2)scale=.52/Math.sqrt(x*x+z*z);
    const u=x*scale,v=z*scale;
    // Measure the safety envelope from the actual slope, including the
    // downhill tip of a seed head. The banks now rise over 20 cm.
    const base=floor(u,v),height=Math.min(open?Math.min(cap,.153+base):cap,y);
    // Pin the roots, the boundary and the clear radius around a figure.
    // UVs store phase in world space and maximum deflection in metres.
    const free=Math.min(edge-reach(u,v),open?Math.hypot(u,v)-.52:1);
    const bend=basic?0:Math.max(0,Math.min(.039,.87*free,(height-base-.018)*.16));
    return [X+u,height,Z+v,lum,(cx+u)*2.71+(cz+v)*1.62,bend];
  }
  // Shoot coordinates are local to the root, rotated along its growth.
  function frame(x,y,z,angle){
    const c=Math.cos(angle),s=Math.sin(angle);
    return (u,h,v,k)=>point(x+c*u-s*v,y+h,z+s*u+c*v,k);
  }
  function offset([x,y,z],dx,dy,dz,k){
    return point(x-X+dx,y+dy,z-Z+dz,k);
  }
  function dew([x,y,z]){
    if(!full)return;
    x-=X;z-=Z;
    const d=range(.0014,.0038);
    const top=point(x,y+d*1.72,z,1.34),bottom=point(x,y-d*.22,z,.48);
    const rim=[point(x+d,y+.65*d,z),point(x,y+.67*d,z+d),point(x-d,y+.63*d,z),point(x,y+.68*d,z-d)];
    for(let i=0;i<4;i++){
      const a=rim[i],b=rim[(i+1)%4];
      face([a,b,top],water);face([a,b,bottom],water);
    }
  }
  function stem(a,b,d,color,k=1){
    face([offset(a,-d,0,0,.54),offset(a,d,0,0,.54),offset(b,d*.53,0,0),offset(b,-d*.53,0,0)],color,k);
    face([offset(a,0,0,-d,.55),offset(a,0,0,d,.55),offset(b,0,0,d*.53),offset(b,0,0,-d*.53)],color,k);
  }
  function leaf(at,length,width,rise,dip,color,light,bead,leaflet=false){
    const tilt=width*range(-.55,.55);
    const a=at(0,0,0,.42),b=at(length*.49,rise*.55,0,1.22),tip=at(length,rise-dip,0,1.08);
    for(const s of [-1,1]){
      const belly=at(length*.38,rise*.45-width*.33+s*tilt,width*s,.79);
      if(basic){
        face([a,belly,tip],color,light);
        continue;
      }
      if(leaflet||!full){
        face([a,belly,tip,b],color,light);
        continue;
      }
      const shoulder=at(length*.77,rise*.76-width*.26+s*tilt*.6,width*.68*s,.89);
      face([a,belly,b],color,light);
      face([belly,shoulder,tip,b],color,light);
    }
    if(bead)dew(tip);
  }
  // Branches form an asymmetric crown. New leaves catch the light above
  // the progressively darker wood, with pairs turning along each shoot.
  function shrub(x,y,z,H){
    const hue=pick(hedge),fresh=pick(newLeaf);
    const base=point(x,y-.025,z),knee=point(x+.016,y+H*.23,z-.015);
    stem(base,knee,H*.036,bark);
    const count=Math.floor(basic?range(5,8):full?range(12,18):range(9,13)),phase=rand()*tau;
    const width=range(.62,.85),height=range(.79,1.02);
    for(let i=0;i<count;i++){
      const angle=phase+i*2.39996+rand()*.23,at=frame(x,y,z,angle);
      const spread=H*width*(.12+.94*Math.sqrt(i/count))*range(.82,1.02);
      const h=H*height*Math.sqrt(1-.91*i/count)*range(.89,1.11);
      const elbow=at(spread*.52,h*.5,H*.07);
      stem(knee,elbow,H*.013,bark,.66);
      for(let j=0;j<(basic?1:3);j++){
        const side=j===0?0:j===1?-1:1;
        const u=spread*(side?.79:1),v=H*side*range(.12,.29),high=h*(side?range(.68,.92):1);
        const end=at(u,high,v);
        stem(elbow,end,H*.006,bark,.88);
        const number=full?8+Math.floor(rand()*6):basic?5:7;
        for(let l=0;l<number;l++){
          const t=.05+.94*l/number;
          const root=at(spread*.52*(1-t)+u*t,h*.5*(1-t)+high*t,H*.07*(1-t)+v*t);
          const f=frame(root[0]-X,root[1],root[2]-Z,angle+l*2.4+rand()*.72);
          const size=H*range(.098,.191)*(1-.21*t)*(full?1:basic?1.9:1.28);
          const light=(.42+.49*high/H+.38*t)*range(.72,1.31);
          const tint=t>.65&&rand()<.4?fresh:rand()<.6?hue:pick(hedge);
          leaf(f,size,size*range(.22,.37),size*range(.23,.93),size*range(.16,.76),tint,light,rand()<.027);
        }
      }
    }
  }
  function fern(x,y,z,H){
    const green=pick(hedge),young=pick(newLeaf),start=rand()*tau;
    for(let branch=0;branch<7;branch++){
      const angle=start+branch*2.39996,at=frame(x,y,z,angle);
      const spread=H*range(.63,1.36),h=H*range(.51,.89),lift=H*range(-.25,.25);
      const curve=t=>at(spread*t,h*t*(2.08-1.42*t)+lift*t,t*t*.04);
      let last=curve(0);
      for(let i=1;i<=9;i++){
        const t=i/9,q=curve(t);
        stem(last,q,H*(.006-.004*t),green,.66+t*.5);
        last=q;
        for(const side of [-1,1]){
          const length=H*(.12+.18*Math.sin(t*2.9))*(1-.69*t)*range(.76,1.13);
          const at=frame(q[0]-X,q[1],q[2]-Z,angle+side*range(.91,1.32));
          leaf(at,length,length*.19,length*(.63-.43*t),length*.48,
            branch<2?young:green,.51+t*.61,rand()<.022,true);
        }
      }
    }
  }
  function cushion(x,y,z,w){
    const hue=pick(moss),n=8;
    const at=frame(x,y,z,tau*rand()),h=w*range(.15,.36);
    const centre=at(0,h,0,1.13),ring=[],foot=[];
    for(let i=0;i<n;i++){
      const a=tau*(i+rand()*.32)/n;
      const u=w*Math.cos(a)*range(.73,1.1),v=w*Math.sin(a)*range(.55,.89);
      foot.push(at(u,-.023,v,.25));
      ring.push(at(u*.74,h*range(.48,1),v*.74,range(.56,1.26)));
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      face([foot[i],foot[j],ring[j],ring[i]],hue);
      face([ring[i],ring[j],centre],hue);
      if(rand()<.6)face([ring[i],offset(ring[i],.006,0,-.005),offset(ring[i],.003,range(.004,.016),-.008,1.52)],pick(moss));
    }
  }
  function flowering(x,y,z,h){
    const petals=pick(bloom);
    let last;
    for(let j=0;j<5;j++){
      const at=frame(x,y,z,j*2.4),H=h*range(.55,1.03);
      const end=at(h*range(.08,.38),H,0);
      stem(at(0,-.013,0),end,.0018,grass[1]);
      const size=range(.009,.016);
      for(let k=0;k<5;k++){
        const f=frame(end[0]-X,end[1],end[2]-Z,k*tau/5);
        face([end,f(size,.005,-size*.46),f(size*1.23,.006,0),f(size,.005,size*.46)],petals,.76);
      }
      last=frame(end[0]-X,end[1]+.003,end[2]-Z,j*1.73);
      face([last(.004,0,.004),last(.004,0,-.004),last(-.004,0,-.004),last(-.004,0,.004)],gold);
    }
    return last;
  }

  verge({cell,point,frame,dew,face,stem,lane,stone,floor,pick,rand,range,reach,flowering,cushion},tier);
  if(open)return;

  // Layer woody plants behind the low verge. Keep the exposed side of
  // the cart wreck clear so its spoke ends and fractured rim remain visible.
  const wheel=cell.q===2&&cell.r===2;
  const shelter=[];
  for(let side=0;side<6;side++)if(!(cell.neighbors&(1<<side)))shelter.push(side);
  const crowns=!basic&&rand()<.68?2:1,roots=[];
  const fronds=basic?0:full?2:1;
  let ferns=0;
  for(let i=0;i<42;i++){
    const angle=i<18&&shelter.length?pick(shelter)*tau/6+range(-.37,.37):tau*rand();
    const r=range(.34,.71),x=r*Math.cos(angle),z=r*Math.sin(angle);
    if(wheel&&z>-.42||stone(x,z))continue;
    const y=floor(x,z);
    if(r<.61&&roots.length<crowns&&roots.every(([a,b])=>(x-a)**2+(z-b)**2>.42**2)){
      const H=Math.min(cap-y-.045,(rubble?.43:.77)*range(.74,1));
      if(H>.24){
        shrub(x,y,z,H);
        roots.push([x,z]);
      }
    }else if(ferns<fronds&&rand()<.16){
      fern(x,y,z,range(.22,.41));
      ferns++;
    }
    if(roots.length===crowns&&ferns===fronds)break;
  }
}

export function growth(cell,soilHeight,roadDistance,isPaved,tier='max'){
  const mesh=batch(tier==='max'?30000:tier==='3d'?15000:2000,tier);
  plant(cell,soilHeight,roadDistance,isPaved,mesh.face,false,tier);
  return mesh.build();
}

// The low verge needs no camera cutaway. Batch it across open cells while
// taller plants are attached to the individual ruin that shelters them.
export function openGrowth(cells,soilHeight,roadDistance,isPaved,tier='max',parts=1){
  const mesh=batch(Math.ceil((tier==='max'?290000:tier==='3d'?110000:24000)/parts),tier);
  for(const cell of cells)if(cell.kind==='open')plant(cell,soilHeight,roadDistance,isPaved,mesh.face,true,tier);
  return mesh.build();
}
