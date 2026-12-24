import {groundWindow} from '../features/map/prometheus/ground-window.js';
import {bodyPolygon,touchTargets} from '../features/map/prometheus/scene-picking.js';
import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
import {framing,screenPoint,project,perspectiveLayer,groundMatrix,unproject} from '../features/map/prometheus/pixi-camera.js';
import {moveGround} from '../features/map/prometheus/shared-ground.js';
import {maskPolygon} from '../features/map/prometheus/scene-mask.js';
import {presets} from '../features/map/prometheus/quality.js';

const items=[{id:'p',model:'astrid',r:40,x:245,y:370,angle:0}];
const surface={clientWidth:720,clientHeight:540};
const bounds={width:720,height:540,left:14,top:21};
it.each(['map','fight','low'])('shares zoom and pan with the parent in %s',mode=>{
  let scale=1,cx=120,cy=152;
  const lens=()=>framing({...surface,viewBox:{baseVal:{
    width:720/scale,height:540/scale,x:cx-360/scale,y:cy-270/scale
  }}},items,presets.film3d.pixi,mode,'p',null,.519).cam;
  const projection={mode:'fight',point:(x,y)=>screenPoint(lens(),bounds,x,y)};
  const context={camera:()=>({scale}),
    zoom:factor=>{scale=Math.min(3,scale*factor);cx+=42;cy-=31;},
    pan:(x,y)=>{cx-=x/scale;cy-=y/scale;}};
  for(const factor of [2,3,1,.75]){
    const from={x:212,y:165},to={x:356,y:177};
    const a=projection.point(from.x,from.y);
    expect(moveGround(context,projection,from,to,factor)).toBe(true);
    const b=projection.point(to.x,to.y);
    expect(b.x).toBeCloseTo(a.x,6);
    expect(b.y).toBeCloseTo(a.y,6);
  }
  const cam=lens();
  const polygon=[[123,146],[140,146],[140,155],[123,155]];
  const mask=maskPolygon(polygon,cam);
  expect(mask).toHaveLength(4);
  for(const [i,[x,y]] of polygon.entries()){
    const [u,v]=project(cam,(x-cx)/40,0,(y-cy)/40);
    expect(mask[i][0]).toBeCloseTo(u,6);
    expect(mask[i][1]).toBeCloseTo(v,6);
  }
});
it('keeps a close-up fixed under touch and clips polygons behind the camera',()=>{
  const ctx={pan:vi.fn(),zoom:vi.fn()};
  expect(moveGround(ctx,{mode:'portrait'},{x:1,y:2})).toBe(true);
  expect(ctx.pan).not.toHaveBeenCalled();expect(ctx.zoom).not.toHaveBeenCalled();
  const map={...surface,viewBox:{baseVal:{x:0,y:0,width:720,height:540}}};
  const {cam}=framing(map,items,presets.film3d.pixi,'portrait');
  expect(maskPolygon([[100,2900],[150,2900],[120,3000]],cam)).toEqual([]);
  const partial=maskPolygon([[110,400],[130,400],[130,3000],[110,3000]],cam);
  expect(partial.length).toBe(4);
  expect(partial.flat().every(Number.isFinite)).toBe(true);
});
it('respects the vitals rule even when the hit camera replaces the attack output',()=>{
  const code=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  const start=code.indexOf('window.combatAttackResultHtml=function(action)');
  expect(start).toBeGreaterThan(0);
  const win={combatOutcomeMeta:()=>({icon:'',label:'Träff'}),
    combatHitLocationResultHtml:()=>'',combatFumbleResultHtml:()=>'',combatParryResultHtml:()=>'',
    combatHitLocationCameraHtml:()=>'',combatResultMayShowKp:id=>id==='hero',
    combatDamageResultHtml:(d,spell,show=true)=>show?'KP values':'damage only'};
  Function('window','transparentHitEscAttr',code.slice(start,code.indexOf('\n};',start)+3))(win,String);
  const render=(id,damage)=>win.combatAttackResultHtml({action_type:'attack',target_combatant_id:id,
    result:{outcome:'success',hit_location:{label:'Arm'},damage}});
  const damage={kp_before:9,kp_after:4};
  expect(render('hero',damage)).toContain('KP values');
  expect(render('hero',{})).toContain('damage only');
  expect(render('monster',damage)).toContain('damage only');
  delete win.combatResultMayShowKp;
  expect(render('hero',damage)).toContain('damage only');
});

it('reprojects the shared discovery mask after zoom and pan with an unchanged orthographic matrix',()=>{
  const svg=tag=>({localName:tag,children:[],style:{},dataset:{},attrs:{},append(...nodes){this.children.push(...nodes)},
    replaceChildren(...nodes){this.children=nodes;},setAttribute(key,v){this.attrs[key]=v;},getAttribute(key){return this.attrs[key];},
    querySelector(){return this.children.find(n=>n.localName==='svg')?.children[0]??null;},remove(){}});
  const doc={createElementNS:(_,tag)=>svg(tag),createElement:tag=>({...svg(tag),ownerDocument:doc})};
  const source=svg('clipPath'),rect=svg('rect');
  Object.assign(rect.attrs,{x:190,y:145,width:115,height:80});
  source.append(rect);source.dataset.revision='1';
  const map={...surface,viewBox:{baseVal:{x:0,y:0,width:720,height:540}},after(){},
    ownerDocument:doc,style:{},querySelector:()=>source,getBoundingClientRect:()=>bounds,
    parentElement:{style:{},clientLeft:0,clientTop:0,getBoundingClientRect:()=>bounds}};
  vi.stubGlobal('getComputedStyle',()=>({position:'relative'}));
  try{
    const parent=vi.fn(),layer=perspectiveLayer(map,{},parent);
    const step=()=>{
      const {cam}=framing(map,items,presets.film3d.pixi,'map');
      layer.place(cam);
      return layer.holder.querySelector().children[0]?.attrs.points;
    };
    const first=step();
    expect(first).toContain(',');
    const matrix=map.style.transform;
    map.viewBox.baseVal.x=50;
    expect(step()).not.toBe(first);
    expect(map.style.transform).toBe(matrix);
    source.children=[];source.dataset.revision='2';step();
    expect(layer.holder.style.clipPath).toBe('inset(100%)');
    layer.remove();
    expect(parent).toHaveBeenLastCalledWith(null);
    expect(map.prometheusProjection).toBeUndefined();
  }finally{vi.unstubAllGlobals();}
});

it.each([['map',.84],['fight',.21],['low',-.15],['low',Math.PI]])('keeps projected shoulders and head clickable in %s rotated by %s', (mode,yaw)=>{
  const map={...surface,viewBox:{baseVal:{x:0,y:0,width:720,height:540}}};
  const item=items[0],{cam}=framing(map,items,presets.film3d.pixi,mode,'p',null,yaw);
  const pts=bodyPolygon(cam,item).split(' ').map(pair=>{
    const [a,b]=pair.split(',').map(Number);
    return project(cam,(a-cam.cx)/item.r,0,(b-cam.cy)/item.r);
  });
  const point=(x,y)=>project(cam,(item.x-cam.cx)/item.r+x*cam.tz,y,(item.y-cam.cy)/item.r-x*cam.tx);
  for(const [x,y] of [point(0,1.55),point(-.19,1.1),point(.19,1.1)]){
    // Ray crossings in screen space, independent of the SVG winding.
    const hits=pts.filter(([a,b],i)=>{
      const [c,d]=pts[(i+1)%pts.length];
      return (b>y)!==(d>y)&&a+(y-b)*(c-a)/(d-b)>x;
    });
    expect(hits.length%2).toBe(1);
  }
  expect(bodyPolygon(cam,{...item,moving:true})).toBe('');
  expect(bodyPolygon(cam,{...item,target:true,kind:'down'})).toBe('');
  expect(bodyPolygon({...cam,face:true},item)).toBe('');
});

it.each(['map','fight','low','duel','portrait'])('covers the rotated lighting canvas up to the visible map boundary in %s',mode=>{
  const map={...surface,viewBox:{baseVal:{x:3640,y:3730,width:720,height:540}}};
  const item={...items[0],x:4000,y:4000};
  const viewport={x:-3640,y:-3730,width:720,height:540,scale:1};
  const image={width:8000,height:8000};
  const {cam}=framing(map,[item],presets.film3d.pixi,mode,'p',null,.94);
  const win=groundWindow(groundMatrix(cam),viewport,image);
  expect(win.width).toBeLessThanOrEqual(8004);
  expect(win.height).toBeLessThanOrEqual(8004);
  let covered=0;
  for(let px=0;px<=720;px+=60)for(let py=0;py<=540;py+=54){
    const [u,v]=unproject(cam,px,py);
    const x=cam.px+cam.k*u,y=cam.py+cam.k*v;
    if(cam.D+cam.s*cam.mid-cam.c*(u*cam.tx+v*cam.tz)<0||
       x<viewport.x||x>viewport.x+8000||y<viewport.y||y>viewport.y+8000)continue;
    expect(x>=win.left&&x<=win.left+win.width&&y>=win.top&&y<=win.top+win.height).toBe(true);
    covered++;
  }
  expect(covered).toBeGreaterThan(10);
  expect(groundWindow(null,viewport,image)).toEqual({width:720,height:540,top:0,left:0});
});

it('uses the exact touch when the browser snaps to a neighbour and cancels on drag or removal',()=>{
  let visible=true;
  const svg=new EventTarget();
  svg.querySelector=()=>null;
  const hero={onclick:vi.fn(),isConnected:true},neighbour={};
  const body={ownerSVGElement:svg,hasAttribute:k=>k==='data-prometheus-body',closest:()=>hero};
  svg.ownerDocument={elementFromPoint:()=>visible?body:null};
  svg.closest=()=>neighbour;
  const dispose=touchTargets(svg);
  const emit=(type,x=106)=>{const event=Object.assign(new Event(type,{cancelable:true}),
    {pointerType:'touch',pointerId:30,isPrimary:true,clientX:x,clientY:174});
    svg.dispatchEvent(event);return event;};
  expect(emit('pointerdown').prometheusBody).toBe(body);
  expect(emit('click',115).defaultPrevented).toBe(true);
  expect(hero.onclick).toHaveBeenCalledTimes(1);
  emit('pointerdown');emit('pointermove',140);emit('click');
  emit('pointerdown');emit('pointercancel');emit('click');
  emit('pointerdown');visible=false;emit('click');
  visible=true;dispose();
  emit('pointerdown');emit('click');
  expect(hero.onclick).toHaveBeenCalledTimes(1);
});

it('orbits an embedded board without forced layout and preserves inverse picking',()=>{
  const parent={matches:()=>true,style:{},getBoundingClientRect:vi.fn()};
  const bounds={width:720,height:540,left:10,top:15};
  const holder={dataset:{},style:{},append(){},querySelector(){},setAttribute(){},remove(){},
    getBoundingClientRect:vi.fn(()=>bounds)};
  const map={...surface,viewBox:{baseVal:{x:0,y:0,width:720,height:540}},after(){},
    ownerDocument:{createElement:()=>holder},style:{},querySelector:()=>null,
    classList:{contains:()=>true},parentElement:parent,getBoundingClientRect:vi.fn()};
  const ground=vi.fn(),layer=perspectiveLayer(map,{},ground);
  for(const angle of [0,.5,1.3,1.3]){
    const {cam}=framing(map,items,presets.max3d.pixi,'map',null,null,angle);
    layer.place(cam);
    const point=map.prometheusProjection.point(370,285);
    expect(point.x).toBeCloseTo(360);
    expect(point.y).toBeCloseTo(270);
  }
  expect(holder.style.inset).toBe('0');
  expect(parent.getBoundingClientRect).not.toHaveBeenCalled();
  expect(map.getBoundingClientRect).not.toHaveBeenCalled();
  expect(ground).toHaveBeenCalledTimes(3);
  layer.remove();
});
