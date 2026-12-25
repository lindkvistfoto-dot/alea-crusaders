// The isolated showcase can also inspect the same meshes on a machine with
// no WebGL. This module is never imported by the game. Project each convex
// solid with the Pixi quaternion and shade its visible triangles directly.
import {Vector3,Quaternion} from '@pixi/3d';
import {solid} from '../../src/features/dice/initiative/solids.js';
import {inlay,stoneTint} from '../../src/features/dice/initiative/inlay.js';
import {landing,physicalDice,tumble} from '../../src/features/dice/initiative/pixi-dice.js';

function referenceModel(type){
  const model=solid(type);
  const texture=inlay(type,model.faces);
  const atlas=texture.source.resource;
  model.side=atlas.width;
  model.mask=atlas.getContext('2d').getImageData(0,0,atlas.width,atlas.height).data;
  texture.destroy(true);
  return model;
}

function project(image,die,i,t,x,y,size,opacity){
  const {model,rest,tint}=die;
  const {positions,normals,uvs,indices,side,mask}=model;
  const {width,height,data}=image;
  const q=new Quaternion(),v=new Vector3();
  const offset=tumble(q,rest,i,t);
  const r=size*(1+offset.height/820);
  const xy=die.xy;
  for(let k=0;k<positions.length;k+=3){
    v.fromArray(positions,k).applyQuaternion(q);
    xy[k]=x+v.x*r;xy[k+1]=y-v.y*r;
  }
  const ivory=tint[0]>200;
  for(let j=0;j<indices.length;j+=3){
    const a=indices[j],b=indices[j+1],c=indices[j+2];
    const ax=xy[a*3],ay=xy[a*3+1];
    const bx=xy[b*3]-ax,by=xy[b*3+1]-ay,cx=xy[c*3]-ax,cy=xy[c*3+1]-ay;
    const det=bx*cy-cx*by;
    if(det>=-1e-6)continue;
    const xmin=Math.max(0,Math.ceil(ax+Math.min(0,bx,cx)));
    const xmax=Math.min(width-1,Math.floor(ax+Math.max(0,bx,cx)));
    const ymin=Math.max(0,Math.ceil(ay+Math.min(0,by,cy)));
    const ymax=Math.min(height-1,Math.floor(ay+Math.max(0,by,cy)));
    const sum=k=>normals[a*3+k]+normals[b*3+k]+normals[c*3+k];
    v.set(sum(0),sum(1),sum(2)).normalize().applyQuaternion(q);
    const key=Math.max(0,-v.x*.45+v.y*.63+v.z*.63);
    const shine=85*Math.pow(Math.max(0,-v.x*.235+v.y*.345+v.z*.908),24);
    const light=.44+.77*key+.15*Math.max(0,v.x);
    const u=uvs[a*2],du=uvs[b*2]-u,eu=uvs[c*2]-u;
    const h=uvs[a*2+1],dh=uvs[b*2+1]-h,eh=uvs[c*2+1]-h;
    for(let py=ymin;py<=ymax;py++)for(let px=xmin;px<=xmax;px++){
      const s=((px-ax)*cy-(py-ay)*cx)/det;
      const f=((py-ay)*bx-(px-ax)*by)/det;
      if(s<0||f<0||s+f>1)continue;
      const m=4*(Math.floor((u+s*du+f*eu)*side)+side*Math.floor((h+s*dh+f*eh)*side));
      const gold=mask[m+1]/255,ink=mask[m+2]/255;
      const grain=(1-gold-ink)*light*(ivory?.76+mask[m]/765:.48+mask[m]/310);
      const leaf=gold*light,glint=shine*(1+gold*.9)*(1-ink);
      const p=4*(py*width+px);
      data[p]=tint[0]*grain+238*leaf+ink*(ivory?41:255)+glint;
      data[p+1]=tint[1]*grain+171*leaf+ink*(ivory?25:232)+glint;
      data[p+2]=tint[2]*grain+85*leaf+ink*(ivory?13:184)+glint;
      data[p+3]=255*opacity;
    }
  }
}

export function referenceDice(){
  const models=new Map();
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.className='arcane-initiative-dice';
  canvas.setAttribute('aria-hidden','true');
  let dice,image;
  function render(){ctx.putImageData(image,0,0);image.data.fill(0)}
  return {
    canvas,lost:()=>false,render,
    attach(host,entries,width,height=width){
      canvas.width=width;canvas.height=height;
      image=ctx.createImageData(width,height);
      dice=physicalDice(entries).map((entry,i)=>{
        const {type='d10',value=entry.die}=entry;
        if(!models.has(type))models.set(type,referenceModel(type));
        const model=models.get(type),face=model.faces.find(f=>f.value===value);
        const rgb=stoneTint(entry.base);
        return {entry,model,rest:landing(type,face,i),xy:new Float32Array(model.positions.length),
          tint:[rgb>>16,rgb>>8&255,rgb&255]};
      });
      host.append(canvas);
    },
    preview(t){
      dice.forEach((die,i)=>{
        const {x,y,size}=die.entry;
        project(image,die,i,t,x,y,size,1);
      });
      render();
    },
    pose(i,value,t,x,y,size,opacity){
      project(image,dice[i],i,t,x,y,size*1.15,opacity);
      return {x,y};
    },
    dispose(){canvas.remove();models.clear();image=dice=null}
  };
}
