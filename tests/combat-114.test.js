import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {trayModel,replayRotation} from '../src/features/dice/initiative/dice.js';
import {combatRollPublisher} from '../features/map/combat-roll-publisher.js';
import {castAhead,remainingFlight,attackReplay,rollSequence,replayEntries} from '../features/map/combat-replay.js';
import {liveTravel,liveReader} from '../features/map/adventure-live.js';

afterEach(()=>vi.useRealTimers());

it('lands each transmitted face on the matching physical side, including the T4 apex',()=>{
  const data=JSON.parse(readFileSync('alea-dicebox-assets-v1.1.4/assets/dice-box/themes/default/default.json','utf8'));
  for(const type of ['d4','d6','d8','d10','d20','d100']){
    const {faces,geometry}=trayModel(data,type);
    const collider=data.meshes.find(m=>m.name===type+'_collider');
    for(const [value,face] of faces){
      for(let i=0;i<6;i++){
        const q=replayRotation(type,value,face,i,.78);
        let best=-Infinity,seen;
        for(const [k,n] of Object.entries(data.colliderFaceMap[type])){
          const heights=collider.indices.slice(3*k,3*k+3).map(index=>{
            const [x,z,y]=collider.positions.slice(index*3,index*3+3);
            return new Vector3(x,y,z).applyQuaternion(q).z;
          });
          const height=type==='d4'?-Math.max(...heights):Math.min(...heights);
          if(height>best){best=height;seen=n;}
        }
        expect(seen,type+' '+value).toBe(value);
      }
    }
    geometry.dispose();
  }
});

it('shows only supplied faces, splits percentiles and leaves raw T3 unknown',()=>{
  const dice=faces=>replayEntries({stage:'result',faces},'#123456').map(d=>[d.type,d.value]);
  expect(dice([[3,2],[8,3]])).toEqual([['d8',3]]);
  expect(dice([[100,100],[100,7],[100,40]])).toEqual([
    ['d100',0],['d10',10],['d100',0],['d10',7],['d100',40],['d10',10]]);
  expect(dice([[20,21]])).toEqual([]);
  expect(dice(Array(7).fill([20,1]))).toEqual([]);
});

const actors=new Map([['a',{id:'a'}],['b',{id:'b'}]]);
const event=(revision,kind,stage='result',outcome=null)=>({
  revision,actor:'a',target:'b',kind:'dice',data:{kind,stage,outcome,faces:stage==='result'?[[20,7]]:[]}
});

it('a direct roll and a reordered reconnect batch display once in order without holding the board',async()=>{
  vi.useFakeTimers();
  const shown=[],reload=vi.fn();
  const view={show:e=>shown.push([e.data.kind,e.data.stage,e.data.outcome])};
  const replay=rollSequence(view,()=>actors,()=>true,Date.now);
  const a=event(2,'attack','rolling'),b=event(3,'attack','result','success');
  const batch=[event(7,'damage'),event(5,'body'),event(6,'body','outcome','head'),a,b,event(4,'body','rolling')];
  const reader=liveReader({responsive:true,available:()=>true,reload,
    deliver:e=>replay.show(e,actors),read:async cursor=>cursor===null?
      {revision:1,state:1,events:[]}:{revision:7,state:2,events:batch}});
  await reader.start();reader.push(a);reader.push(b);await reader.refresh();
  expect(reload).toHaveBeenCalledOnce();
  expect(shown).toEqual([['attack','rolling',null],['attack','result','success']]);
  vi.advanceTimersByTime(1800);
  expect(shown.slice(2)).toEqual([['body','result','head'],['damage','result',null]]);
  expect(batch[1].data.outcome).toBeNull();
  reader.stop();
});

it('cancels a queued card on loss of visibility or leaving, even if the viewer returns',()=>{
  vi.useFakeTimers();
  const view={show:vi.fn(()=>true),clear:vi.fn(),restrict:vi.fn()};
  const seq=rollSequence(view,()=>actors,()=>true,Date.now);
  seq.show(event(1,'attack'),actors);seq.show(event(2,'shield'),actors);
  seq.restrict(new Map());vi.advanceTimersByTime(1000);
  expect(view.show).toHaveBeenCalledOnce();
  seq.show(event(3,'body'),actors);seq.show(event(4,'damage'),actors);seq.clear();
  vi.runAllTimers();expect(view.show).toHaveBeenCalledTimes(2);
});

it('recovers missing attack starts once and pairs confirmation only with the same opponent',()=>{
  vi.useFakeTimers();
  const fx={finish:vi.fn(),stop:vi.fn()},start=vi.fn(()=>fx);
  const replay=attackReplay({start,reduced:()=>false});
  const play=(stage,outcome,confirmation=false,id='b')=>replay.accept({id:'a'},{id},
    {kind:'melee',stage,outcome,confirmation},true);
  play('result','success');expect(fx.finish).toHaveBeenCalledWith('success');
  play('rolling');play('result');play('rolling',null,true);
  play('outcome','fail',true,'c');expect(fx.finish).toHaveBeenCalledOnce();
  play('result','special',true);
  expect(fx.finish).toHaveBeenLastCalledWith('special');expect(start).toHaveBeenCalledTimes(2);
  play('rolling');replay.restrict(new Map());expect(fx.stop).toHaveBeenCalledOnce();
});

it('accepts a just observed displacement only once within its own round, sharing the initial clock',()=>{
  let t=10;
  const onTravel=vi.fn(),travel=liveTravel({recoverArrival:true,onTravel,now:()=>t,motion:()=>80});
  const render=(q,round=1)=>travel.render([{id:'a',cell:[q,0],
    token:{animate:()=>({finished:new Promise(()=>{}),cancel(){}})}}],{xPitch:20,rowPitch:16},round);
  const path=[[0,0],[1,0]];
  render(1);expect(travel.move('a',path)).toBe(false);
  render(0);render(1);t=55;
  expect(travel.move('a',path)).toBe(true);
  expect(onTravel.mock.calls[0].slice(0,3)).toEqual(['a',10,240]);
  expect(travel.move('a',path)).toBe(true);
  expect(onTravel).toHaveBeenCalledOnce();
  travel.clear();render(0);render(1,2);expect(travel.move('a',path)).toBe(false);
  render(0,2);render(1,2);t+=300;expect(travel.move('a',path)).toBe(false);
});


it('dispatches the single sampled face before either animation without awaiting a response',async()=>{
  vi.useFakeTimers();
  const order=[];
  let finish;
  const publish=combatRollPublisher({id:'f',active:true},body=>{
    order.push(['sent',body.p_faces]);
    return new Promise(resolve=>{finish=resolve;});
  },true);
  const event={kind:'attack',roller:actors.get('a'),target:actors.get('b')};
  const cast=castAhead(publish,{show:e=>order.push([e.data.stage,e.data.faces])},()=>true,()=>false);
  cast(event,[{sides:20,value:15}]);
  await vi.advanceTimersByTimeAsync(74);
  expect(order).toEqual([['sent',[[20,15]]]]);
  await vi.advanceTimersByTimeAsync(1);
  expect(order[1]).toEqual(['rolling',[]]);
  await vi.advanceTimersByTimeAsync(640);
  finish();
  expect(order[2]).toEqual(['result',[[20,15]]]);
});

it('catches up from the server clock, holding an early outcome until landing',()=>{
  vi.useFakeTimers();
  const rows=[],view={show:e=>rows.push([e.data.stage,e.data.faces,e.data.outcome])};
  const seq=rollSequence(view,()=>actors,()=>true,Date.now,e=>remainingFlight(e,1090));
  const result={...event(1,'damage'),sentAt:1000};
  seq.show(result,actors);
  seq.show(event(2,'damage','outcome','success'),actors);
  vi.advanceTimersByTime(624);
  expect(rows).toEqual([['rolling',[],null]]);
  vi.advanceTimersByTime(1);
  expect(rows[1]).toEqual(['result',[[20,7]],'success']);
  expect(remainingFlight(result,null)).toBe(640);
  expect(remainingFlight(result,2000)).toBe(0);
});

it('dispatches the next face while the prior roll is still legible',async()=>{
  vi.useFakeTimers();
  const publish=vi.fn((...args)=>args.at(-1)(true)),show=vi.fn();
  show.mockReturnValue(true);
  const cast=castAhead(publish,{show},()=>true,()=>false);
  cast({kind:'attack',roller:actors.get('a')},[{sides:20,value:4}]);
  await vi.advanceTimersByTimeAsync(715);
  show.mockClear();
  cast({kind:'damage',roller:actors.get('a')},[{sides:8,value:6}]);
  expect(publish).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(239);
  expect(show).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(476);
  expect(show.mock.calls.map(([e])=>e.data.stage)).toEqual(['rolling','result']);
});

it('queues the entire chain before landing and keeps private rolls out of transport and camera hints',async()=>{
  vi.useFakeTimers();
  const bodies=[],prepare=vi.fn(),shown=[];
  const publish=combatRollPublisher({id:'f',active:true},body=>bodies.push(body),true);
  const cast=castAhead(publish,{show:e=>shown.push([e.data.kind,e.data.stage,e.data.outcome])},()=>true,()=>false,prepare);
  for(const [kind,outcome] of [['attack','success'],['body','head'],['damage'],['erf'],['magic']]){
    const d={kind,roller:{id:'a',visible_to_players:kind!=='magic'},target:{id:'b'},localOnly:kind==='erf'};
    const rolls=[{sides:kind==='erf'?3:20,value:2}];
    cast(d,rolls);
    await Promise.resolve();
    if(outcome){publish(d,'outcome',[],outcome,rolls);cast.outcome(rolls,outcome);}
  }
  await vi.advanceTimersByTimeAsync(1);
  expect(bodies.map(b=>b.p_outcome)).toEqual(['success','head',null]);
  expect(prepare.mock.calls).toEqual([[{actor:'a',target:'b',data:{kind:'attack',stage:'rolling'}}]]);
  await vi.runAllTimersAsync();
  expect(shown.filter(r=>r[1]==='result').map(r=>r[2])).toEqual(['success','head',undefined,undefined,undefined]);
  expect(shown.filter(r=>r[1]==='rolling')).toHaveLength(5);
});

it('ignores a delayed dispatch after leaving and never restarts a cast on a failed response',async()=>{
  vi.useFakeTimers();
  let dispatch;
  const view={clear:vi.fn(),show:vi.fn(()=>true)};
  const cast=castAhead((...args)=>{dispatch=args.at(-1);},view,()=>true,()=>false);
  const roll=()=>cast({kind:'parry',roller:actors.get('a')},[{sides:20,value:9}]);
  roll();cast.clear();dispatch(true);
  await vi.runAllTimersAsync();
  expect(view.show).not.toHaveBeenCalled();
  roll();dispatch(true);dispatch(false);
  await vi.runAllTimersAsync();
  expect(view.show.mock.calls.map(([e])=>e.data.stage)).toEqual(['rolling','result']);
});
