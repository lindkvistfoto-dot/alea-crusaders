import {canUseMotion} from '../features/map/prometheus/hero-moves.js';
import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {airToken,airPreparation} from '../features/map/prometheus/air-cue.js';
import {airState} from '../features/map/prometheus/air-path.js';
import {airFocus} from '../features/map/prometheus/astrid-ritual.js';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {clipAt} from '../features/map/prometheus/astrid-motion.js';
import {actorOf,availableFor,groups,clipFor,clipName,clips,rehearsal,sample} from '../dev-tests/prometheus-149/rehearsal.js';

afterEach(()=>vi.unstubAllGlobals());

it('recognises the exact pending action for Astrid and excludes other spells, actors and plans',()=>{
  vi.stubGlobal('CSS',{escape:s=>s});
  const visual={dataset:{castingId:'a'}};
  const map={querySelector:q=>q.includes('[data-token-id="h"]')?visual:null};
  const hero={id:'h',visible_to_players:true,source_type:'character',side:'heroes',status:'active',
    q:2,r:1,name_snapshot:'Astrid Eldhjärta'};
  const data={action_key:'spell_cast',casting_spell:true,spell_name:'Luftväg (F)'};
  const row={id:'a',combat_id:'f',combatant_id:'h',action_type:'spell',round_number:2,
    slot_key:'primary',player_visible:true,status:'planned',source_data:data};
  const state={enabled:true,motion:true,fight:{id:'f',round_number:3},actions:[row]};
  const token=(action={},actor={},view={})=>airToken({...state,actions:[{...row,...action}],...view},map,{...hero,...actor});
  expect(token()).toBe(visual);
  expect(token({source_data:{...data,spell_name:null,spell_key:'luftvag'}})).toBe(visual);
  for(const a of [{id:'b'},{combat_id:'g'},{combatant_id:'x'},{action_type:'attack'},
    {slot_key:'reaction'},{player_visible:false},{status:'resolved'},{round_number:4}])expect(token(a)).toBeFalsy();
  for(const d of [{action_key:'other'},{spell_name:'Luftväg II'},{casting_spell:false},
    {magic_binding:{code:'spell_eld'}},{magic_casting:{quick:true}}])expect(token({source_data:{...data,...d}})).toBeFalsy();
  for(const c of [{visible_to_players:false},{state:{in_reserve:true}},{status:'dead'},
    {name_snapshot:'Lyra Gråväv'}])expect(token({},c)).toBeFalsy();
  for(const s of [{enabled:false},{motion:false},{planning:true}])expect(token({},{},s)).toBeFalsy();
});

it('restarts on a fresh action, leaves gait and defence in control and stops on cancellation',()=>{
  const prepare=airPreparation(),state={fight:{id:'fight'}};
  const read=(now,other,cue)=>{
    const hero={id:'h',airId:'a',...other};
    prepare(state,[hero],now,cue);
    return hero.motionTime;
  };
  expect(read(900)).toBe(0);
  expect(read(1350)).toBeCloseTo(.45);
  expect(read(1750,{gait:{weight:1}})).toBeUndefined();
  expect(read(1900,{incoming:true})).toBeUndefined();
  expect(read(2000,{},{b:{id:'h'}})).toBeUndefined();
  expect(read(2100)).toBeCloseTo(1.2);
  expect(read(2200,{airId:'b'})).toBe(0);
  prepare(state,[],2300);
  expect(read(2600,{airId:'b'})).toBe(0);
});

it('anchors the effect on both palms, reuses it on seeks and restores the original sword and shield',()=>{
  const data=gunzipSync(readFileSync('features/map/prometheus/astrid-86.bin'));
  const actor=createAstrid86(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  const {node,shield,palette,react}=actor;
  const weapon=()=>palette.slice(70*16,71*16);
  shield.visible=true;
  react({});
  const initial=weapon();
  const play=motionTime=>react({motion:'air-path',motionTime,ground:{pitch:.08,foot:(x,z)=>.02*x+.01*z}});
  play(3.1);
  const effect=node.children.find(c=>c.label==='Luftväg');
  const lamp=effect.children.at(-1),first=palette.slice();
  expect(lamp.intensity).toBeGreaterThan(0);
  expect([lamp.position.x,lamp.position.y,lamp.position.z]).toEqual(airFocus(3.1,palette).map(n=>expect.closeTo(n,5)));
  expect(shield.visible).toBe(false);
  expect(weapon()).not.toEqual(initial);
  play(1.2);play(3.1);
  expect(palette).toEqual(first);
  expect(node.children.filter(c=>c.label==='Luftväg')).toHaveLength(1);
  react({motion:'air-path',motionTime:3.1,incoming:true,kind:'miss'});
  expect(effect.visible).toBe(false);
  expect(lamp.intensity).toBe(0);
  expect(shield.visible).toBe(true);
  expect(weapon()).toEqual(initial);
  for(const t of [NaN,-.1,Infinity])expect(clipAt('air-path',t)).toBeUndefined();
  expect(airState(0,[0,0,0])).toMatchObject({wind:0,gather:0,reach:0});
  expect(airState(27,[1,2,3])).toEqual(airState(3,[1,2,3]));
  actor.destroy();
});

it('seeks the continuous sequence in both armatures and mirrors the actor-relative cut labels',()=>{
  const series=clipFor('series');
  let t=0;
  for(const c of clips.filter(c=>c.id==='guard'||c.kind==='cut'||c.kind==='thrust')){
    expect(sample(series,t+.01).clip).toBe(c);
    for(const role of ['astrid','guard']){
      const {items:[p],rect}=rehearsal({clip:series,role,mirror:true,time:t+.01,w:412,h:540});
      expect(p.model).toBe(role);expect(p.motion).toBe(c.id);
      expect(p.motionTime).toBeCloseTo(.01);
      expect(p.kit).toBe(role==='guard'?'left-same-dual':'left-dual');
      expect(Number.isFinite(rect.cam.F)).toBe(true);
    }
    t+=c.duration;
  }
  expect(t).toBeCloseTo(series.duration);
  expect(clipName(clipFor('cut-left'),true)).toBe('Svep från vänster');
  expect(actorOf(clipFor('air-path'),'guard')).toBe('astrid');
  const clip=clipFor('spear-flourish');
  const {items:[p]}=rehearsal({clip,mirror:true,time:1.75,w:960,h:640});
  expect(p.data).toMatchObject({motion:clip.id,mirror:true,armed:true,motionTime:1.75});
});

it('fits the blade at the start of the full series and keeps the guard orbit continuous',()=>{
  const shot=(id,time)=>rehearsal({clip:clipFor(id),time,w:904,h:680});
  const first=shot('series',0).rect.cam;
  expect(first.mid+first.D*Math.tan(first.fov*Math.PI/360)).toBeGreaterThan(2.4);
  const c=clipFor('guard');
  expect(shot(c.id,c.duration).yaw).toBeCloseTo(shot(c.id,c.peak).yaw);
});

it('reserves exactly two HERO MOVES for player characters, never the allied side as a whole',()=>{
  const moves=groups.find(([name])=>name==='HERO MOVES')[1];
  expect(moves.map(c=>c.id)).toEqual(['victory','spear-flourish']);
  expect(moves.filter(c=>availableFor(c,'astrid'))).toEqual([clipFor('victory')]);
  expect(moves.filter(c=>availableFor(c,'evalin'))).toEqual([clipFor('spear-flourish')]);
  expect(moves.filter(c=>availableFor(c,'guard'))).toEqual([]);
  const catalogue=groups.flatMap(([,items])=>items);
  expect(new Set(catalogue)).toEqual(new Set(clips));
  expect(catalogue).toHaveLength(clips.length);
  for(const clip of moves){
    expect(canUseMotion(clip.id,'character')).toBe(true);
    for(const source of ['npc','monster','heroes',undefined,null])expect(canUseMotion(clip.id,source)).toBe(false);
    const shot=role=>rehearsal({clip,role,time:1.75,w:960,h:640}).items[0];
    const actor=shot(actorOf(clip));
    expect((actor.data||actor).source_type).toBe('character');
    expect(clipFor(clip.id,'guard').id).toBe('guard');
    expect(shot('guard')).toMatchObject({model:'guard',source_type:'monster',motion:'guard'});
  }
  for(const clip of clips.filter(c=>!moves.includes(c)))expect(canUseMotion(clip.id,'npc')).toBe(true);
  expect(clipAt('air-path',1).id).toBe('air-path');
});
