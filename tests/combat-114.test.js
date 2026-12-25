import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {trayModel,replayRotation} from '../src/features/dice/initiative/dice.js';
import {attackReplay,rollSequence,replayEntries} from '../features/map/combat-replay.js';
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
