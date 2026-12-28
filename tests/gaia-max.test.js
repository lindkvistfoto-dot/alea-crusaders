import {it,expect} from 'vitest';
import {Container3D} from '@pixi/3d';
import {village} from '../features/map/prometheus/gaia-layout.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {contactShade} from '../features/map/prometheus/gaia-max-contact.js';
import {presets} from '../features/map/prometheus/quality.js';
import {shot} from '../dev-tests/gaia-140/trial.js';

it('changes only the scenery in the comparison and opts into relief only at MAX',()=>{
  expect(Object.keys(presets).filter(k=>presets[k].pixi?.terrainMax)).toEqual(['max3d']);
  const angle={view:'29',w:1560,h:960,party:true,yaw:.66,zoom:4.8,dx:-2.4,dz:-2.3,light:'morning'};
  const a=shot({...angle,max:false}),b=shot(angle);
  expect(a.actors).toEqual(b.actors);
  expect(a.rect.cam).toEqual(b.rect.cam);
  expect(a.rect.room.lamps).toEqual(b.rect.room.lamps);
  expect(a.rect.room.village.max).toBe(false);
  expect(b.rect.room.village.max).toBe(true);
  expect(a.rect.room.village.cells).toBe(b.rect.room.village.cells);
  expect(village.max).toBeUndefined();
});

it('darkens a contact beneath a local wall without changing positions or the far side',()=>{
  const geometry=(p,indices=[])=>({positions:new Float32Array(p),indices,
    attributes:{aColor:{buffer:{data:new Float32Array(4*p.length/3).fill(1)}}}});
  const floor=geometry([4,0,4,8,0,8]);
  const wall=geometry([-.5,.8,-.4,.5,.8,-.4,0,.8,.5],[0,1,2]);
  contactShade({children:[{geometry:floor}]},[{cell:{x:4,z:4},
    node:{children:[{geometry:wall,label:'GAIA MAX · masonry'}]}}]);
  const c=floor.attributes.aColor.buffer.data;
  expect(c[0]).toBeGreaterThan(0);
  expect(c[0]).toBeLessThan(.5);
  expect(Array.from(c.slice(3))).toEqual([1,1,1,1,1]);
  expect(Array.from(floor.positions)).toEqual([4,0,4,8,0,8]);
});

it('shares only immutable arrays across MAX cameras, removes raised growth on paint and restores the floor',()=>{
  const a=new Container3D(),b=new Container3D(),model={};
  const board=roomGeometry({root:a},true,model),lens=roomGeometry({root:b},true,model);
  const scene=(floor,max)=>({room:{village:{...village,floor,max}},cx:7.5,cy:7.5,r:1,
    cam:{ortho:true,tx:0,tz:1,s:.3,c:.954}});
  const nodes=root=>root.children[0].children;
  const soil=root=>nodes(root)[0].children[0].children[0];
  try{
    const surface=board.prepare(scene(true));
    expect(typeof surface).toBe('function');
    expect(lens.prepare(scene(true))).toBe(surface);
    expect(lens.prepare({...scene(true),disableFooting:true})).toBeUndefined();
    board.update(scene(true));
    lens.update(scene(true));
    expect(nodes(a)).toHaveLength(29);
    // A single shared layout would pull the other camera's atlas back in.
    function dedicated(node){
      if(node.geometry)expect(node.geometry.dynamic,node.label).toBe(true);
      for(const child of node.children)dedicated(child);
    }
    dedicated(a);dedicated(b);
    expect(soil(a).label).toBe('GAIA MAX · soil');
    expect(soil(b).geometry.positions===soil(a).geometry.positions).toBe(true);
    expect(soil(b).geometry===soil(a).geometry).toBe(false);
    expect(soil(b).material===soil(a).material).toBe(false);
    const wall=nodes(b)[1].children[0];
    const phase=nodes(a)[1].children[0].material.data.ruinPhase;
    expect(wall.material.data.ruinPhase).toBe(phase);
    expect(Number.isFinite(phase)).toBe(true);
    expect(wall.geometry.positions===nodes(a)[1].children[0].geometry.positions).toBe(true);
    const grass=root=>nodes(root)[0].children[0].children.find(m=>m.label.endsWith('undergrowth'));
    const frozen={...scene(true),gaiaTime:0};
    board.update(frozen);
    lens.update({...frozen,gaiaTime:4});
    expect(grass(a).geometry.uvs===grass(b).geometry.uvs).toBe(true);
    expect(grass(a).material.data.gaiaSeconds).toBe(0);
    expect(grass(b).material.data.gaiaSeconds).toBe(4);
    frozen.gaiaTime=1.25;
    board.update(frozen);
    expect(grass(a).material.data.gaiaSeconds).toBe(1.25);
    const hero=village.cells.find(p=>p.q===2&&p.r===6);
    lens.update(scene(true),[{x:hero.x,y:hero.z,shown:true}]);
    expect(nodes(b).slice(1).some(n=>n.scale.y<1)).toBe(true);
    expect(nodes(a).every(n=>n.scale.y===1)).toBe(true);
    expect(board.prepare(scene(true,false))).toBeUndefined();
    expect(lens.prepare(scene(true))).toBe(surface);
    board.update(scene(true,false));
    expect(soil(a).label).toBe('GAIA · earth');
    expect(wall.geometry.positions.length).toBeGreaterThan(0);
    expect(board.prepare(scene(false))).toBeUndefined();
    board.update(scene(false));
    expect(nodes(a)).toHaveLength(28);
    expect(nodes(a).some(n=>n.children.some(m=>m.label==='GAIA MAX · undergrowth'))).toBe(false);
    board.update(scene(true));
    expect(soil(a).geometry.positions===soil(b).geometry.positions).toBe(true);
    expect(soil(a).geometry.attributes.aColor.buffer.data.every(Number.isFinite)).toBe(true);
  }finally{board.destroy();lens.destroy();}
  expect(a.children).toHaveLength(0);
  expect(b.children).toHaveLength(0);
},30000);
