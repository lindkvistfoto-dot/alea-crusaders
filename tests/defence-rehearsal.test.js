import {expect,it} from 'vitest';
import {duelDistance} from '../features/map/prometheus/sword-defence.js';
import {availableFor,clipFor,clips,defenceFor,groups,rehearsal} from '../dev-tests/prometheus-149/rehearsal.js';

const cuts=clips.filter(c=>c.kind==='cut');
const defences=clips.filter(c=>c.attack);

it('offers a shield and a weapon response to every cut on both humanoids',()=>{
  expect(cuts).toHaveLength(8);
  expect(defences).toHaveLength(16);
  for(const [kind,title] of [['block','Sköldblockeringar'],['parry','Vapenpareringar']]){
    const choices=groups.find(([name])=>name===title)[1];
    expect(choices.map(c=>c.attack)).toEqual(cuts.map(c=>c.id));
    for(const cut of cuts){
      const clip=defenceFor(cut.id,kind);
      expect(choices).toContain(clip);
      expect(clipFor(clip.id)).toBe(clip);
      expect(availableFor(clip,'astrid')).toBe(true);
      expect(availableFor(clip,'guard')).toBe(true);
      expect(availableFor(clip,'evalin')).toBe(false);
    }
  }
});

it('faces the correct incoming cut and preserves the defended pose when pausing, mirroring or hiding the attacker',()=>{
  for(const clip of defences)for(const role of ['astrid','guard']){
    const mirror=role==='guard';
    const time=clip.impact+.075;
    const shot={clip,role,mirror,time,w:393,h:448};
    const {items:[defender,attacker],rect}=rehearsal(shot);
    expect(rect.principals).toBe(2);
    expect(defender).toMatchObject({model:role,motion:clip.id,motionTime:time,angle:0});
    expect(attacker).toMatchObject({model:role==='guard'?'astrid':'guard',motion:clip.attack,
      motionTime:time,bound:clip.kind,angle:Math.PI});
    expect((attacker.y-defender.y)/rect.r).toBeCloseTo(duelDistance);
    expect(attacker.y).toBe(-defender.y);
    for(const item of [attacker,defender]){
      expect(item.kit.startsWith('left-')).toBe(mirror);
      expect(item.source_type).toBe(item.model==='guard'?'monster':'character');
    }
    const solo=rehearsal({...shot,solo:true});
    expect(solo.rect.principals).toBe(1);
    expect(solo.items).toEqual([{...defender,y:0}]);
    expect(rehearsal(shot).items).toEqual([defender,attacker]);
  }
});

it('keeps the original attacks and sword sequence unopposed',()=>{
  for(const clip of [...cuts,clipFor('series')]){
    const shot=rehearsal({clip,time:clip.impact??5.2,w:960,h:540});
    expect(shot.rect.principals).toBe(1);
    expect(shot.items).toHaveLength(1);
    expect(shot.items[0].bound).toBeUndefined();
  }
});
