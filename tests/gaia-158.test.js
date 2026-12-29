import {it,expect} from 'vitest';
import {Container3D,RenderPassBit} from '@pixi/3d';
import {encounter,radius} from '../dev-tests/bystrid-rotation/trial.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {environment} from '../features/map/prometheus/pixi-environment.js';
import {maxGround} from '../features/map/prometheus/gaia-max-ground.js';
import {contactShade,walkingSurface} from '../features/map/prometheus/gaia-max-contact.js';

const {room,actors}=encounter(),cells=room.village.cells;
const people=actors.map(p=>({...p,r:radius,shown:true}));
const {OPAQUE,SHADOW}=RenderPassBit;

it('preserves the soil, paving, contact shade and support field when splitting the floor',()=>{
  const tiles=maxGround(cells,'max',true),whole=maxGround(cells);
  try{
    if(process.env.GAIA_158_REPORT)for(const root of [whole,tiles]){
      let active=0,allocated=0;
      for(const {geometry:g} of root.children)for(const a of [g.positions,g.normals,g.indices,g.attributes.aColor.buffer.data]){
        active+=a.byteLength;allocated+=a.buffer.byteLength;
      }
      console.log('Floor',root.children.length,{active,allocated});
    }
    contactShade(whole,[]);
    contactShade(tiles,[]);
    const height=walkingSurface(whole.children[0]),after=walkingSurface(tiles.children[0]);
    for(const {x,z} of cells)for(let i=-6;i<=6;i++){
      expect(after(x+i*.1,z+i*.05)).toBe(height(x+i*.1,z+i*.05));
    }
    for(const {label,geometry:original} of whole.children){
      const patches=tiles.children.filter(m=>m.label===label).map(m=>m.geometry);
      expect(patches.length).toBeGreaterThan(1);
      expect(patches.reduce((n,g)=>n+g.indices.length,0)).toBe(original.indices.length);
      if(label.endsWith('paving'))expect(patches.reduce((n,g)=>n+g.indices.byteLength,0)).toBeLessThan(original.indices.byteLength);
      // Compare each patch to the matching uninterrupted substream of
      // triangles in the original floor, including normals and baked colour.
      const cursor=patches.map(()=>0);
      for(let i=0;i<original.indices.length;i+=3){
        const offset=original.indices[i]*3;
        function match(g,j){
          const k=g.indices[cursor[j]]*3;
          return g.positions[k]===original.positions[offset]&&g.positions[k+1]===original.positions[offset+1]&&
            g.positions[k+2]===original.positions[offset+2];
        }
        const j=patches.findIndex(match),g=patches[j];
        if(!g)throw Error('Missing '+label+' face at '+i);
        for(let t=0;t<3;t++){
          const a=g.indices[cursor[j]++],b=original.indices[i+t];
          for(let v=0;v<3;v++)if(g.positions[a*3+v]!==original.positions[b*3+v]||
            g.normals[a*3+v]!==original.normals[b*3+v]||
            g.attributes.aColor.buffer.data[a*4+v]!==original.attributes.aColor.buffer.data[b*4+v]){
            throw Error('Changed '+label+' vertex at '+(i+t));
          }
        }
      }
    }
  }finally{
    for(const node of [tiles,whole])node.destroy({children:true,geometry:true,material:true});
  }
});

function view(profile,mode,yaw,timeOfDay,zoom){
  const width=15*radius/zoom;
  const box={x:actors[0].x-width/2,y:actors[0].y-width/2,width,height:width};
  const map={clientWidth:1014,clientHeight:1014,viewBox:{baseVal:box}};
  const rect=framing(map,people,profile,mode,'lyra','astrid',yaw);
  if(profile.camera2)Object.assign(rect.cam,{tx:Math.sin(yaw),tz:Math.cos(yaw)});
  return {...rect,room,scenery:{terrain:'max',objects:'max'},timeOfDay,principals:profile.camera2?2:undefined};
}

// Check the corners of the rejected boxes and the ends of their light
// rays through an independent projection. Include invisible masonry
// casting onto the floor, vegetation and the underside of the board.
function count(node,totals,rect,x=0,z=0,scale=1){
  if(!node.visible)return;
  x+=node.position.x;z+=node.position.z;scale*=node.scale.y;
  if(node.geometry){
    const triangles=node.geometry.indices.length/3;
    if(node.renderPassMask&OPAQUE){totals.color+=triangles;totals.draws++;}
    if(node.renderPassMask&SHADOW){totals.shadow+=triangles;totals.draws++;}
    else if(rect&&node.label!=='gaia/bedrock'&&!(node.renderPassMask&OPAQUE)){
      const {min,max}=node.geometry.bounds3D,[a,b,c]=environment(rect.timeOfDay).dir;
      const {cam}=rect;
      const inside=([u,v])=>u>0&&u<cam.cw&&v>0&&v<cam.ch;
      for(const p of [min.x,max.x])for(const q of [min.z,max.z])for(const r of [min.y,max.y]){
        const y=r*scale;
        for(const depth of [y,0,-.71]){
          if(depth>y)continue;
          if(inside(project(cam,x+p-(y-depth)*a/b,depth,z+q-(y-depth)*c/b))){
            throw Error('Rejected a possible receiver for '+node.label+' at '+rect.timeOfDay);
          }
        }
      }
    }
  }
  for(const child of node.children)count(child,totals,rect,x,z,scale);
}

it('reduces actual Bystrid MAX pass candidates without losing offscreen shadows at different sun angles',()=>{
  const model={};
  for(const camera2 of [false,true]){
    const profile=camera2?{...presets.max3d.pixi,camera2:true}:boardProfile('max3d');
    const before=new Container3D(),after=new Container3D();
    const reference=roomGeometry({root:before},{...profile,reference158:true},model);
    const optimized=roomGeometry({root:after},profile,model);
    const subjects=camera2?people.slice(0,2):people;
    try{
      for(const mode of camera2?['duel']:['map','low'])for(const zoom of camera2?[2.4]:[1,2.4]){
        const old={color:0,shadow:0,draws:0},now={...old};
        const phases=['dawn','morning','afternoon','evening','night'];
        for(const phase of phases)for(let i=0;i<12;i++){
          const rect=view(profile,mode,i*Math.PI/6,phase,zoom);
          reference.update({...rect},subjects,500*i);
          optimized.update({...rect},subjects,500*i);
          count(before,old);
          count(after,now,rect);
        }
        if(process.env.GAIA_158_REPORT)console.log(mode,zoom,old,now);
        expect(now.color).toBeLessThanOrEqual(old.color);
        expect(now.shadow).toBeLessThanOrEqual(old.shadow*(zoom>1?.92:1));
      }
    }finally{reference.destroy();optimized.destroy();}
  }
},30000);
