import {expect,it} from 'vitest';
import {Container3D} from '@pixi/3d';
import {foliage} from '../dev-tests/prometheus-173/foliage.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {framing} from '../features/map/prometheus/pixi-camera.js';
import {secondLens} from '../features/map/prometheus/second-lens.js';
import {secondPlace} from '../features/map/prometheus/second-place.js';

const measured={onComplete(){}};
const scenery={terrain:'3d',objects:'3d'};
function port(clientWidth,clientHeight,x,y,size){
  return {clientWidth,clientHeight,viewBox:{baseVal:{x:x-size/2,y:y-size/2,width:size,height:size}}};
}
function meshes(root){
  return root.geometry?[root]:root.children.flatMap(meshes);
}
function state(nodes){
  return nodes.map(n=>[n.visible,n.renderPassMask]);
}

it('counts missing vegetation on a measured draw separately from warm-up',()=>{
  const mask=foliage(),group=new Container3D();
  mask.beforeRender(null,group,[],{},{});
  mask.beforeRender(null,group,[],{},measured);
  expect(mask.stats()).toMatchObject({applied:false,hidden:0,frames:2,appliedFrames:0,
    measuredFrames:1,measuredAppliedFrames:0});
  mask.destroy();
  group.destroy();
});

it('suppresses GAIA grass and both ivy tiers through every camera cut, preserving geometry and footing',()=>{
  const world=createWorld(),model={},lens=secondLens();
  const times=[0,1000,7000,10000,12000,15400,17400];
  for(const near of [false,true]){
    const view={root:new Container3D()};
    const profile=near?{...presets.real3d.pixi,camera2:true}:boardProfile('real3d');
    const terrain=roomGeometry(view,profile,model),mask=foliage();
    try{
      for(const t of times){
        const {items,focus,opponent,yaw}=world.frame(t,'I');
        const subjects=near?[focus,opponent].filter(Boolean).map(id=>items.find(p=>p.id===id)):items;
        const rect=near?
          framing(port(353,264,0,0,3),subjects,profile,opponent?'duel':'portrait',focus,opponent,0,{dpr:1,limit:768}):
          framing(port(390,390,8.2,6.6,10.55),items,profile,'map',focus,null,yaw,{pitch:80,dpr:2.6});
        if(near){
          lens.frame(rect,subjects,null,t,false,false);
          rect.principals=subjects.length;
          rect.room=secondPlace({cameraTheme:'village'},rect,world.room,t).room;
        }else rect.room=world.room;
        Object.assign(rect,{scenery,timeOfDay:'morning',gaiaTime:t/1000});
        const foot=terrain.prepare(rect),height=foot(7.5,7.5);
        terrain.update(rect,subjects);
        const group=terrain.terrainGroup,nodes=meshes(group);
        const plants=nodes.filter(n=>/ · (ivy|grass|undergrowth)$/.test(n.label));
        const remaining=nodes.filter(n=>!plants.includes(n));
        expect(plants.some(n=>n.label.endsWith('undergrowth'))).toBe(true);
        expect(plants.some(n=>n.label.endsWith('ivy'))).toBe(true);
        if(near)expect(group.children.some(cell=>cell.children.some(child=>
          !child.geometry&&child.children.some(n=>n.label?.endsWith('ivy'))))).toBe(true);
        // A visibility pass may reopen a caster as a subject turns.
        const leaf=plants[0];
        leaf.visible=true;leaf.enablePass('opaque');leaf.castShadow=true;
        const other=state(remaining);
        mask.beforeRender(view,group,subjects,rect,t?measured:{});
        expect(plants.every(n=>!n.visible&&!n.renderPassMask&&!n.castShadow)).toBe(true);
        expect(mask.stats().hidden).toBe(plants.length);
        expect(state(remaining)).toEqual(other);
        expect(Number.isFinite(height)).toBe(true);
        expect(terrain.prepare(rect)(7.5,7.5)).toBe(height);
      }
      expect(mask.stats()).toMatchObject({applied:true,frames:7,appliedFrames:7,
        measuredFrames:6,measuredAppliedFrames:6});
    }finally{mask.destroy();terrain.destroy();view.root.destroy();}
  }
},20000);
