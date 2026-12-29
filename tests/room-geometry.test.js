import {expect,it} from 'vitest';
import {Container3D} from '@pixi/3d';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';

function setup(room){
  const root=new Container3D(),stage=roomGeometry({root});
  const rect={room,cx:200,cy:200,r:40,cam:{ortho:true,tx:0,tz:1,s:.6,c:.8}};
  const show=items=>{
    stage.update(rect,items);
    return root.children[0]?.children||[];
  };
  return {root,stage,rect,show};
}
const wall={a:[140,240],b:[260,240],material:'stone'};
const hero={x:170,y:200,shown:true};

it('keeps the original full-height wall when orbiting',()=>{
  const {show,stage,rect}=setup({walls:[wall]});
  const [a,b]=show([hero]);
  expect(a.scale.y).toBe(1);
  expect(b.scale.y).toBe(1);
  rect.cam={...rect.cam,tz:-1};
  expect(show([hero])[0]).toBe(a);
  expect(a.scale.y).toBe(1);
  rect.cam={...rect.cam,ortho:false,D:8,tz:1,mid:.7};
  show([hero]);
  expect(a.scale.y).toBe(1);
  show([{...hero,shown:false}]);
  expect(a.scale.y).toBe(1);
  show([{...hero,lift:3}]);
  expect(a.scale.y).toBe(1);
  stage.destroy();
});

it('respects signed swing, double hinges, changed authorisation and cached geometry',()=>{
  const door={a:[100,100],b:[180,100],double:true,material:'iron',open:false};
  const {show,stage,rect,root}=setup({doors:[door]});
  const [frame,left,right]=show();
  expect(left.position.x).toBeLessThan(right.position.x);
  expect(left.position.z).toBeCloseTo(right.position.z);
  rect.room={doors:[{...door,open:true,swing:-Math.PI/2}]};
  const [next,l,r]=show();
  expect(next).toBe(frame);
  expect(left.destroyed&&right.destroyed).toBe(true);
  expect(l.position.z).toBeLessThan(frame.position.z);
  expect(l.position.z).toBeCloseTo(r.position.z);
  expect(l.position.x).toBeLessThan(r.position.x);
  expect(l.rotation.y).toBeCloseTo(Math.PI/2);
  expect(r.rotation.y).toBeCloseTo(-Math.PI*1.5);
  rect.cx+=20;
  expect(show()[1]).toBe(l);
  expect(root.children[0].position.x).toBe(-5.5);
  rect.room={};
  expect(show()).toHaveLength(0);
  expect(frame.destroyed&&l.destroyed&&r.destroyed).toBe(true);
  expect(root.children).toHaveLength(0);
  stage.destroy();stage.destroy();
});

it('emits solid geometry only for supported furnishings and drops buffers on teardown',()=>{
  const kinds=['barrel','bed','crate','column','chair','table','chest','unknown'];
  const {show,stage,root}=setup({props:kinds.map((kind,i)=>({kind,x:i*50,y:80,angle:.86})),
    walls:[{a:[0,0],b:[0,0]},{a:[NaN,0],b:[1,1]}],doors:[null]});
  const pieces=show(),first=pieces[0].children[0];
  expect(pieces).toHaveLength(7);
  for(const node of pieces){
    expect(node.rotation.y).toBeCloseTo(-.86);
    expect(node.children.length).toBeGreaterThan(0);
    for(const mesh of node.children){
      const geometry=mesh.geometry;
      expect(geometry.positions.every(Number.isFinite)).toBe(true);
      expect(geometry.indices.every(i=>i<geometry.positions.length/3)).toBe(true);
      expect(geometry.indices.length).toBeGreaterThan(30);
      expect(mesh.castShadow&&mesh.receiveShadow).toBe(true);
    }
  }
  stage.destroy();
  expect(root.children).toHaveLength(0);
  expect(first.destroyed).toBe(true);
  expect(show()).toHaveLength(0);
});

it('bounds directional shadows by visible architecture and clears bounds on exit',()=>{
  const {show,stage,rect}=setup({walls:[wall,{a:[10000,240],b:[10060,240],material:'wood'}]});
  Object.assign(rect.cam,{cw:640,ch:460,k:80,mid:0});
  const first=show();
  expect(first.at(-1).visible).toBe(false);
  expect(rect.roomBounds).toMatchObject({high:2.33});
  expect(rect.roomBounds.right).toBeLessThan(10);
  rect.cx=10040;show();
  expect(first[0].visible).toBe(false);
  expect(first.at(-1).visible).toBe(true);
  expect(rect.roomBounds.left).toBeGreaterThan(240);
  rect.room=null;show();
  expect(rect.roomBounds).toBeUndefined();
  stage.destroy();
});

it('reuses bounds during actor motion until the lens or authorised room changes',()=>{
  const {show,stage,rect}=setup({walls:[wall]});
  const actor={...hero};
  const [first]=show([actor]);
  const bounds=rect.roomBounds;
  expect(first.scale.y).toBe(1);
  rect.cam={...rect.cam};
  show([{...actor,t:1.343}]);
  expect(rect.roomBounds).toBe(bounds);
  actor.dx=140;
  show([actor]);
  expect(rect.roomBounds).toBe(bounds);
  expect(first.scale.y).toBe(1);
  actor.dx=0;
  show([actor]);
  expect(first.scale.y).toBe(1);
  rect.cam.tz=-1;
  show([actor]);
  expect(rect.roomBounds).not.toBe(bounds);
  expect(first.scale.y).toBe(1);
  rect.room={walls:[]};
  expect(show([actor])).toHaveLength(0);
  expect(rect.roomBounds).toBeUndefined();
  stage.destroy();
});
