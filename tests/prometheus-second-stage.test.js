import {afterEach,expect,it,vi} from 'vitest';
import {Container,Texture} from 'pixi.js';
import {floorRays,secondStage} from '../features/map/prometheus/second-stage.js';
import {project} from '../features/map/prometheus/pixi-camera.js';

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

function sample(yaw=0){
  const cam={cx:84,cy:33,r:16,mid:1.04,D:7.8,cw:350,ch:260,F:680,
    near:true,tx:Math.sin(yaw),tz:Math.cos(yaw),s:Math.sin(.08),c:Math.cos(.08)};
  return {cam,h:520,w:700,backdrop:{now:300,theme:'village'}};
}
it.each([0,1.3,3.8,5.1])('projects the same world floor through a rotated lens at %f rad',yaw=>{
  const {cam}=sample(yaw);
  const positions=[],uvs=[];
  floorRays({positions,uvs,getBuffer:()=>({update(){}})},cam);
  expect(uvs.length).toBeGreaterThan(10);
  let largest=0;
  for(let i=0;i<uvs.length;i+=2){
    const [x,y]=project(cam,uvs[i]*4-cam.cx/cam.r,0,uvs[i+1]*4-cam.cy/cam.r);
    largest=Math.max(largest,Math.abs(positions[i]*cam.cw-x),Math.abs(positions[i+1]*cam.ch-y));
  }
  expect(largest).toBeLessThan(.001);
});

function setup(){
  const tasks=[];
  class Surface{
    constructor(width,height){this.width=width;this.height=height;}
    getContext(){return {canvas:this,createLinearGradient:()=>({addColorStop(){}}),
      createRadialGradient:()=>({addColorStop(){}}),fillRect(){}};}
    close=vi.fn();
  }
  vi.stubGlobal('OffscreenCanvas',Surface);
  vi.stubGlobal('Worker',class{
    constructor(){tasks.push(this);}
    postMessage=vi.fn();
    terminate=vi.fn();
  });
  vi.stubGlobal('document',{createElement:()=>new Surface(128,128)});
  vi.spyOn(Texture,'from').mockReturnValue(Texture.WHITE);
  const stage=new Container(),draw=secondStage(stage);
  return {stage,draw,tasks,Surface};
}

it('keeps stable buffers and rejects obsolete worker replies on both a change of place and teardown',async()=>{
  const {stage,draw,tasks,Surface}=setup(),rect=sample();
  draw.prepare(rect);draw(rect);
  expect(tasks).toHaveLength(1);
  expect(tasks[0].postMessage).toHaveBeenCalledWith('village');
  const [floor,sky]=stage.children[0].children;
  const before=sky.texture;
  const v=floor.geometry.getBuffer('aUV')._updateID;
  rect.backdrop.now+=40;draw(rect);
  expect(floor.geometry.getBuffer('aUV')._updateID).toBe(v);
  rect.backdrop.theme='chapel';draw(rect);
  expect(tasks).toHaveLength(2);
  expect(tasks[0].terminate).toHaveBeenCalled();
  const old=new Surface(10,10);
  tasks[0].onmessage({data:[old,new Surface(20,20)]});
  expect(old.close).toHaveBeenCalledOnce();
  const fresh=new Surface(300,100);
  tasks[1].onmessage({data:[fresh,new Surface(200,100)]});
  expect(sky.texture).toBe(before);
  expect(before.source.resource).toBe(fresh);
  rect.backdrop.theme='forest';draw(rect);
  expect(fresh.close).toHaveBeenCalledOnce();
  stage.destroy({children:true});
  await Promise.resolve();
  expect(tasks[2].terminate).toHaveBeenCalledOnce();
  const after=new Surface(44,55);
  tasks[2].onmessage({data:[after,new Surface(20,100)]});
  expect(after.close).toHaveBeenCalledOnce();
  expect(before.destroyed).toBe(true);
});

it('keeps the first frame if a worker is unavailable and suppresses motes in hit inspection',()=>{
  const {stage,draw}=setup(),rect=sample();
  vi.stubGlobal('Worker',undefined);
  draw(rect);
  const layer=stage.children[0],sky=layer.children[1];
  expect(sky.texture.source.width).toBeGreaterThan(1);
  const initial=layer.children.filter(p=>p.visible).length;
  rect.backdrop.inspect=true;draw(rect);
  expect(layer.children.filter(p=>p.visible).length).toBeLessThan(initial);
  draw({});expect(layer.visible).toBe(false);
  stage.destroy({children:true});
});

it('turns the same amount at the edge of a map as at the origin',()=>{
  function arc(distance){
    const {draw,stage}=setup();
    function look(yaw){
      const rect=sample(yaw);
      rect.cam.cx+=distance;
      draw(rect);
      return stage.children[0].children[1].geometry.uvs[0];
    }
    const start=look(-.3),end=look(.25);
    stage.destroy({children:true});
    return end-start;
  }
  expect(arc(0)).toBeCloseTo(arc(50000),6);
});
