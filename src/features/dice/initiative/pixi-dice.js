import {Application} from 'pixi.js';
import {DirectionalLight,Geometry3D,Mesh3D,Quaternion,Vector3,View3D} from '@pixi/3d';
import motion from './motion.json' with {type:'json'};
import {solid} from './solids.js';
import {inlay,polished} from './inlay.js';

const front=new Vector3(0,0,1);
const spin=[-.107,.091,-.064,.078,-.134,.085];
const turn=new Quaternion();

// A roll is a presentation of one known value. In particular 00 + 0 is
// the only way to show 100. The units die has a zero where T10 has a ten.
export function physicalDice(entries){
  return entries.flatMap(entry=>{
    if(entry.type!=='d100')return [entry];
    const {value,x,size}=entry;
    if(!Number.isInteger(value)||value<1||value>100)throw new RangeError('Invalid T100');
    return [
      {...entry,x:x-size*1.03,value:Math.floor(value%100/10)*10},
      {...entry,x:x+size*1.03,type:'d0',value:value%10}
    ];
  });
}

// Rotate the actual labelled face towards +Z, then line up the printed
// vertical with +Y. Leave some adjacent facets visible even when settled.
export function landing(type,face,i){
  const q=new Quaternion().setFromUnitVectors(new Vector3(...face.normal),front);
  const up=new Vector3(...face.up).applyQuaternion(q);
  const angle=spin[i%spin.length];
  const cube=type==='d6'||type==='d3';
  const pitch=type==='d4'?-.48:cube?-.31:-.14;
  q.premultiply(turn.setFromAxisAngle(front,Math.atan2(up.x,up.y)+angle));
  return q.premultiply(turn.setFromEuler({x:pitch,y:angle*(cube?3.1:1.04),z:0})).normalize();
}

// Use the recorded six throws on the same timeline as the nameplates.
// Reuse scratch quaternions, and the same face alignment for the entire roll.
export function tumble(out,rest,i,t){
  const clip=motion[i%motion.length];
  const cursor=Math.min(1,Math.max(0,t/.78))*(clip.length-1);
  const a=clip[Math.floor(cursor)],b=clip[Math.ceil(cursor)],k=cursor%1;
  out.fromArray(a,3).normalize().slerp(turn.fromArray(b,3).normalize(),k).multiply(rest);
  if(t<0)out.premultiply(turn.setFromEuler({x:t*1.52,y:t*(i%2?.84:-1.32),z:t*(.82+.24*(i%6))}));
  const at=j=>a[j]+(b[j]-a[j])*k;
  return {dx:at(0),dy:at(1),height:Math.max(0,at(2)-33.2)};
}

export async function makePixiDice(){
  const app=new Application();
  const models=new Map();
  const dice=[];
  let width,height,closed=false,gl;
  function dispose(){
    if(closed)return;
    closed=true;
    for(const {mesh} of dice)mesh.destroy({material:true});
    for(const m of models.values()){
      m.geometry.destroy(true);m.texture.destroy(true);
    }
    models.clear();dice.length=0;
    if(app.renderer)app.destroy({removeView:true,releaseGlobalResources:false},{children:true});
  }
  // One short-lived, transparent WebGL2 layer. No ticker, second WebGPU
  // device, physics world or readback. The owner calls render at most once
  // per frame and can release it independently of the board and close-up.
  try{
    await app.init({preference:['webgl'],width:16,height:16,resolution:1,
      backgroundAlpha:0,antialias:true,autoStart:false,powerPreference:'low-power'});
    gl=app.renderer.gl;
    if(!gl?.getParameter(gl.VERSION).includes('WebGL 2'))throw new Error('Pixi dice require WebGL 2');
    const {canvas,renderer}=app;
    canvas.className='arcane-initiative-dice';
    canvas.setAttribute('aria-hidden','true');
    const view=new View3D({autoResize:true,cull:'off',toneMapping:'aces',
      environment:{skyColor:0xe1ecff,groundColor:0xc9a785,intensity:.52}});
    app.stage.addChild(view);
    const origin=new Vector3();
    view.camera.position.set(0,0,2400);
    view.camera.lookAt(origin);
    for(const [color,intensity,x,y,z] of [
      [0xffedce,3.8,-4,6,6],[0xc1dbff,1.14,5,1,2],[0xffcc79,3.9,1,5,-4]
    ]){
      const lamp=new DirectionalLight({color,intensity});
      view.root.addChild(lamp);
      lamp.position.set(x,y,z);lamp.lookAt(origin);
    }
    function model(type){
      if(!models.has(type)){
        const {faces,...data}=solid(type);
        const texture=inlay(type,faces);
        models.set(type,{faces,texture,geometry:new Geometry3D(data)});
      }
      return models.get(type);
    }
    function attach(host,entries,w,h=w){
      const list=physicalDice(entries);
      if(closed||!w||!h)throw new Error('Inactive dice layer');
      if(w!==canvas.width||h!==canvas.height)renderer.resize(w,h);
      width=w;height=h;
      view.camera.useOrthographic(w/2,1,4800);
      while(dice.length>list.length)dice.pop().mesh.destroy({material:true});
      list.forEach((entry,i)=>{
        const {type='d10',base,value=entry.die}=entry;
        const {geometry,faces,texture}=model(type);
        const face=faces.find(f=>f.value===value);
        if(!face)throw new RangeError('Invalid '+type+' face');
        let die=dice[i];
        if(!die||die.type!==type||die.base!==base){
          die?.mesh.destroy({material:true});
          const mesh=new Mesh3D({geometry,material:polished(texture,base),castShadow:false,receiveShadow:false});
          view.root.addChild(mesh);
          dice[i]=die={mesh,type,base};
        }
        die.entry=entry;die.rest=landing(type,face,i);
        die.mesh.visible=false;
      });
      canvas.dataset.palettes=[...new Set(list.map(e=>e.base))].sort().join(',');
      host.append(canvas);
    }
    const rotation=new Quaternion();
    function draw(i,t,x,y,size,opacity,preview){
      const {mesh,rest}=dice[i];
      const {dx,dy,height:lift}=tumble(rotation,rest,i,t);
      mesh.quaternion=rotation;
      const k=Math.min(1,Math.max(0,t/.13));
      const travel=preview?.36:1;
      x+=(dx*(.12+.78*k)-lift*.11)*size*travel/67;
      y+=(-dy*(.11+.69*k)-lift*.18)*size*travel/67;
      const radius=size*(1+lift/820);
      mesh.position.set(x-width/2,height/2-y,0);
      mesh.scale.set(radius,radius,radius);
      mesh.material.alpha=opacity;
      mesh.visible=opacity>.001;
      return {x,y};
    }
    return {
      canvas,attach,dispose,
      lost:()=>closed||gl.isContextLost(),
      pose(i,value,t,x,y,size,opacity){
        const scale=width/1080;
        const point=draw(i,t,x*scale,y*scale,size*scale*1.15,opacity,false);
        return {x:point.x/scale,y:point.y/scale};
      },
      render:()=>app.render(),
      preview(t){
        for(const [i,{entry:{x,y,size}}] of dice.entries())draw(i,t,x,y,size,1,true);
        app.render();
      }
    };
  }catch(error){dispose();throw error;}
}
