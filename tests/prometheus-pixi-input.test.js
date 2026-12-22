import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';
import {framing,screenPoint} from '../features/map/prometheus/pixi-camera.js';

const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
function section(first,end){
  const start=source.indexOf('function '+first+'(');
  const stop=source.indexOf('function '+end+'(',start);
  if(start<0||stop<0)throw Error('Missing combat handler');
  return source.slice(start,stop);
}
const handlers=section('combatSvgPoint','combatTokenClick')+
  section('combatMapZoomAt','combatMapResetView')+
  section('combatMapWheel','combatMovementHitTargetsHtml');

// Execute the same classic-script handlers used by the SVG, including
// the real inverse camera with an offset, letterboxed viewport.
function setup(mode='fight',yaw=0){
  const g={width:1600,height:960,size:46};
  const bounds={left:85,top:36,width:720,height:540};
  const view={zoom:2,x:400,y:240};
  const box=()=>({x:view.x,y:view.y,width:g.width/view.zoom,height:g.height/view.zoom});
  const svg={clientWidth:720,clientHeight:540,viewBox:{get baseVal(){return box();}},
    getBoundingClientRect:vi.fn(()=>bounds),setPointerCapture:vi.fn(),releasePointerCapture:vi.fn()};
  const hero={id:'a',model:'astrid',x:800,y:480,r:g.size};
  const point=(x,y,ratio)=>{
    const {cam}=framing(svg,[hero],{limit:1920,fps:60},mode,null,null,yaw);
    return screenPoint(cam,bounds,x,y,ratio);
  };
  if(mode)svg.prometheusProjection={mode:['map','low'].includes(mode)?'fight':mode,point};
  const token={ownerSVGElement:svg,setAttribute:vi.fn(),removeAttribute:vi.fn()};
  const cells=[],preview=vi.fn(()=>true),commit=vi.fn();
  const context={
    document:{querySelector:()=>svg},combatMovementDrag:null,combatMovementLastClick:null,
    combatMapPointers:new Map(),combatMapPan:null,combatMapPinch:null,
    combatMapLastPointerType:'mouse',combatMapView:view,combatMapViewBox:box,
    combatMapViewGeometry:()=>g,combatMapEnsureView:()=>{},combatMapApplyView:vi.fn(),
    COMBAT_MAP_MAX_ZOOM:8,combatRuntimeGeometry:()=>g,combatRuntimeHexCells:()=>cells,
    combatMovementPlanningActor:()=>hero,combatSetMovementPreview:preview,commitCombatMovementPlan:commit,
    combatMovementCommitting:false,combatGmPlacementId:null,combatAreaPlacementActive:false
  };
  runInNewContext(handlers,context);
  function event(clientX,clientY,pointerId=1,pointerType='mouse'){
    return {clientX,clientY,pointerId,pointerType,currentTarget:svg,
      stopPropagation:vi.fn(),preventDefault:vi.fn()};
  }
  return {svg,view,token,point,cells,preview,commit,event,...context};
}
function sameGround(a,b){
  expect(a.x).toBeCloseTo(b.x,7);
  expect(a.y).toBeCloseTo(b.y,7);
}

it.each(['map','fight','low'].flatMap(m=>[0,33,60,120].map(d=>[m,d])))('anchors wheel zoom, button zoom and mouse pan in %s at %i°',(mode,degrees)=>{
  const c=setup(mode,degrees*Math.PI/180),{point,event,view}=c;
  const anchor=point(566,378);
  c.combatMapWheel({...event(566,378),deltaY:-300});
  expect(view.zoom).toBeGreaterThan(2);
  sameGround(point(566,378),anchor);
  c.combatMapPointerDown(event(566,378));
  c.combatMapPointerMove(event(641,296));
  sameGround(point(641,296),anchor);
  c.combatMapPointerEnd(event(641,296));
  expect(c.combatMapPointers.size).toBe(0);
  const center=()=>({x:view.x+800/view.zoom,y:view.y+480/view.zoom});
  const before=center();
  c.combatMapZoomStep(-1);
  sameGround(center(),before);
  expect(c.svg.getBoundingClientRect).not.toHaveBeenCalled();
});

it('combines pinch travel and zoom in a single projected view change',()=>{
  const c=setup(),{event,point}=c;
  c.combatMapPointerDown(event(300,238,1,'touch'));
  c.combatMapPointerDown(event(500,238,2,'touch'));
  const anchor=point(400,238);
  c.combatMapPointerMove(event(583,293,2,'touch'));
  expect(c.view.zoom).toBeGreaterThan(2);
  sameGround(point(441.5,265.5),anchor);
  expect(c.combatMapApplyView).toHaveBeenCalledOnce();
});

it.each([0,60,120])('maps token drags and a double-click on a replaced polygon to the same hex at %i°',degrees=>{
  const c=setup('fight',degrees*Math.PI/180),{event,token,point}=c;
  const start=point(350,325),end=point(463,268);
  c.cells.push({q:2,r:3,...start},{q:5,r:4,...end});
  c.combatMovementDragStart({...event(350,325),currentTarget:token},'a');
  c.combatMovementDragMove(event(463,268));
  expect(token.setAttribute).toHaveBeenCalledWith('transform','translate('+(end.x-start.x)+' '+(end.y-start.y)+')');
  c.combatMovementDragEnd(event(463,268));
  expect(c.preview).toHaveBeenCalledWith(5,4);
  c.combatMapDoubleClick(event(463,268));
  expect(c.preview).toHaveBeenCalledWith(5,4,{render:false});
  expect(c.commit).toHaveBeenCalledOnce();
});

it('keeps the normal SVG controls when the camera detaches and locks close-up view centers',()=>{
  for(const mode of ['portrait','duel']){
    const c=setup(mode);
    c.combatMapWheel({...c.event(444,290),deltaY:-120});
    c.combatMapPointerDown(c.event(444,290));
    c.combatMapPointerMove(c.event(405,335));
    c.combatMapZoomStep(1);
    expect(c.combatMapApplyView).not.toHaveBeenCalled();
    delete c.svg.prometheusProjection;
    c.svg.createSVGPoint=()=>({matrixTransform:()=>({x:1,y:2})});
    c.svg.getScreenCTM=()=>({inverse:()=>({})});
    expect(c.combatSvgPoint(c.event(22,33),c.svg)).toEqual({x:1,y:2});
    c.combatMapZoomStep(1);
    expect(c.view).toEqual({zoom:2.5,x:480,y:288});
    c.combatMapPointerDown(c.event(444,290));
    c.combatMapPointerMove(c.event(534,290));
    expect(c.view.x).toBe(400);
  }
});
