import {it,expect,vi} from 'vitest';
import {liveTravel} from '../features/map/adventure-live.js';
import {combatRoute,routePose} from '../features/map/prometheus/combat-route.js';
import {combatStep} from '../features/map/prometheus/combat-walk.js';
import {stageFacing} from '../features/map/prometheus/stage-facing.js';
import {walkingClock,planWalk,advanceWalk} from '../features/map/prometheus/combat-pace.js';

const width=Math.sqrt(3),grid={xPitch:width,rowPitch:1.5};
const straight=n=>Array.from({length:n+1},(_,i)=>[i,0]);
const points=cells=>cells.map(([q,r])=>[(q+.5*r)*width,1.5*r]);
const shortest=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function motion(model,cells,speed=80){
  const clock={elapsed:0,walk:walkingClock(model,speed)};
  const times=cells.map((_,i)=>i*clock.walk.step);
  planWalk({clock,cells,times});
  const travel=combatRoute(0,points(cells),times.at(-1),times,false,clock);
  return {clock,p:{model,id:'p',r:1,travel},read(dt=0){
    advanceWalk(clock,dt);
    return routePose(this.p,clock.walk.time);
  }};
}

it.each([['astrid',3,160],['guard',3,150],['lyra',4,168],['evalin',5,192]])(
  'ties %s contacts to distance at 30, 60 and 144 Hz, with no reset between hexes',(model,steps,rate)=>{
    for(const hz of [30,60,144]){
      const move=motion(model,straight(4));
      const {clock:{walk}}=move;
      expect(walk.step).toBeCloseTo(steps*60000/rate);
      const start=move.read().gait;
      expect(start.weight).toBe(0);
      const contacts=[null,null];
      let supports=0,error=0,previous=0,worst=0;
      for(let f=1;f<2000;f++){
        const frame=move.read(1000/hz);
        if(!frame)break;
        const {phase,weight,stride,approach,remaining}=frame.gait;
        const d=approach-previous;
        if(d<0)throw Error('reversed walk');
        worst=Math.max(worst,d);
        previous=approach;
        error=Math.max(error,Math.abs((phase-start.phase)*2*stride-approach),Math.abs(4*width-approach-remaining));
        for(let i=0;i<2;i++){
          const foot=combatStep(phase+i*.5,stride);
          if(weight!==1||foot.lift>0){contacts[i]=null;continue;}
          const z=foot.z+approach;
          if(contacts[i]===null){supports++;contacts[i]=z;}
          error=Math.max(error,Math.abs(z-contacts[i]));
        }
      }
      expect(error).toBeLessThan(1e-8);
      expect(worst).toBeCloseTo(width*1000/(hz*walk.step),8);
      expect(supports).toBeGreaterThanOrEqual(steps*4-1);
      expect(walk.time).toBe(walk.until);
      expect(move.clock.elapsed).toBe(move.p.travel.duration);
      expect(walk.carry).toBe(0);
    }
  });

it('slows progressively for 60°, 120° and reversal, and keeps every authorised waypoint',()=>{
  const ends=[[2,0],[1,1],[0,1],[0,0]];
  const speeds=ends.map(end=>{
    const route=[[0,0],[1,0],end];
    const m=motion('evalin',route),leg=m.clock.walk.legs[0];
    const before=m.read(leg.until-1);
    const mid=m.read(1);
    expect(m.clock.elapsed).toBeCloseTo(m.clock.walk.step,8);
    expect(mid.gait.approach).toBeCloseTo(width,8);
    const after=m.read(1);
    expect(Math.abs(shortest(after.heading,before.heading))).toBeLessThan(.02);
    expect(distance(points(route)[2],m.p.travel.to)).toBe(0);
    return after.gait.approach-before.gait.approach;
  });
  for(let i=1;i<speeds.length;i++)expect(speeds[i]).toBeLessThan(speeds[i-1]);
  expect(speeds[3]).toBeLessThan(.00001);
});

function live(model='evalin',level='ground'){
  let time=0,route,token,base;
  const travel=liveTravel({now:()=>time,visualModel:()=>model,steady:true,motion:()=>80,
    onTravel:(id,start,duration,vertices,node,times,quick,clock)=>{
      route=combatRoute(start,vertices,duration,times,quick,clock);
      return ()=>{};
    }});
  function render(cell){
    base=points([cell])[0][0];
    token={querySelector:()=>({dataset:{icarus:level}}),animate(frames,options){
      return this.animation={frames,options,cancel:vi.fn(),pause:vi.fn(),finished:new Promise(()=>{}),
        finish(){this.currentTime=options.duration;}};
    }};
    travel.render([{id:'p',cell,token}],grid);
  }
  render([0,0]);
  travel.move('p',straight(2));
  function read(){
    const a=token.animation;
    const f=a.currentTime/a.options.duration;
    const x=base+route.from[0]+(route.to[0]-route.from[0])*f;
    return {x,clock:route.visualClock,gait:routePose({model,travel:route,r:1},time)?.gait,frames:a.frames};
  }
  function frame(dt,ready=true,fps=60){
    time+=dt;travel.frame(time,()=>ready,'p',fps);
    return read();
  }
  return {travel,render,read,frame};
}

it.each([316+2/3,1562.5,3100,3230,3384])(
  'preserves position, stride and carry on an extension at %d ms, even in the last brake',t=>{
    const v=live();
    for(let i=0;i<Math.floor(t/20);i++)v.frame(20);
    const before=v.frame(t%20);
    v.render([2,0]);
    expect(v.read().x).toBeCloseTo(before.x,8);
    v.travel.move('p',[[2,0],[3,0]]);
    const after=v.read();
    expect(after.frames.every(f=>!f.easing)).toBe(true);
    expect(after.clock).toBe(before.clock);
    expect(after.x).toBeCloseTo(before.x,8);
    for(const k of ['phase','weight','carry','finish'])expect(after.gait[k]).toBeCloseTo(before.gait[k],8);
    let last=after,max=0,min=Infinity;
    for(let i=0;i<360;i++){
      const next=v.frame(16);
      max=Math.max(max,next.x-last.x);min=Math.min(min,next.x-last.x);
      if(next.gait)expect(Math.abs(next.gait.carry-last.gait.carry)).toBeLessThan(.07);
      last=next;
      if(!last.gait)break;
    }
    expect(last.x).toBeCloseTo(3*width,8);
    expect(min).toBeGreaterThan(-1e-8);
    expect(max).toBeLessThan(.018);
  });

it('does not advance on a busy pulse or jump three poses on recovery',()=>{
  const v=live();
  for(let i=0;i<30;i++)v.frame(1000/60);
  const a=v.read(),b=v.frame(1000/60,false);
  expect(b.x).toBe(a.x);
  const c=v.frame(0);
  expect(c.x-a.x).toBeCloseTo(width*1000/60/1562.5,8);
  expect(v.frame(0).x).toBe(c.x);
  v.frame(780,false);
  const d=v.frame(1000/60);
  expect(d.x-c.x).toBeCloseTo(c.x-a.x,8);
  expect(v.frame(1000/30,true,30).x-d.x).toBeCloseTo(2*(c.x-a.x),8);
});

it('limits a turn on the same visual clock even when the real clock jumped a second',()=>{
  const m=motion('evalin',[[0,0],[-1,0]]);
  const s={actors:[{id:'p',side:'heroes',status:'active',visible_to_players:true,q:0,r:0}],
    fight:{id:'f',round_number:1,active_actor_id:'p'}};
  const face=stageFacing();
  const pose=(t,walk)=>face([{id:'p',model:'evalin',r:1,x:0,y:0,angle:0,data:{},travel:walk}],s,null,t)[0];
  pose(0);
  m.read(16);
  const next=pose(1016,m.p.travel);
  expect(next.angle).toBeCloseTo(-.009*16);
  expect(next.gait).toBe(next.data.gait);
  expect(pose(1100,m.p.travel).angle).toBe(next.angle);
});

it.each([['fire','ground'],['lyra','air']])('leaves %s off the walking clock and keeps an active eased leg intact',(model,level)=>{
  const v=live(model,level);
  for(let i=0;i<25;i++)v.frame(30);
  const current=v.read();
  expect(current.clock.walk).toBeUndefined();
  v.travel.move('p',[[2,0],[3,0]]);
  expect(v.read().frames[1].easing).toBe(current.frames[1].easing);
  expect(v.read().frames[2].easing).toBe(current.frames[1].easing);
});
