import {expect,it,vi} from 'vitest';
import {prometheus} from '../features/map/prometheus/controller.js';
import {adaptiveQuality} from '../features/map/prometheus/quality.js';
import {nextFrame,selectFrame,webglBudget} from '../features/map/prometheus/graphics-budget.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';

it('keeps the cadence on a 75 Hz display and skips slots after a stall',()=>{
  let due=0,count=0;
  for(let n=0;n<750;n++){
    const now=1000*n/75;
    if(now+1>=due){
      count++;
      due=nextFrame(due,now,30);
    }
  }
  expect(count).toBe(300);
  expect(nextFrame(10,1100,20)).toBe(1150);
});

it('only a measured fast Auto duel can use 60 fps, and only on the next action',()=>{
  for(const [mode,expected] of [['auto',60],['medium',30],['low',20],['flat',0]]){
    const q=adaptiveQuality(mode);
    q.warm([3,5,4]);
    for(let i=0;i<20;i++)q.sample(7,9,16.7,33.3);
    expect(q.fps).toBeLessThanOrEqual(30);
    q.begin();
    expect(q.fps).toBe(expected);
    if(expected===60){
      for(let i=0;i<3;i++)q.sample(14,17,16.7,33);
      expect([q.fps,q.width]).toEqual([30,560]);
    }
  }
  for(const times of [[7,9,33,33],[7,9,16,50],[7,14,16,33],[7,9,16,0]]){
    const q=adaptiveQuality();
    q.warm([3,5,4]);
    for(let i=0;i<30;i++)q.sample(...times);
    q.begin();
    expect(q.fps).toBe(30);
  }
});

const fast={model:'lyra',now:100,work:6,elapsed:9,interval:33,fps:30};
it('fast spells cannot mask expensive flames, recovery is delayed and capped locally',()=>{
  const a=webglBudget('auto'),b=webglBudget('medium');
  for(let i=0;i<10;i++){
    a.sample({...fast,model:'fire',elapsed:60});a.sample(fast);
  }
  expect([a.level,a.changes,b.level]).toEqual([0,2,1]);
  for(let i=0;i<30;i++){a.sample(fast);b.sample(fast);}
  a.recover(4900);expect(a.level).toBe(0);
  a.recover(6100);a.recover(12000);
  expect(a.level).toBe(1);
  for(let i=0;i<30;i++)a.sample({...fast,now:12500});
  a.recover(13000);b.recover(13000);
  expect([a.level,a.changes,b.level]).toEqual([2,4,1]);
});

it('recognises compositor stalls and tolerates low intentional frame rates and isolated spikes',()=>{
  const q=webglBudget('low');
  q.sample({...fast,work:110,elapsed:200});
  q.sample({...fast,interval:NaN});
  for(let i=0;i<50;i++)q.sample({...fast,fps:10,interval:102});
  expect(q.level).toBe(0);
  for(let i=0;i<5;i++)q.sample({...fast,interval:60});
  expect(q.level).toBe(-1);
  q.recover(30000);
  expect(q.level).toBe(-1);
});

it('reserves the next frame for the earliest action, with only warm affordable work in spare slots',()=>{
  const cold={due:0},idle={due:2,warm:true,cost:8};
  const move={cue:{},due:120},cast={cast:{},due:105};
  const a=[cold,idle,move,cast];
  expect(selectFrame(a,100,false,true)).toEqual({chosen:cast,count:2,visible:4,background:true});
  expect(selectFrame(a,70,false,true).chosen).toBe(idle);
  idle.cost=42;
  expect(selectFrame(a,70,false,true).chosen).toBe(cast);
  cast.due=130;
  expect(selectFrame(a,120,false,true).chosen).toBe(move);
  expect(selectFrame([idle],120,true,true).background).toBe(true);
  expect(selectFrame([idle],120,false,false).chosen).toBeUndefined();
});

it('WebGL interval counters respect per-action goals and measurement boundaries',()=>{
  const meter=frameMeter();
  meter.start();const token=meter.token;
  meter.webgl(token,4,6,null,0,20);
  meter.webgl(token,7,10,null,60,20);
  meter.webgl(token,7,10,null,60,30);
  meter.interrupt();meter.webgl(token,7,10,null,5555,30);
  const stats=meter.stop();
  expect(stats.webglInterval.count).toBe(2);
  expect(stats.webglLate).toBe(1);
  expect(stats.webglWorker.count).toBe(3);
  meter.start();expect(meter.snapshot().webglInterval).toBeNull();
});

it('offscreen idle models neither draw nor reduce the visible budget, but a cue still runs',()=>{
  const visible={due:5,inView:true},hidden={due:0,inView:false};
  const choose=()=>selectFrame([visible,hidden],10,false,true);
  expect(choose()).toMatchObject({chosen:visible,visible:1});
  visible.inView=false;
  expect(choose().chosen).toBeUndefined();
  hidden.cue={};
  expect(choose().chosen).toBe(hidden);
});

it('a missing WebGL model restores artwork, allows a local retry and ignores a stale reply',()=>{
  vi.useFakeTimers();
  try{
    const workers=[],notices=[],levels=[];
    vi.stubGlobal('Worker',class{
      constructor(){workers.push(this);}
      postMessage(data){this.job=data;}
      terminate(){this.stopped=true;}
    });
    vi.stubGlobal('CSS',{escape:x=>x});
    vi.stubGlobal('document',{hidden:false,addEventListener(){}});
    vi.stubGlobal('cancelAnimationFrame',()=>{});
    const visual={dataset:{size:88},isConnected:true,querySelector:()=>null};
    const token={isConnected:true,querySelector:()=>visual};
    const actor={id:'a',source_type:'character',side:'heroes',status:'active',
      name_snapshot:'Lyra Gråväv',visible_to_players:true,q:0,r:0};
    const state={enabled:true,motion:true,viewer:'P',actors:[actor],actions:[],
      root:{querySelector:()=>({querySelector:()=>token})},
      fight:{id:'f',campaign_id:'game',active_actor_id:'a',round_number:1}};
    const engine=prometheus({mode:'auto',view:()=>state,
      onFallback:why=>notices.push(why),onHexQuality:l=>levels.push(l)});
    engine.confirmed();vi.advanceTimersByTime(1);
    const first=workers[0],serial=first.job.serial;
    first.onmessage({data:{serial,failed:true}});
    expect(first.stopped).toBe(true);
    expect(engine.stats().reason).toBeNull();
    expect(engine.stats().magic.failed).toBe(true);
    expect(notices).toEqual(['webgl']);
    engine.configure('auto');vi.advanceTimersByTime(1);
    expect(workers[1].job.model).toBe('lyra');
    const close=vi.fn();
    first.onmessage({data:{serial,image:{close}}});
    expect(close).toHaveBeenCalledOnce();
    expect(engine.stats().magic.failed).toBe(false);
    expect(levels).toEqual([2,0,2]);
    expect(notices).toEqual(['webgl',null]);
    engine.configure('flat');vi.advanceTimersByTime(5000);
    expect(workers[1].stopped).toBe(true);
    expect(workers).toHaveLength(2);
  }finally{vi.unstubAllGlobals();vi.useRealTimers();}
});
