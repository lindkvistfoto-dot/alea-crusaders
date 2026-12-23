import {expect,it} from 'vitest';
import {groundHit,previewSteps} from '../features/map/prometheus/battle-picking.js';
import {doublePick,visibleCell} from '../features/map/prometheus/desktop-picking.js';
import {adventureGrid,hexCenter} from '../features/map/adventure-hex.js';
import {framing,project,screenPoint} from '../features/map/prometheus/pixi-camera.js';

const map={id:'a',width:800,height:600,pixels_per_meter:30};
const grid=adventureGrid(map,{}),center=hexCenter(grid,3,6);
const room={map_id:'a',status:'explored',shape_type:'rect',shape_data:{x:50,y:50,width:650,height:400}};
it.each([0,60,145,270])('picks the same ground under a body at %i degrees',angle=>{
  const svg={clientWidth:800,clientHeight:600,viewBox:{baseVal:{x:0,y:0,width:800,height:600}}};
  const {cam}=framing(svg,[{x:400,y:300,r:30,id:'a'}],{},'fight',null,null,angle*Math.PI/180,{pitch:32});
  const [u,v]=project(cam,(center[0]-400)/30,0,(center[1]-300)/30);
  const p=screenPoint(cam,{left:25,top:22,width:800,height:600},25+u,22+v);
  expect(visibleCell(grid,[p.x,p.y],map,false,[room])).toMatchObject({q:3,r:6});
});
it.each([{status:'unknown'},{status:'unexplored'},{visible_to_players:false},{player_visible:false},{map_id:'b'}])('respects room visibility %o',change=>{
  expect(visibleCell(grid,center,map,false,[{...room,...change}])).toBeUndefined();
});
it('does not snap outside the map, even for the GM',()=>{
  for(const p of [[0,0],[900,100],[NaN,20],null])expect(visibleCell(grid,p,map,true,[])).toBeUndefined();
  expect(visibleCell(grid,center,map,true,[]).points.split(' ')).toHaveLength(6);
});
it('requires matching board, visible hex and reachable overlay for a drop',()=>{
  const svg={};
  const polygon=(hit,q='3',ownerSVGElement=svg)=>({dataset:{q,r:'2'},ownerSVGElement,matches:()=>true,classList:{contains:()=>hit}});
  const cell=polygon(false);
  expect(groundHit(svg,[polygon(true),cell])).toEqual({cell,reachable:true});
  expect(groundHit(svg,[polygon(true,'4'),cell]).reachable).toBe(false);
  expect(groundHit(svg,[polygon(true,'3',{}),cell]).reachable).toBe(false);
  expect(groundHit(svg,[polygon(true)])).toBeUndefined();
});
it('accepts a double click only on the same actor within the time and distance limits',()=>{
  const pick=doublePick();
  const tap=(id,timeStamp,clientX=5)=>pick(id,{timeStamp,clientX,clientY:9});
  expect(tap('a',0)).toBe(false);
  expect(tap('b',12)).toBe(false);
  expect(tap('b',22,200)).toBe(false);
  expect(tap('b',800,200)).toBe(false);
  expect(tap('b',999,202)).toBe(true);
  expect(tap('b',1010,202)).toBe(false);
});
it('follows the computed detour and rejects broken or cyclic routes',()=>{
  const tree=new Map([['2,0',3]]),actor={q:0,r:0};
  tree.predecessors=new Map([['2,0','1,1'],['1,1','0,1'],['0,1','0,0']]);
  expect(previewSteps(tree,actor,'2,0')).toEqual([{q:0,r:1},{q:1,r:1},{q:2,r:0}]);
  tree.predecessors.delete('0,1');
  expect(previewSteps(tree,actor,'2,0')).toEqual([]);
  tree.predecessors.set('0,1','1,1');
  expect(previewSteps(tree,actor,'2,0')).toEqual([]);
  tree.routes=new Map([['2,0',{path:[{q:1,r:0},{q:2,r:0}]}]]);
  expect(previewSteps(tree,actor,'2,0')).toEqual(tree.routes.get('2,0').path);
});
