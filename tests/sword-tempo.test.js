import {expect,it} from 'vitest';
import {swordForms} from '../features/map/prometheus/sword-forms.js';
import {swordDefences} from '../features/map/prometheus/sword-defence.js';
import {swordTempo} from '../features/map/prometheus/sword-tempo.js';
import {clipFor,clips,rehearsal,sample} from '../dev-tests/prometheus-149/rehearsal.js';
import {advance,studioSettings,timeline} from '../dev-tests/prometheus-149/studio.js';

const cuts=swordForms.filter(c=>c.kind==='cut');
const settings=(clip,params='')=>studioSettings(new URLSearchParams(params),clip);
const speedAt=(curve,t)=>{
  const p=curve.playTime(t);
  return (curve.sourceTime(p+.00001)-curve.sourceTime(p-.00001))/.00002;
};

it('gives each heavy cut five phases with smooth joins and reversible seeking',()=>{
  expect(cuts).toHaveLength(8);
  for(const clip of cuts){
    const c=swordTempo(clip);
    expect(c.impact).toBeGreaterThan(.6);
    expect(c.impact).toBeLessThan(.73);
    expect(c.duration).toBeGreaterThan(1.45);
    expect(c.duration).toBeLessThan(1.66);
    expect(c.sourceTime(0)).toBe(0);
    expect(c.sourceTime(c.duration)).toBe(clip.duration);
    for(const [offset,rate] of [[-.6,1.4],[-.35,1.6],[0,1.75],[.19,1.5],[.55,1.35]]){
      expect(speedAt(c,clip.impact+offset)).toBeCloseTo(rate,6);
    }
    let previous=0,maxChange=0,lastRate=1.4;
    for(let i=1;i<=1000;i++){
      const target=c.duration*i/1000,source=c.sourceTime(target);
      const rate=(source-previous)*1000/c.duration;
      maxChange=Math.max(maxChange,Math.abs(rate-lastRate));
      if(rate<1.34999||rate>1.75001||Math.abs(c.playTime(source)-target)>1e-8)
        throw new Error(clip.id+' invalid clock at '+target);
      previous=source;
      lastRate=rate;
    }
    expect(maxChange).toBeLessThan(.012);
  }
});

it('samples all sword and shield contacts at the same instant for both actors and hands',()=>{
  expect(swordDefences).toHaveLength(16);
  for(const clip of swordDefences){
    const c=swordTempo(clip),swing=swordTempo(clipFor(clip.attack));
    expect(c.sourceTime).toBe(swing.sourceTime);
    expect(speedAt(c,clip.impact)).toBeCloseTo(1.75,6);
    const hit=advance(clip,0,c.impact,false,settings(clip));
    expect(hit.time).toBeCloseTo(clip.impact,9);
    for(const role of ['astrid','guard'])for(const mirror of [true,false]){
      const {items:[guard,attacker]}=rehearsal({clip,time:hit.time,role,mirror,w:393,h:448});
      expect(guard.motionTime).toBeCloseTo(clip.impact,9);
      expect(attacker.motionTime).toBe(guard.motionTime);
      expect(attacker.bound).toBe(clip.kind);
    }
  }
  const lead=swordTempo(clipFor('block-up-right')).impact-swordTempo(clipFor('parry-up-right')).impact;
  expect(lead).toBeCloseTo(.05/1.75,8);
});

it('leaves guard, thrusts, magic and HERO MOVES untouched, even in the continuous sequence',()=>{
  const series=clipFor('series'),clock=timeline(series,'combat');
  const included=clips.filter(c=>c.id==='guard'||c.kind==='cut'||c.kind==='thrust');
  let play=0,source=0;
  for(const c of included){
    const local=timeline(c,'combat');
    const t=play+local.duration*.63;
    const frame=sample(series,clock.sourceTime(t));
    expect(frame.clip).toBe(c);
    expect(frame.time).toBeCloseTo(local.sourceTime(local.duration*.63),8);
    expect(clock.playTime(source)).toBeCloseTo(play,8);
    play+=local.duration;
    source+=c.duration;
  }
  expect(clock.duration).toBeCloseTo(play,8);
  expect(clock.sourceTime(play)).toBeCloseTo(series.duration,8);
  for(const clip of clips.filter(c=>!c.attack&&c.kind!=='cut'&&c!==series)){
    expect(swordTempo(clip)).toBeUndefined();
    expect(settings(clip).speed).toBe(1);
    expect(advance(clip,.27,.12,false,{speed:'combat'}).time).toBeCloseTo(.39);
  }
});

it('compares original A with combat B, keeps fixed speed links and handles loop overshoot',()=>{
  const clip=clipFor('parry-up-right'),c=swordTempo(clip);
  const a=settings(clip,'compare=1'),b=settings(clip,'compare=1&take=b&speed=combat');
  expect(a.speed).toBe('combat');
  expect(settings(clip,'speed=1').speed).toBe(1);
  expect(settings(clip,'speed=1.5').speed).toBe(1.5);
  expect(advance(clip,0,.2,true,a).time).toBeCloseTo(.2);
  expect(advance(clip,0,.2,true,b).time).toBeCloseTo(.28);
  expect(advance(clip,clip.impact,0,true,b).time).toBe(clip.impact);
  const end=c.sourceTime(c.duration-.01);
  expect(advance(clip,end,.04,false,b).stop).toBe(true);
  expect(advance(clip,end,.04,true,settings(clip)).time).toBeCloseTo(.03*1.4);
  for(const fps of [24,30,60,120]){
    let t=0;
    for(let i=0;i<fps;i++)t=advance(clip,t,1/fps,false,b).time;
    expect(t).toBeCloseTo(c.sourceTime(1),8);
  }
});
