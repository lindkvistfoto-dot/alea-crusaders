import {afterEach,expect,it,vi} from 'vitest';
import {profile,watchBoards,deliveryTiming,faultAt,phaseStats} from '../scripts/encounter-control.mjs';
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

it('keeps the short control out of the long job and protects the normal comparison',()=>{
  const text='mode=step26\nseries=control39\n';
  expect(profile(true,text)).toBe('control');
  expect(()=>profile(false,text)).toThrow();
  expect(()=>profile(true,text.replace('26','30'))).toThrow();
  expect(profile(false,'regular')).toBe('endurance');
  expect(profile(true,'mode=step30')).toBe('comparison');
  expect(profile(true,'mode=step26')).toBe('comparison');
});
it('keeps deliberate faults separate and preserves the original 1000-event schedule',()=>{
  const faults=(n,short)=>Array.from({length:n},(_,i)=>faultAt(i,short)).filter(Boolean);
  expect(faults(72,true)).toEqual(['disconnect','503','hidden','slowTurn']);
  expect(faultAt(27,false)).toBeNull();
  expect(faults(1000,false)).toHaveLength(15);
});
it('requires a fresh render of the exact position and movement allowance',()=>{
  const render=vi.fn();
  vi.useFakeTimers();vi.setSystemTime(20);
  vi.stubGlobal('activeCombat',{active_actor_id:'a'});
  vi.stubGlobal('window',{aleaLiveBoardRendered:render});
  watchBoards();
  const move={id:'a',q:1,r:2,movement_remaining:8};
  window.aleaLiveBoardRendered([move]);
  vi.setSystemTime(40);window.aleaLiveBoardRendered([{...move,movement_remaining:6}]);
  expect(window.kandraBoardTime({start:21,move})).toBeUndefined();
  expect(window.kandraBoardTime({start:21,turn:'b'})).toBeUndefined();
  vi.setSystemTime(60);activeCombat.active_actor_id='b';window.aleaLiveBoardRendered([move]);
  expect(window.kandraBoardTime({start:21,move})).toBe(60);
  expect(window.kandraBoardTime({start:21,turn:'b'})).toBe(60);
  expect(render).toHaveBeenCalledTimes(3);
});
it('measures the visible badge, and rejects ambiguous clock estimates',()=>{
  const samples=[{kind:'turn',received:115,frame:160,source:'push',sentAt:1000,serverFrame:1070}];
  vi.stubGlobal('window',{aleaEncounterTiming:{snapshot:()=>({samples})}});
  const sample={kind:'turn',source:'push',received:116,frame:165};
  expect(deliveryTiming({sample,start:100})).toEqual({ms:65,source:'push',renderMs:49,serverToFrame:75});
  expect(deliveryTiming({sample:{...sample,source:'board'},start:100}).serverToFrame).toBeNull();
  samples.push(samples[0]);
  expect(deliveryTiming({sample,start:100}).serverToFrame).toBeNull();
  expect(phaseStats([{lastMs:null},{lastMs:412}]).lastMs).toMatchObject({n:1,p95:412});
});

it('balances the predecessor for each actor and half without changing the last turn',async()=>{
  const {matrixAt}=await import('../scripts/encounter-control.mjs');
  const marker='mode=step30\nseries=matrix40\n';
  expect(profile(true,marker)).toBe('matrix');
  expect(()=>profile(false,marker)).toThrow();
  expect(()=>profile(true,marker.replace('30','26'))).toThrow();
  const events=Array.from({length:48},(_,i)=>matrixAt(i));
  for(const [i,e] of events.entries()){
    if(i>0)expect(e.previous).toBe(events[i-1].kind);
    if(i%4===3)expect(e.kind).toBe('turn');
    expect(e.firstActor).toBe(i%8<4);
  }
  for(const half of [events.slice(0,24),events.slice(24)]){
    for(const a of [true,false]){
      const moves=half.filter(e=>e.firstActor===a&&e.kind==='move');
      expect(moves.map(e=>e.previous).sort()).toEqual(['dice','loss','turn']);
    }
  }
});
