import {expect, it, vi, afterEach} from 'vitest';
import {rehearsalMeter,rehearsalRoom} from '../features/map/encounter-rehearsal.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {frameReports} from '../features/map/encounter-health.js';
import {reportSnapshot} from '../features/party/rehearsal-report.js';
import {rollSequence} from '../features/map/combat-replay.js';
import {liveTravel} from '../features/map/adventure-live.js';

const tab='11111111-1111-4111-8111-111111111111';
afterEach(()=>{vi.useRealTimers();});

it('counts active map and moving closeup intervals without starting or resetting the local measurement',()=>{
  let t=10;
  const stats=rehearsalMeter({tab,now:()=>t}),meter=frameMeter(stats);
  const a={row:{action_type:'attack',id:'sensitive'}},items=[{cue:{rowId:'sensitive',resolution:'private'}}];
  expect(meter.token).toBe(0);
  stats.map(0,a,items);
  stats.visible(true);
  for(const now of [10,27,44,174]){
    stats.map(now,a,items);stats.camera(now,true,a,items,{id:'sensitive'});
  }
  meter.interrupt('scene');
  meter.sceneNote('queue');
  stats.map(1000,null,[]);
  stats.camera(1000,false,null,[]);
  stats.camera(5000,true,a,items);
  stats.camera(5017,true,a,items);
  stats.roll();stats.move();stats.task(3,180);stats.task(50,66);
  stats.firstFrame(14,null);stats.firstFrame(19,-1);stats.firstFrame(23,300);stats.firstFrame(20,310);
  stats.request();stats.rpc(270,false);stats.rpc(190,true);
  t=5100;stats.visible(false);stats.task(5110,120);stats.roll();stats.map(20000,a,items);
  t=26000;stats.visible(true);stats.map(26000,null,[]);stats.map(26010,null,[]);
  expect(stats.snapshot()).toMatchObject({seconds:5,frames:7,fps:23,p95:130,gaps:1,longest:130,busy:1,
    cameraFrames:7,cameraFps:22.1,attacks:1,closeups:1,wounds:1,rolls:1,moves:1,requests:1,errors:1,rpcMax:270,
    receiveMax:23,serverMax:310,late:1,measured:2,longTasks:1,taskMax:66});
  expect(JSON.stringify(stats.packet())).not.toMatch(/sensitive|private/);
  expect(meter.token).toBe(0);
});

it('keeps per-tab counters across duplicate or reordered reports and bounds stale retention',()=>{
  let t=0;
  const room=rehearsalRoom(()=>t),a=rehearsalMeter({tab}),b=rehearsalMeter({tab:tab.replace(/^1/,'2')});
  const read=()=>room.read('fight',2,'owner',a.snapshot());
  const first=a.packet();a.visible(true);a.move();
  const next=a.packet();
  room.receive('A',{...next,secret:'never'});room.receive('A',b.packet());room.receive('B',first);
  room.receive('C',{...next,fps:-2});room.receive('C',{...next,tab:'invalid'});
  expect(read().devices).toHaveLength(4);
  t=16500;room.receive('A',next);room.receive('A',first);
  expect(read().devices[1]).toMatchObject({stale:true,age:16,data:{moves:1}});
  expect(read().devices[1].data).not.toHaveProperty('secret');
  room.receive('A',a.packet());expect(read().devices[1].stale).toBe(false);
  const report=reportSnapshot({rehearsal:read(),players:[],connected:true});
  expect(report.devices.slice(1).map(d=>d.view)).toEqual([1,2,1]);
  t=121000;expect(read().devices).toHaveLength(2);
  room.clear();expect(read().devices).toHaveLength(1);
});

it('fits 64 frame receipts plus telemetry inside the SQL limit with no extra heartbeat',()=>{
  let time=0;
  const stats=rehearsalMeter({tab}),r=frameReports(()=>time);
  const first=r.prepare();first.finish({accepted:true,clock:time});
  time+=5000;expect(r.prepare().report).toBeNull();
  for(let i=0;i<64;i++)r.frame({cueId:String(i).padStart(36,'0')});
  const {report}=r.prepare();report.rehearsal=stats.packet();
  expect(report.frames).toHaveLength(64);
  expect(JSON.stringify(report,null,2).length).toBeLessThan(8192);
});

it('retains the observed origin for a late route and cancels it on a round change',()=>{
  let now=0;
  const onStart=vi.fn(),cancel=vi.fn();
  const travel=liveTravel({now:()=>now,motion:()=>80,recoverArrival:true,onTravel:()=>{},onStart});
  const render=(q,round=1)=>travel.render([{id:'h',cell:[q,0],token:{dataset:{},
    animate:()=>({finished:new Promise(()=>{}),cancel})}}],{xPitch:20,rowPitch:18},round);
  render(0);render(1);now=670;
  expect(travel.move('h',[[0,0],[1,0]])).toBe(true);
  expect(travel.move('h',[[0,0],[1,0]])).toBe(true);
  expect(onStart).toHaveBeenCalledOnce();
  travel.clear();render(1);render(2);render(2,2);
  expect(travel.move('h',[[1,0],[2,0]])).toBe(false);
  expect(onStart).toHaveBeenCalledOnce();
  travel.clear();
});

it('separates first response from queued playback and never gives the rolling die a landed pose',()=>{
  vi.useFakeTimers();vi.setSystemTime(0);
  const rows=new Map([['a',{}]]),marks=[];
  const view={show:e=>marks.push([e.data.stage,e.landed,e.queuedPresentation])};
  const queue=rollSequence(view,()=>rows,()=>true,Date.now,()=>640);
  for(const kind of ['attack','body','damage'])queue.show({actor:'a',data:{kind,stage:'result',faces:[[20,10]]}},rows);
  vi.advanceTimersByTime(3000);
  expect(marks).toEqual([false,true,true].flatMap(queued=>[['rolling',false,queued],['result',true,queued]]));
});
