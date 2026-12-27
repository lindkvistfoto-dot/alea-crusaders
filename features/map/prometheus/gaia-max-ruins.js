import {Material3D} from '@pixi/3d';
import {ruins,ruinBatch} from './gaia-ruins.js';
import {maxMasonry,wetLeaf} from './gaia-max-material.js';
import {ruinStone} from './gaia-ruin-finish.js';
import {ivy} from './gaia-max-ivy.js';

const moss=[0x36431d,0x4e6025,0x686f2c,0x727d33,0x465923].map(rgb=>
  [16,8,0].map(shift=>((rgb>>shift&255)/255)**2.2));
const lerp=(a,b,t)=>a+(b-a)*t;
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
const clamp=x=>Math.max(0,Math.min(x,1));

// Soot blackens several courses together. A plume widens and drifts with
// height, leaving streaks of ash where wind and rain have stripped it.
function smoke(geometry,phase){
  const {positions:p,attributes}=geometry,col=attributes.aColor.buffer.data;
  const xw=Math.sin(phase*29),zw=Math.cos(phase*29);
  const drift=.14*Math.sin(phase*34),centre=.29*Math.sin(phase*13);
  const strength=.29+.58*(.5+.5*Math.cos(phase*37));
  for(let i=0,k=0;i<p.length;i+=3,k+=4){
    const x=p[i],y=p[i+1],z=p[i+2];
    if(y<.09)continue;
    const u=x*xw+z*zw,v=x*zw-z*xw;
    const streak=.068*Math.sin(28*u+4*y)+.037*Math.sin(57*v+13*y+19*u);
    const d=Math.abs(u-centre-y*drift+.063*Math.sin(y*4+phase*18)+streak);
    const width=.16+.096*y;
    const smoke=clamp(1.46-d/width)*strength*clamp((y-.09)*3)*clamp(1-.21*y+streak);
    col[k]*=1-.98*smoke;
    col[k+1]*=1-.93*smoke;
    col[k+2]*=1-.84*smoke;
  }
}

// Work from the actual chisel cuts and joints of the ordinary ruin. The
// block faces bulge slightly between the bevels, except where an oblique
// fissure cuts into the surface and shadows its own edges.
function weather({point,stone,rand,h},phase,tier){
  const full=tier==='max',simple=tier==='base';
  const leaf=ruinBatch();
  const between=(a,b)=>a+(b-a)*rand();
  const habit=.27+.51*rand();
  let main=true;

  function cushion(which,anchor,radius,height){
    const [x,y,z]=anchor;
    const edge=[],rim=[],axis=between(.45,.94);
    for(let i=0;i<7;i++){
      const a=i*Math.PI*2/7;
      const dx=radius*between(.69,1.14)*Math.cos(a);
      const dz=radius*between(.69,1.14)*Math.sin(a)*axis;
      edge.push(point(x+dx,y-height*1.3,z+dz,.36));
      rim.push(point(x+dx*.84,y+height*between(.16,.76),z+dz*.83,between(.64,1)));
    }
    const crown=point(x,y+height,z,1.21);
    stone.belt(edge,rim,which);
    for(let i=0;i<7;i++){
      const a=rim[i],b=rim[(i+1)%7];
      stone.face([crown,b,a],which);
      if(!full||radius<.035||rand()>.66)continue;
      const p=mix(a,crown,rand()*.83);
      const end=point(p[0]+between(-.008,.008),p[1]+between(.004,.016),p[2]+.003,1.46);
      const base=point(p[0]+.006,p[1]-.001,p[2]-.004,.5);
      stone.face([base,end,p],which);
      stone.face([p,end,base],which);
    }
  }

  // Shear the free end of the course and break the top diagonally. Move
  // all the rings together so the bevel stays attached to the new edge.
  function fracture(bottom,foot,side,crown,w,dy,cap,first,last){
    if(!first&&!last&&!cap)return;
    const mass=bottom.reduce((a,b,i)=>mix(a,b,1/(i+1)));
    const edge=first&&last?rand()<.5:first;
    const severity=between(.22,1)*(cap?1:.66)*clamp((mass[1]+.28)*1.3);
    const lean=between(-.056,.056)*severity;
    const roll=rand()<.5;
    for(let i=0;i<8;i++){
      const end=i===0||i>4,front=i>2&&i<7;
      const damage=severity*(end===edge?1:.06)*(front===roll?1:.41)*between(.84,1.08);
      const shift=(v,loss,gain,drop)=>point(
        lerp(v[0],mass[0],loss)+lean*gain,
        Math.max(mass[1]+.012,v[1]-drop),
        lerp(v[2],mass[2],loss)-lean*gain*.73,v[3]);
      const cut=damage*Math.min(.46,.19/Math.max(.1,w));
      const chip=Math.min(dy*.34,dy*damage*(cap?.42:.24));
      foot[i]=shift(foot[i],cut*.09,0,0);
      side[i]=shift(side[i],cut*.72,.85,chip*.93);
      crown[i]=shift(crown[i],cut,1,chip);
      side[i][1]=Math.max(foot[i][1]+dy*.075,side[i][1]);
      crown[i][1]=Math.min(h,Math.max(side[i][1]+dy*.06,crown[i][1]));
    }
  }

  function block({bottom,foot,side,crown,colour,shade,cap,dy,w,first,last}){
    fracture(bottom,foot,side,crown,w,dy,cap,first,last);
    const muted=rand()>.21;
    const tint=muted?[colour[0]*.78,colour[1]*.86,colour[2]*.94]:colour;
    const light=shade*between(.80,1.08);
    const top=crown.reduce((a,b,i)=>mix(a,b,1/(i+1)));
    top[1]=Math.min(h,top[1]+Math.min(.008,dy*.04));
    top[3]=cap?1.06:.68;
    const wet=rand()<habit;
    const tintEdge=wet?moss[Math.floor(rand()*moss.length)]:tint;
    stone.face(bottom,tint,.27*light);
    // Keep the eroded skyline and the recessed mortar. On the lightest
    // mesh a darkened lower ring replaces chisel cuts and individual pits.
    if(simple){
      stone.belt(bottom,side,tint,light);
      stone.belt(side,crown,wet?mix(tint,tintEdge,.55):tint,light);
      stone.face(crown.reverse(),tint,light);
      return;
    }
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
      const cut=span>.145&&rand()<(cap?.72:.36);
      const slit=Math.min(.06,.006/span)*between(.68,1.77);
      const path=full?(cut?[0,.16,middle-slit,middle,middle+slit,.86,1]:[0,.25,middle,.85,1]):
        (cut?[0,middle-slit,middle,middle+slit,1]:[0,middle,1]);
      const width=Math.min(.027,dy*.117,span*.082);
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
        const peak=edge?lip:offset(lip,-width*(crack?1.9:rand()),-width*(crack?1.24:rand()),crack?.45:between(.8,1.04));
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
      const exposed=cap||first||last;
      const count=full?(cap?12:exposed?6:2):(cap?4:exposed?2:0);
      for(let j=0;j<count;j++){
        const side=mix(base,crown[index+(j%2)],rand()*.65);
        const anchor=mix(side,top,rand()*(cap?.91:.095));
        const radius=Math.min(.29*w,between(.021,cap?.109:exposed?.073:.033));
        cushion(moss[Math.floor(rand()*moss.length)],anchor,radius,radius*between(.18,.42));
      }
    }
  }

  // The missing end stones have slipped into the bank. Embed their
  // broadest side and give the two exposed fractures different inclines.
  function fallen(at,{left,right}){
    const sign=rand()<.5?1:-1;
    const anchor=clamp((left+right)*.5+.5)-.5;
    const side=anchor<0?1:-1;
    const count=rand()<.46?2:1;
    for(let i=0;i<count;i++){
      const u=anchor+side*(i*.38-.18),v=sign*(i?.54:.405);
      const angle=between(-1.6,1.6),c=Math.cos(angle),s=Math.sin(angle);
      const w=i?.119:between(.16,.225),d=between(.089,.146);
      const height=i?.217:between(.25,.37);
      const shape=[[-.88,-1],[.57,-1],[1,-.53],[.85,.88],[.67,1],[-.65,.91],[-1,.73],[-1,-.71]];
      const bottom=[],foot=[],upper=[],crown=[];
      for(const [a,b] of shape){
        const corner=(k,y,j,g)=>at(u+c*a*w*k-s*b*d*k+j,y,v+s*a*w*k+c*b*d*k+j*.62,g);
        const y=height*(.73+.25*a+between(-.108,.108));
        bottom.push(corner(.89,-.061,0,.33));
        foot.push(corner(1,.018,0,.67));
        upper.push(corner(between(.84,1.09),y*.84,.034,.88));
        crown.push(corner(between(.59,.87),y,.042,between(.78,1.1)));
      }
      const colour=[.126,.114,.098];
      stone.belt(bottom,foot,colour,.48);
      stone.belt(foot,upper,colour,.81);
      stone.belt(upper,crown,colour);
      const top=at(u+.035,height*.74,v+.021,1.16);
      for(let j=0;j<8;j++){
        stone.face([top,crown[(j+1)%8],crown[j]],colour,between(.77,1.04));
        if(!simple&&rand()<.38)cushion(moss[j%moss.length],mix(top,crown[j],.44),between(.03,.055),.012);
      }
    }
  }
  function grow(at,courses){
    ivy({at,courses,leaf,rand,dense:main&&(phase<.325||phase>.88),tier});
    if(main&&h>.8&&rand()<.78)fallen(at,courses[0]);
    main=false;
  }
  function emit(root){
    stone.emit(root,0,false,{label:'GAIA MAX · masonry',material:()=>{
      const material=new Material3D({roughness:.84,metallic:0,vertexColors:true,extraBits:simple?[]:[full?maxMasonry:ruinStone]});
      if(!simple)material.data.ruinPhase=phase;
      return material;
    }});
    smoke(root.children[0].geometry,phase);
    leaf.emit(root,0,false,{label:'GAIA MAX · ivy',material:()=>{
      const material=new Material3D({roughness:full?.48:.68,metallic:0,vertexColors:true,extraBits:full?[wetLeaf]:[]});
      material.state.culling=false;
      return material;
    }});
  }
  return {block,grow,emit};
}

export function maxRuins(cell,tier='max'){
  return ruins(cell,args=>weather(args,(cell.seed>>>0)%997/997,tier));
}
