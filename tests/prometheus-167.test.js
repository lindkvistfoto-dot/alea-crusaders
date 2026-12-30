import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {castParticles,failureFrame} from '../features/map/prometheus/fire-cast.js';
import {fireResult,mageFrame} from '../features/map/prometheus/magic-events.js';
import {cameraSubjects} from '../features/map/prometheus/second-camera.js';

afterEach(()=>vi.unstubAllGlobals());

const result={success:false,outcome:'fail'};
const row={action_type:'spell',slot_key:'primary',status:'resolved',player_visible:true,
  source_data:{action_key:'spell_cast',spell_name:'Eld',magic_casting:{quick:true}},result};

it('accepts instant spells, rejects other schools and requires a public resolved outcome',()=>{
  expect(fireResult(row)).toEqual({kind:'orb',outcome:'fail'});
  for(const patch of [{status:'planned'},{player_visible:false},{action_type:'attack'},
    {source_data:{...row.source_data,spell_name:'Jordväg'}}])expect(fireResult({...row,...patch})).toBeUndefined();
  for(const patch of [{success:true},{interrupted:true},{awaiting_antimagic:true},{blocked_by_beskyddare:true},
    {reflected:true},{outcome:'success'}])expect(fireResult({...row,result:{...result,...patch}})).toBeUndefined();
});

it('accentuates a perfect cast without changing its release time or starting a failure',()=>{
  const fire=fireResult({...row,result:{success:true,outcome:'perfect'}});
  const cue={clip:'fire',prepared:true,start:0,success:true};
  const usual=mageFrame(210,0,null,cue),perfect=mageFrame(210,0,null,{...cue,fire});
  expect(perfect.t).toBe(usual.t);
  expect(perfect.failure).toBeUndefined();
  expect(perfect.charge).toBeGreaterThan(usual.charge);
});

it('keeps the failed spell on Lyra even with a distant active target',()=>{
  const s={fight:{active_actor_id:'a'},focus:'b',actors:[],cameraVisible:()=>true};
  const a={id:'a',shown:true,model:'lyra',cue:{target:'b'},data:failureFrame('wall',.12,false)};
  const b={id:'b',shown:true,model:'guard'};
  expect(cameraSubjects([a,b],s)).toEqual([a]);
});

it('uses the same attachment, clears its deformation and returns to a clean hold',async()=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  const actor=await createAlly('lyra',new AbortController().signal),marker={};
  try{
    actor.pose(failureFrame('wall',.12,false),marker);
    const root=actor.node.children.find(n=>n.label==='MA01C');
    const width=root.scale.x;
    expect(root.visible).toBe(true);
    expect(marker.failure.every(Number.isFinite)).toBe(true);
    actor.pose(failureFrame('wall',.46,false),marker);
    expect(root.rotation.x).toBeGreaterThan(.6);
    expect(root.scale.x).toBeLessThan(width);
    actor.pose(failureFrame('orb',.33,true),marker);
    expect(root.scale.x).toBeLessThan(root.scale.y);
    expect(root.rotation.x).toBe(0);
    actor.pose(failureFrame('spirit',.15,false),marker);
    expect(actor.skeleton.inverseBindMatrices.every(Number.isFinite)).toBe(true);
    actor.pose({clip:'idle',t:0},marker);
    expect(root.visible).toBe(false);
    expect(marker.failure).toBeUndefined();
    actor.pose(mageFrame(1150,0,{start:0,clip:'fire',kind:'wall'}),marker);
    expect(root.scale.x).toBe(1);
    expect(root.rotation.x).toBe(0);
    expect(root.children.find(n=>n.label==='ma01cVolume').material.data.curlDown).toBe(0);
    expect(actor.node.children.filter(n=>n.label==='MA01C')).toHaveLength(1);
  }finally{actor.destroy();}
});

it('projects deterministic sparks and smoke in both lenses with no particles below the floor',()=>{
  function points(kind,t,fumble){
    const hits=[],pool={put:(...args)=>hits.push(args)};
    const p={data:failureFrame(kind,t,fumble),angle:.9,terrainY:.3,marker:{failure:[0,1,.6]}};
    castParticles(p,(x,y)=>[x,y],100,pool,pool,0,0);
    return hits;
  }
  for(const kind of ['orb','wall','spirit']){
    expect(points(kind,-.01,false)).toHaveLength(0);
    expect(points(kind,.18,true).length).toBeGreaterThan(points(kind,.18,false).length);
    for(let i=0;i<75;i++){
      const frame=points(kind,i/60,true);
      expect(frame).toEqual(points(kind,i/60,true));
      expect(frame.every(p=>p[1]>=.3&&p.every(Number.isFinite))).toBe(true);
      expect(frame.length).toBeLessThan(80);
    }
    expect(points(kind,1.25,true)).toHaveLength(0);
  }
});
