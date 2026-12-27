import {Material3D} from '@pixi/3d';
import {ruins,ruinBatch} from './gaia-ruins.js';
import {maxMasonry,wetLeaf} from './gaia-max-material.js';
import {ivy} from './gaia-max-ivy.js';

const moss=[0x495723,0x596728,0x686f2c,0x707633,0x4e642e].map(rgb=>
  [16,8,0].map(shift=>((rgb>>shift&255)/255)**2.2));
const lerp=(a,b,t)=>a+(b-a)*t;
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));

// Work from the actual chisel cuts and joints of the ordinary ruin. The
// block faces bulge slightly between the bevels, except where an oblique
// fissure cuts into the surface and shadows its own edges.
function weather({point,stone,rand,h},phase){
  const leaf=ruinBatch();
  const between=(a,b)=>a+(b-a)*rand();
  const habit=.22+.47*rand();

  function cushion(which,anchor,radius,height){
    const [x,y,z]=anchor;
    const edge=[],rim=[];
    for(let i=0;i<7;i++){
      const a=i*Math.PI*2/7;
      const dx=radius*between(.69,1.14)*Math.cos(a);
      const dz=radius*between(.69,1.14)*Math.sin(a);
      edge.push(point(x+dx,y-height*.65,z+dz,.36));
      rim.push(point(x+dx*.84,y+height*between(.16,.76),z+dz*.83,between(.64,1)));
    }
    const crown=point(x,y+height,z,1.21);
    stone.belt(edge,rim,which);
    for(let i=0;i<7;i++)stone.face([crown,rim[(i+1)%7],rim[i]],which);
  }

  function block({bottom,foot,side,crown,colour,shade,cap,dy,w}){
    const muted=rand()>.21;
    const tint=muted?[colour[0]*.78,colour[1]*.86,colour[2]*.94]:colour;
    const light=shade*between(.80,1.08);
    const top=crown.reduce((a,b,i)=>mix(a,b,1/(i+1)));
    top[1]=Math.min(h,top[1]+Math.min(.008,dy*.04));
    top[3]=cap?1.06:.68;
    const wet=rand()<habit;
    const tintEdge=wet?moss[Math.floor(rand()*moss.length)]:tint;
    stone.face(bottom,tint,.27*light);
    stone.belt(bottom,foot,tint,.63*light);
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      const a=foot[i],b=foot[j],c=side[i],d=side[j];
      const dx=b[0]-a[0],dz=b[2]-a[2],span=Math.hypot(dx,dz);
      if(span<.064||dy<.052){
        stone.face([a,c,d,b],tint,light*.77);
        stone.face([c,crown[i],crown[j],d],tint,light*.86);
        stone.face([top,crown[j],crown[i]],tint,light);
        continue;
      }
      const nx=dz/span,nz=-dx/span;
      const middle=between(.33,.69);
      const cut=span>.145&&rand()<(cap?.55:.31);
      const slit=Math.min(.06,.006/span)*between(.68,1.77);
      const path=cut?[0,.16,middle-slit,middle,middle+slit,.86,1]:[0,.25,middle,.85,1];
      const width=Math.min(.017,dy*.071,span*.048);
      const kink=between(-.082,.082);
      let prev;
      for(const u of path){
        const edge=u===0||u===1;
        const crack=cut&&u===middle;
        const low=mix(a,b,u),high=mix(c,d,u);
        const t=u<.20||u>.80?u:u+kink;
        const centre=mix(mix(a,b,t),mix(c,d,t),edge?.5:between(.39,.69));
        const lip=mix(crown[i],crown[j],u);
        const offset=(v,k,y,gain)=>point(v[0]+nx*k,v[1]+y,v[2]+nz*k,gain);
        const upper=edge?high:offset(high,width*between(-.55,.63),-width*rand(),between(.76,1));
        const peak=edge?lip:offset(lip,-width*rand(),-width*rand(),between(.8,1.04));
        const seam=crack?-width*1.78:edge?0:width*between(.22,.85);
        const mid=offset(centre,seam,0,crack?.19:edge?.81:between(.88,1.17));
        const base=offset(low,crack?-width*.73:0,0,crack?.36:.57);
        const rim=crack?offset(upper,-width*1.17,-.007,.39):upper;
        const level=[base,mid,rim,peak];
        if(prev){
          for(let k=0;k<3;k++){
            const l=k===0?.81:1;
            const faceHue=k===2&&wet&&rand()<.19?tintEdge:tint;
            stone.face([prev[k],prev[k+1],level[k+1]],faceHue,light*l);
            stone.face([prev[k],level[k+1],level[k]],faceHue,light*l);
          }
          stone.face([top,level[3],prev[3]],tint,light);
        }
        prev=level;
      }
    }
    // Colonies spread unevenly on the exposed upper surface. Lower shelves
    // retain only a small strip on the rainward face of the block.
    if(wet&&w>.13&&dy>.10){
      const index=rand()<.5?4:0,base=mix(crown[index],crown[index+1],between(.14,.86));
      for(let j=0;j<(cap?8:3);j++){
        const side=mix(base,crown[index+(j%2)],rand()*.65);
        const anchor=mix(side,top,rand()*(cap?.91:.15));
        const radius=Math.min(.26*w,between(.019,cap?.11:.033));
        cushion(moss[Math.floor(rand()*moss.length)],anchor,radius,radius*between(.18,.33));
      }
    }
  }

  function grow(at,courses){ivy({at,courses,leaf,rand});}
  function emit(root){
    stone.emit(root,0,false,{label:'GAIA MAX · masonry',material:()=>{
      const material=new Material3D({roughness:.84,metallic:0,vertexColors:true,extraBits:[maxMasonry]});
      material.data.ruinPhase=phase;
      return material;
    }});
    leaf.emit(root,0,false,{label:'GAIA MAX · ivy',material:()=>{
      const material=new Material3D({roughness:.48,metallic:0,vertexColors:true,extraBits:[wetLeaf]});
      material.state.culling=false;
      return material;
    }});
  }
  return {block,grow,emit};
}

export function maxRuins(cell){
  return ruins(cell,args=>weather(args,(cell.seed>>>0)%997/997));
}
