import {afterEach,expect,it,vi} from 'vitest';
import {cameraFrames} from '../dev-tests/gaia-140/orbit.js';
import {shot} from '../dev-tests/gaia-140/trial.js';
import {passage} from '../dev-tests/gaia-140/passage.js';

afterEach(()=>vi.unstubAllGlobals());

function animation(){
  const pending=new Map();
  let serial=0;
  vi.stubGlobal('requestAnimationFrame',fn=>{pending.set(++serial,fn);return serial;});
  vi.stubGlobal('cancelAnimationFrame',id=>pending.delete(id));
  return {
    pending,
    tick(now){
      const callbacks=[...pending.values()];
      pending.clear();
      for(const run of callbacks)run(now);
    }
  };
}

it.each([false,true])('coalesces a drag into one fresh view per frame without restarting playback (%s)',playing=>{
  const {pending,tick}=animation(),angles=[];
  let angle=0,elapsed=0;
  const frames=cameraFrames({
    scene:{canDraw:()=>true},needed:()=>playing||angles.at(-1)!==angle,
    draw(now,dt){
      angles.push(angle);
      if(playing)elapsed+=dt*.5;
    },failed:error=>{throw error;}
  });
  for(let i=0;i<40;i++){
    for(let n=0;n<4;n++){angle+=1;frames.request();}
    expect(pending.size).toBe(1);
    tick(i*16);
  }
  expect(angles).toEqual(Array.from({length:40},(_,i)=>(i+1)*4));
  expect(elapsed).toBe(playing?312:0);
  if(!playing){
    tick(640);
    expect(pending.size).toBe(0);
    expect(angles).toHaveLength(40);
  }
  frames.stop();
  frames.request();
  expect(pending.size).toBe(0);
});

it('retries the last gesture after a full queue with no new pointer event, then sleeps',()=>{
  const {pending,tick}=animation();
  let busy=true,angle=0;
  const views=[],frames=cameraFrames({
    scene:{canDraw:()=>!busy},needed:()=>angle!==(views.at(-1)??0),
    draw:()=>views.push(angle),failed:error=>{throw error;}
  });
  expect(pending.size).toBe(0);
  angle=1;frames.request();tick(16);
  angle=2;frames.request();tick(32);
  tick(48);
  expect(views).toEqual([]);
  busy=false;tick(64);tick(80);
  expect(views).toEqual([2]);
  expect(pending.size).toBe(0);
});

it('stops polling on a stalled GPU and cancels an outstanding frame on a view change',()=>{
  const {pending,tick}=animation(),failed=vi.fn(),draw=vi.fn();
  const options={scene:{canDraw:()=>false},needed:()=>true,draw,failed};
  cameraFrames(options);
  tick(16);tick(16020);
  expect(failed).toHaveBeenCalledOnce();
  expect(pending.size).toBe(0);
  cameraFrames(options).stop();
  tick(16100);
  expect(draw).not.toHaveBeenCalled();
  expect(pending.size).toBe(0);
});

it.each(['80','45','29','steg','portrait'])('matches a fresh %s lens while reusing the room, cast, resolution and footing',view=>{
  const options={view,w:1080,h:1280,party:true,focus:'lyra',light:'morning',elapsed:570,
    walk:view==='steg'?passage('astrid','backe'):undefined,figures:'max',scenery:{terrain:'3d',objects:'base'}};
  const {actors,rect,aim}=shot(options);
  const {room,cam,w,h}=rect;
  const first=actors[0],start={...cam};
  for(const [yaw,zoom,dx,dz] of [[.5,1,0,0],[-.7,1,0,0],[.17,1.3,1,-1],[0,1,0,0]]){
    aim(yaw,zoom,dx,dz);
    expect(rect).toEqual(shot({...options,yaw,zoom,dx,dz}).rect);
    expect(cam).toEqual(start);
    expect(rect.room).toBe(room);
    expect(actors[0]).toBe(first);
    expect([rect.w,rect.h]).toEqual([w,h]);
    const angle=yaw+(view==='portrait'?first.angle+.29:options.walk?.yaw||0);
    expect(rect.cam.tx).toBeCloseTo(Math.sin(angle),8);
    expect(rect.cam.tz).toBeCloseTo(Math.cos(angle),8);
  }
});
