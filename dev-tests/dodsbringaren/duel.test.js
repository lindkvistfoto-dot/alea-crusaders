import {describe,it,expect} from 'vitest';
import * as T from 'three';
import {eventPlayer,example,readVerdict,cases} from './outcomes.js';
import {score,lengthFor,ground,drop,stamp,contact} from './score.js';
import {actor,mount,axis,span} from './figures.js';
import {foley} from './sound.js';
import {weaponMotionArtHint,placeMotionArt,spriteReflection} from '../../features/equipment/weapon-motion-preview.js';
import {visualHand} from '../../features/combat/weapon-motion-dev.js';
import {adventureGrid,hexCenter} from '../../features/map/adventure-hex.js';
const kinds=Object.keys(cases);
describe('Dödsbringaren | confirmed rows only',()=>{
  it.each(kinds)('selects %s once per result and ignores duplicate delivery',kind=>{
    const seen=[], view=eventPlayer(x=>seen.push(x)), row=example(kind,'one');
    view.arm(row.id,row.result.resolution_id);
    expect(view.committed(row)).toBe(true);
    view.arm(row.id,row.result.resolution_id);
    expect(view.committed(row)).toBe(false);
    expect(seen).toEqual([kind]);
  });
  it('refuses incomplete, pending, stale and contradictory data',()=>{
    const row=example('down','42');
    for(const override of [{resolution_id:null},{awaiting_parry:true},{hit_resolved:false},
      {hit_resolved:null},{parry_decision:'parried'},{parry_decision:'failed',parry:{success:true}},
      {parry_decision:null},{attack_mode:'ranged'},{weapon_name:'other'},{damage:null},
      {damage:{...row.result.damage,defeated:false}},{damage:{...row.result.damage,kp_after:7}}])
      expect(readVerdict({...row,result:{...row.result,...override}})).toBeNull();
    expect(readVerdict({...row,status:'planned'})).toBeNull();
    expect(readVerdict(null)).toBeNull();
    const seen=[],view=eventPlayer(x=>seen.push(x));
    view.arm('42','demo-42');
    expect(view.committed({...row,id:'wrong'})).toBe(false);
    expect(view.committed({...row,result:{...row.result,resolution_id:'old'}})).toBe(false);
    view.arm('43','demo-43');
    expect(view.committed(row)).toBe(false);
    view.cancel();
    expect(view.committed(example('block','43'))).toBe(false);
    expect(seen).toEqual([]);
  });
  it('only accepts shield as shield and excludes fumble',()=>{
    const row=example('block','1');
    row.result.parry={success:true,item_kind:'unknown'};
    expect(readVerdict(row)).toBeNull();
    const fumble=example('miss','2');
    fumble.result.outcome='fumble';
    expect(readVerdict(fumble)).toBeNull();
  });
});
describe('Dödsbringaren | projection and movement',()=>{
  it('uses the equipped override, not a generic sword',()=>{
    const hint=weaponMotionArtHint('d656cb9b-833a-4ac9-a422-1b589dfaec23.webp');
    expect(mount.grip).toEqual(hint.grip);
    expect(placeMotionArt(hint,...mount.size).axis).toEqual(axis);
    const gear={currentEquipment:{leftHand:{kind:'weapon',itemId:'equipped'},rightHand:{kind:'shield',itemId:'shield'}}};
    expect(visualHand(gear,'equipped')).toBe(mount.hand);
    expect(spriteReflection('sweep',mount.hand,hint.edge)).toEqual(-1);
  });
  const rig=new T.Group(),hero=actor(rig,true),guard=actor(rig,false);
  const grid=adventureGrid({pixels_per_meter:1});
  hero.root.position.x=-grid.width/2;guard.root.position.x=grid.width/2;guard.root.rotation.z=Math.PI;
  const h0=hero.root.position.clone(),g0=guard.root.position.clone();
  const neighbors=[[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
  it.each([0,1,2,3,4,5])('checks direction %i in both takes for every branch',d=>{
    rig.rotation.z=d*Math.PI/3;
    const [x,y]=hexCenter(grid,...neighbors[d]);
    let err=0;
    for(const take of ['A','B'])for(const kind of kinds)for(let frame=0;frame<=Math.ceil(30*lengthFor(kind));frame++){
      const {a,g,ag,af,b,bg,bs,bf}=score(frame/30,kind,take);
      hero.pose(a,g,ag,af);guard.pose(b,bg,bs,bf);rig.updateMatrixWorld(true);
      const hand=hero.swordHand.getWorldPosition(new T.Vector3());
      const center=hero.blade.localToWorld(new T.Vector3());
      const tip=hero.blade.localToWorld(new T.Vector3(span,0,0));
      const delta=guard.root.getWorldPosition(new T.Vector3()).sub(hero.root.getWorldPosition(new T.Vector3()));
      err=Math.max(err,Math.abs(delta.x-x),Math.abs(delta.y+y),Math.abs(hero.blade.matrixWorld.determinant()-1),
           center.distanceTo(hand),Math.abs(center.distanceTo(tip)-span),hero.root.position.distanceTo(h0),guard.root.position.distanceTo(g0));
      if(!Number.isFinite(err))throw Error('invalid pose');
    }
    expect(err).toBeLessThan(1e-8);
  });
  it('the blade stops at the shield face and the knockdown has its own timing',()=>{
    const p=score(contact,'block'),q=score(.93,'block'),h=score(ground,'hit'),f=score(ground,'down');
    p.g.forEach((v,i)=>expect(v).toBeCloseTo(q.g[i],12));
    const grip=new T.Vector3(...p.g.slice(0,3));
    const axis=new T.Vector3(Math.cos(p.g[3])*Math.cos(p.g[4]),Math.sin(p.g[3])*Math.cos(p.g[4]),Math.sin(p.g[4]));
    const normal=new T.Vector3(-p.bs[3],-p.bs[4],p.bs[5]).normalize();
    const boss=new T.Vector3(grid.width-p.bs[0],-p.bs[1],p.bs[2]).addScaledVector(normal,.141);
    const point=grip.clone().addScaledVector(axis,boss.clone().sub(grip).dot(axis));
    expect(point.distanceTo(boss)).toBeLessThan(.095);
    expect(point.distanceTo(grip)).toBeLessThan(span);
    expect(h.b[2]).toBeGreaterThan(.69);
    expect(f.b[2]).toBeLessThan(.16);
    expect(ground).toBeLessThan(drop);expect(drop).toBeLessThan(stamp);
  });
  it('does not make the audio a source of game decisions',()=>{
    for(const k of kinds)expect(foley(k).every(x=>Number.isFinite(x)&&Math.abs(x)<=1)).toBe(true);
  });
});
