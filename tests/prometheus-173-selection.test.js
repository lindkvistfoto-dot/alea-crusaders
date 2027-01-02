import {afterEach,expect,it,vi} from 'vitest';
import {createSelection} from '../dev-tests/prometheus-173/selection.js';
import {encounter,radius} from '../dev-tests/bystrid-rotation/trial.js';
import {village} from '../features/map/prometheus/gaia-layout.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';

afterEach(()=>vi.unstubAllGlobals());

function surface(){
  const canvas=Object.assign(new EventTarget(),{style:{pointerEvents:'none'},
    getBoundingClientRect:()=>({left:25,top:65,width:400,height:300})});
  function send(type,[x,y],options){
    canvas.dispatchEvent(Object.assign(new Event(type),{button:0,pointerId:1,isPrimary:true,
      clientX:25+x/2,clientY:65+y/2,...options}));
  }
  function tap(point,options){
    send('pointerdown',point,options);send('pointerup',point,options);send('click',point,options);
  }
  return {canvas,send,tap};
}
function camera(mode,x=0,y=0,span=5){
  const viewport={clientWidth:800,clientHeight:600,viewBox:{baseVal:{x:x-span/2,y:y-span/2,width:span,height:span}}};
  return framing(viewport,[{id:'a',x,y,r:1}],{fps:60},mode,'a',null,.21);
}
function guard(){
  const palette=new Float32Array(26*16);
  for(let i=0;i<palette.length;i+=16)palette[i]=palette[i+5]=palette[i+10]=palette[i+15]=1;
  return {palette,node:{visible:true,scale:{x:1,y:1,z:1},rotation:{y:0},position:{x:0,y:0,z:0}}};
}

it('picks the submitted body in each lens, including feet, head and weapon, once per tap',()=>{
  const onSelect=vi.fn(),onPlan=vi.fn(),input=createSelection({onSelect,onPlan});
  const map=surface(),lens=surface(),board=camera('fight'),close=camera('low');
  const actor=guard(),scene={figureActor:vi.fn(()=>actor)};
  const ready=id=>[{id,model:'guard',kit:'right-dual',shown:true,x:0,y:0}];
  input.bind(map.canvas,scene,board,ready('a'),false);
  input.bind(lens.canvas,{...scene,figureCamera:close.cam},board,ready('b'),true);
  input.bind(map.canvas,scene,board,ready('a'),false);
  expect(scene.figureActor).not.toHaveBeenCalled();
  for(const [view,cam] of [[map,board.cam],[lens,close.cam]]){
    for(const xyz of [[0,1.73,.02],[.11,.05,.11],[-.21,.78,.67]]){
      view.tap(project(cam,...xyz),{pointerType:'touch'});
    }
  }
  expect(onSelect.mock.calls.flat()).toEqual(['a','a','a','b','b','b']);
  const p=project(close.cam,0,1.73,.02);
  lens.send('pointerdown',p);lens.send('pointermove',[200,100]);lens.send('pointerup',p);
  lens.send('pointerdown',p);lens.send('pointercancel',p);lens.send('click',p);
  lens.tap([35,35]);lens.tap(p,{shiftKey:true});
  input.bind(lens.canvas,scene,close,[],true);
  lens.tap(p);
  input.destroy();
  map.tap(project(board.cam,0,1.73,.02));
  expect(onSelect).toHaveBeenCalledTimes(6);
  expect(onPlan).not.toHaveBeenCalled();
  expect(map.canvas.style.pointerEvents).toBe('none');
});

const hex=(q,r)=>{
  const {x,z}=village.cells.find(p=>p.q===q&&p.r===r);
  return {x,y:z};
};
function planning(items,focus){
  const map=surface(),onSelect=vi.fn(),onPlan=vi.fn();
  const input=createSelection({onPlan,onSelect}),rect=camera('map',7.5,7.5,19);
  rect.board={focus,items};
  input.bind(map.canvas,{figureActor:()=>null},rect,items,false);
  function go(q,r){
    const {x,y}=hex(q,r);
    map.tap(project(rect.cam,x-rect.cx,0,y-rect.cy));
  }
  return {go,onPlan,onSelect,input};
}

it('routes from a selected village hex around occupied cells, never into rubble or other figures',()=>{
  const team=encounter().actors.map(({id,x,y})=>({id,x:x/radius,y:y/radius,shown:true}));
  const {go,onPlan,onSelect,input}=planning(team,'lyra');
  go(3,4);go(1,2);
  expect(onSelect).toHaveBeenCalledWith('fire');
  expect(onPlan).not.toHaveBeenCalled();
  go(4,4);
  const [path]=onPlan.mock.calls[0];
  expect(path[0]).toEqual(hex(2,4));
  expect(path.at(-1)).toEqual(hex(4,4));
  expect(path.length).toBeLessThanOrEqual(7);
  for(let i=1;i<path.length;i++){
    const {x,y}=path[i],a=path[i-1];
    expect(Math.hypot(x-a.x,y-a.y)).toBeCloseTo(Math.sqrt(3));
    expect(village.cells.find(c=>c.x===x&&c.z===y)?.kind).toBe('open');
    expect(team.some(p=>Math.hypot(p.x-x,p.y-y)<.01)).toBe(false);
  }
  input.destroy();
});

it('respects the closed edge and rejects destinations beyond six steps',()=>{
  const {go,onPlan,input}=planning([{id:'a',shown:true,...hex(-2,7)}],'a');
  go(-3,8);
  expect(onPlan.mock.calls[0][0]).toEqual([hex(-2,7),hex(-2,8),hex(-3,8)]);
  go(5,1);
  expect(onPlan).toHaveBeenCalledTimes(1);
  input.destroy();
});

it('reuses detached inlay markers and replaces their cached footprints only on a new plan',()=>{
  vi.stubGlobal('document',{createElementNS:(_,tag)=>({tag,dataset:{},children:[],
    setAttribute(k,v){this[k]=v;},append(...nodes){for(const node of nodes){node.parentNode=this;this.children.push(node);}},
    replaceWith(node){this.parentNode.children[this.parentNode.children.indexOf(this)]=node;node.parentNode=this.parentNode;}
  })});
  const input=createSelection({}),rect={},items=[{id:'a',model:'guard'},{id:'lyra',model:'lyra',...hex(2,4)}];
  input.prepare(rect,items,'lyra');
  const [first,hero]=items.map(p=>p.visual);
  const path=[hex(2,4),hex(2,3)];
  input.prepare(rect,items,'lyra',path);
  const route=items[1].visual;
  expect(route).not.toBe(hero);
  expect(route.parentNode.children[0].dataset.livingMarker).toBe('turn');
  expect(route.parentNode.children[0].children).toHaveLength(2);
  input.prepare(rect,items,'lyra',path);
  expect(items[0].visual).toBe(first);
  expect(items[1].visual).toBe(route);
  expect(rect.board.svg.children).toHaveLength(2);
  input.destroy();
});

it('starts between centres without teleporting and checks the same swept segment as the walk',()=>{
  const start=hex(2,4),end=hex(2,3);
  const midway={x:.7*start.x+.3*end.x,y:.7*start.y+.3*end.y};
  const items=[{id:'a',shown:true,moving:true,...midway}];
  const {go,onPlan,input}=planning(items,'a');
  go(2,3);
  expect(onPlan).toHaveBeenCalledWith([midway,end]);
  items.push({id:'b',shown:false,x:end.x+.92,y:end.y});
  go(2,3);
  expect(onPlan).toHaveBeenCalledTimes(1);
  input.destroy();
});

it('keeps the tapped runner during a stride, but rejects a subject removed before release',()=>{
  const {canvas,send}=surface(),onSelect=vi.fn();
  const input=createSelection({onSelect}),actor=guard(),rect=camera('low');
  const scene={figureActor:()=>actor},runner={id:'a',moving:true,model:'guard',shown:true};
  input.bind(canvas,scene,rect,[runner],true);
  const a=project(rect.cam,0,1.73,.02);
  send('pointerdown',a);
  actor.node.position.x=1.2;
  input.bind(canvas,scene,rect,[runner],true);
  send('pointerup',a);
  const b=project(rect.cam,1.2,1.73,.02);
  send('pointerdown',b);
  input.bind(canvas,scene,rect,[],true);
  send('pointerup',b);
  expect(onSelect.mock.calls).toEqual([['a']]);
  input.destroy();
});
