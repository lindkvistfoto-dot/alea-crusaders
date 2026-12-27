import {expect,it} from 'vitest';
import {Container3D} from '@pixi/3d';
import {shot} from '../dev-tests/gaia-140/trial.js';
import {presets} from '../features/map/prometheus/quality.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {groundPose} from '../features/map/prometheus/gaia-footing.js';

const sample=()=>shot({view:'29',w:650,h:500,light:'morning',showObjects:true,party:true,
  scenery:{terrain:'base',objects:'base'}});

it('retains the actor pose and re-seats existing props on a new surface, including an open door',()=>{
  const {actors,rect}=sample(),root=new Container3D();
  const scene=roomGeometry({root},presets.max3d.pixi,{});
  const [actor]=actors,pose={...actor};
  const [door]=rect.room.doors;
  rect.room={...rect.room,doors:[{...door,open:true,swing:1.13}]};
  try{
    const first=scene.prepare(rect);
    scene.update(rect);
    const nodes=root.children[0].children;
    const [frame,left,right,...props]=nodes.slice(-7);
    const check=surface=>{
      const sill=surface(7.8,6.45);
      for(const node of [frame,left,right])expect(node.position.y).toBeCloseTo(sill,6);
      for(const [i,p] of rect.room.props.entries())expect(props[i].position.y).toBeCloseTo(surface(p.x,p.y),6);
      expect(Number.isFinite(groundPose(surface,actor,rect.r).y)).toBe(true);
      expect(actor).toEqual(pose);
    };
    check(first);
    rect.scenery={...rect.scenery,terrain:'3d'};
    const next=scene.prepare(rect);
    expect(next).not.toBe(first);
    scene.update(rect);
    for(const node of [frame,left,right,...props])expect(nodes.includes(node)).toBe(true);
    check(next);
    rect.room={...rect.room,props:[],doors:[]};
    expect(scene.prepare(rect)).toBe(next);
    for(const node of [frame,left,right,...props])expect(node.destroyed).toBe(true);
  }finally{scene.destroy();}
},30000);

it('shares matching terrain across cameras and isolates a different object tier and its contact shadows',()=>{
  const model={},main=new Container3D(),lens=new Container3D();
  const a=roomGeometry({root:main},presets.max3d.pixi,model);
  const b=roomGeometry({root:lens},presets.base3d.pixi,model);
  const {rect}=sample(),other={...rect,scenery:{terrain:'auto',objects:'auto'}};
  try{
    const y=a.prepare(rect);
    expect(b.prepare(other)).toBe(y);
    const prop=lens.children[0].children.at(-1);
    other.scenery={...other.scenery,objects:'3d'};
    const changed=b.prepare(other);
    expect(changed).not.toBe(y);
    expect(prop.destroyed).toBe(true);
    expect(changed(7.8,6.45)).toBe(y(7.8,6.45));
    b.destroy();
    expect(a.prepare(rect)).toBe(y);
    expect(a.prepare({...rect,disableFooting:true})).toBeUndefined();
    const village={...rect.room.village,floor:false};
    expect(a.prepare({...rect,room:{village}})).toBeUndefined();
    expect(a.prepare({...rect,room:null})).toBeUndefined();
    expect(main.children).toHaveLength(0);
  }finally{a.destroy();b.destroy();}
},30000);
