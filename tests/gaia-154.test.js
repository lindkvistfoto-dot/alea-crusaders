import {it,expect} from 'vitest';
import {Container3D,RenderPassBit} from '@pixi/3d';
import {encounter,radius} from '../dev-tests/bystrid-rotation/trial.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {environment} from '../features/map/prometheus/pixi-environment.js';
import {villagePlanes,villageVisibility} from '../features/map/prometheus/gaia-frustum.js';

const {OPAQUE,SHADOW}=RenderPassBit;
const {room,actors}=encounter();
const people=actors.map(p=>({...p,r:radius,shown:true}));
const scenery={terrain:'3d',objects:'3d'};
function frame(profile,pitch,zoom,yaw){
  const width=15*radius/zoom;
  const box={x:actors[0].x-width/2,y:actors[0].y-width/2,width,height:width};
  const map={clientWidth:1014,clientHeight:1014,viewBox:{baseVal:box}};
  const mode=profile.camera2?'duel':pitch===80?'map':'low';
  const rect=framing(map,people,profile,mode,'lyra','astrid',yaw,{pitch});
  if(profile.camera2)Object.assign(rect.cam,{tx:Math.sin(yaw),tz:Math.cos(yaw)});
  return {...rect,room,scenery,principals:profile.camera2?2:undefined};
}

// Count pass candidates, not frame time. An incomplete output rect leaves
// the old coarse test in place against identical geometry and LOD.
function count(node,pass){
  if(!node.visible)return 0;
  let n=node.renderPassMask&pass?node.geometry.indices.length/3:0;
  for(const child of node.children)n+=count(child,pass);
  return n;
}
// Independently project samples of the real mesh vertices and their
// shadows on the ground, including the selected wall cutaway scale.
function verifySkipped(node,cam,x=0,z=0,scale=1){
  if(!node.visible)return;
  x+=node.position.x;z+=node.position.z;scale*=node.scale.y;
  if(node.geometry&&!(node.renderPassMask&OPAQUE)){
    const [sx,sy,sz]=environment().dir;
    const points=node.geometry.positions;
    for(let i=0;i<points.length;i+=231){
      const u=x+points[i],v=z+points[i+2],h=scale*points[i+1];
      const inside=([a,b])=>a>0&&b>0&&a<cam.cw&&b<cam.ch;
      if(inside(project(cam,u,h,v)))throw Error('Visible vertex skipped: '+node.label);
      if(h>=0&&!node.castShadow&&inside(project(cam,u-h*sx/sy,0,v-h*sz/sy))){
        throw Error('Ground shadow skipped: '+node.label);
      }
    }
  }
  for(const child of node.children)verifySkipped(child,cam,x,z,scale);
}
it('skips offscreen village batches on both cameras and restores them on a lens change',()=>{
  const model={};
  for(const profile of [boardProfile('max3d'),{...presets.max3d.pixi,camera2:true}]){
    const root=new Container3D(),stage=roomGeometry({root},profile,model);
    try{
      for(const pitch of profile.camera2?[23]:[35,80]){
        let oldColor=0,oldShadow=0,color=0,shadow=0;
        for(let i=0;i<12;i++){
          const rect=frame(profile,pitch,2.4,i*Math.PI/6);
          const coarse={...rect,w:undefined};
          const subjects=profile.camera2?people.slice(0,2):people;
          stage.update(coarse,subjects,500*i);
          const before=count(root,OPAQUE);
          oldColor+=before;
          oldShadow+=count(root,SHADOW);
          stage.update(rect,subjects,500*i);
          verifySkipped(root,rect.cam);
          color+=count(root,OPAQUE);
          shadow+=count(root,SHADOW);
          stage.update(coarse,subjects,500*i);
          expect(count(root,OPAQUE)).toBe(before);
        }
        expect(color).toBeLessThan(oldColor*.75);
        expect(shadow).toBeLessThan(oldShadow*.9);
      }
    }finally{stage.destroy();}
  }
},30000);

it('retains the shadow of an invisible wall when it falls into view, and all Film spot shadows',()=>{
  const profile=boardProfile('max3d');
  const rect=frame(profile,80,4,0);
  const mesh={geometry:{bounds3D:{min:{x:-.1,y:0,z:-.1},max:{x:.1,y:1,z:.1}}},
    renderPassMask:OPAQUE|SHADOW,
    disablePass(pass){this.renderPassMask&=~(pass==='opaque'?OPAQUE:SHADOW);},
    enablePass(pass){this.renderPassMask|=pass==='opaque'?OPAQUE:SHADOW;}};
  const chunks=[{mesh,removed:0}];
  const place=(light,p=profile)=>villageVisibility(chunks,villagePlanes({...rect,timeOfDay:light},p),2.6,0,1);
  place('dawn');
  const [x,y,z]=environment('dawn').dir;
  const [px,py]=project(rect.cam,2.6-x/y,0,-z/y);
  expect(px>0&&px<1014&&py>0&&py<1014).toBe(true);
  expect(mesh.renderPassMask).toBe(SHADOW);
  place('evening');
  expect(mesh.renderPassMask).toBe(0);
  place('evening',boardProfile('film3d'));
  expect(mesh.renderPassMask).toBe(SHADOW);
  villageVisibility(chunks);
  expect(mesh.renderPassMask).toBe(OPAQUE|SHADOW);
  mesh.renderPassMask=OPAQUE;
  place('evening');
  villageVisibility(chunks);
  expect(mesh.renderPassMask).toBe(OPAQUE);
});
