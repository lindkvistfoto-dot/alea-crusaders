import {it,expect} from 'vitest';
import {rank,selection,validPins} from '../features/trophy-room/exhibition.js';
import {mounts} from '../features/trophy-room/hall-camera.js';

const make=(kind,i)=>({
  id:kind+i, kind, name:'Trofé '+i, stars:0, tier:i===10?'gold':'bronze',
  count:i===9?17:1,events:[{date:'2026-03-'+String(i+1).padStart(2,'0')}],
});
const rows=kind=>Array.from({length:12},(_,i)=>make(kind,i));

it('chooses by the selected rule, preserving an archive with every entry',()=>{
  const awards=rows('award');
  expect(rank(awards,'recent')[0].id).toBe('award11');
  expect(rank(awards,'level')[0].id).toBe('award10');
  expect(rank(awards,'count')[0].id).toBe('award9');
  expect(selection(awards,'count',['award1'])[0].id).toBe('award1');
  expect(awards.map(x=>x.id)).toEqual(rows('award').map(x=>x.id));
});

it('limits pins per wall, drops stale IDs and never invents trophies for an empty room',()=>{
  const all=['adventure','award','badge'].flatMap(rows);
  const pins=validPins(['removed','badge0','badge0',...all.map(x=>x.id)],all);
  expect(pins.length).toBe(27);
  expect(pins).not.toContain('removed');
  expect(validPins('bad',all)).toEqual([]);
  const selected=selection(all,'level',pins);
  expect(selected).toHaveLength(27);
  expect(selected.every(row=>pins.includes(row.id))).toBe(true);
  expect(selection([],'recent',pins)).toEqual([]);
});

it('keeps 1–9 projected discs on each wall separate and centered, with no overlapping neighbours',()=>{
  for(const kind of ['award','adventure','badge']){
    for(let n=1;n<=9;n++){
      const group=mounts(rows(kind).slice(0,n));
      expect(group.length).toBe(n);
      for(const [i,p] of group.entries()){
        expect(Math.abs(p.x)+p.r).toBeLessThan(kind==='adventure'?2.25:1.865);
        expect(Math.abs(p.y-p.bay.y)+p.r).toBeLessThan(kind==='adventure'?1.95:1.79);
        for(const q of group.slice(i+1)){
          expect(Math.hypot(p.x-q.x,p.y-q.y)).toBeGreaterThan(p.r+q.r);
        }
      }
    }
  }
});
