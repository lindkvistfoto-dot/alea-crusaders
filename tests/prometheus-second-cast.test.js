import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {Container,Texture} from 'pixi.js';
import {sceneModels} from '../features/map/prometheus/pixi-scene.js';
import {film,stageEffects} from '../features/map/prometheus/pixi-effects.js';
import {framing} from '../features/map/prometheus/pixi-camera.js';
import {secondLens} from '../features/map/prometheus/second-lens.js';
import {secondCast} from '../features/map/prometheus/second-cast.js';
import {presets} from '../features/map/prometheus/quality.js';
import {poses} from '../dev-tests/prometheus-89/trial.js';

const profile={...presets.real3d.pixi,camera2:true,limit:768};
const state={cameraVisible:p=>p.id!=='secret',visibleFire:id=>id!=='hidden-fire'};
const view={clientWidth:320,clientHeight:240,viewBox:{baseVal:{x:0,y:0,width:320,height:240}}};
const hero={model:'astrid',id:'a',x:0,y:0,r:20,angle:0,shown:true};
const guard={...hero,id:'b',model:'guard',x:34};
const rear={...guard,id:'extra',y:-45,angle:1.9,dy:3};
const far={...rear,id:'far',y:-154};
const fire={...hero,id:'flame',model:'fire',x:20,y:33,marker:{fire:{x:.08,y:1,z:.18,time:3,strength:1}}};
function frame(extra=[],options={},principals=[hero,guard]){
  const actors=principals.map(p=>({...p}));
  const [a,b]=actors;
  const rect=framing(view,actors,profile,b?'duel':'portrait',a.id,b?.id);
  secondLens().frame(rect,actors,null,100,options.inspect,false);
  const ids=secondCast(rect,[...principals,...extra],state,actors,options);
  return {rect,actors,ids};
}
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

it('selects authorised poses behind the duel only, leaves focus and board data untouched',()=>{
  const {actors,rect,ids}=frame([
    {...rear,id:'hidden',shown:false},{...rear,id:'secret'},far,{...rear,id:'nearer-lens',y:35},
    {...rear,id:'outside',x:240},{...rear,id:'beyond',y:-300},{...rear,id:'high',lift:10},rear
  ]);
  expect(ids).toEqual(['extra','far']);
  expect(rect.principals).toBe(2);
  expect(actors[2]).not.toBe(rear);
  expect(actors[2]).toMatchObject({...rear,distant:false});
  expect(actors[3].distant).toBe(true);
  expect(rear.background).toBeUndefined();
  expect(rect.cam).toEqual(frame().rect.cam);
});

it('limits the number of supporting rigs and keeps solo portraits and inspections clean',()=>{
  const extras=[rear,{...rear,id:'second',y:-64},far];
  expect(frame(extras).actors).toHaveLength(4);
  expect(frame(extras,{constrained:true}).ids).toEqual(['extra']);
  expect(frame([far],{constrained:true}).ids).toEqual([]);
  expect(frame(extras,{inspect:true},[hero]).ids).toEqual([]);
  expect(frame(extras,{},[hero]).ids).toEqual([]);
  const moving={...hero,moving:true};
  expect(frame([{...rear,x:-25}],{},[moving]).ids).toEqual(['extra']);
});

it('uses only permitted light sources, retires their slots and keeps the foreground sharp',()=>{
  const root=new Container3D(),scene={root};
  const paint=film(scene,profile);
  const hidden=[{...fire,id:'hidden-fire'},{...fire,id:'secret'},{...fire,id:'off',shown:false}];
  const lamp={x:.4,y:1.4,z:1.5,range:4,color:0xffe6a1,power:2.4};
  const {actors,rect,ids}=frame([...hidden,fire,rear],{theme:'chapel',lights:[lamp]});
  expect(ids).toEqual(['extra','flame']);
  expect(rect.emitters).toEqual([fire]);
  paint(0,actors,rect);
  const [sun,,,,,,spill,fixture]=root.children;
  const indoor=sun.intensity;
  expect(spill.visible).toBe(true);
  expect(spill.position.z).toBeCloseTo((fire.y-rect.cy)/rect.r+.18);
  expect(fixture.position.y).toBeCloseTo(lamp.y);
  expect(fixture.intensity).toBeCloseTo(lamp.power);
  const dof=scene.passes[1];
  expect(dof.enabled).toBe(true);
  expect(dof.focusDistance).toBeCloseTo(rect.cam.D);
  expect(dof.focusRange).toBeGreaterThanOrEqual(1);
  const empty=frame(hidden,{theme:'field',constrained:true});
  expect(empty.ids).toEqual([]);
  paint(16,empty.actors,empty.rect);
  expect(spill.visible||fixture.visible||dof.enabled).toBe(false);
  expect(sun.intensity).toBeGreaterThan(indoor);
  root.destroy({children:true,geometry:true,material:true});
});

it('casts two contact lobes per grounded subject and none during flight',()=>{
  vi.spyOn(Texture,'from').mockReturnValue(Texture.WHITE);
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>({
    createRadialGradient:()=>({addColorStop(){}}),fillRect(){}
  })})});
  const stage=new Container(),draw=stageEffects(stage,new Container(),profile);
  const {actors,rect}=frame();
  const floor=stage.children[0];
  draw(actors,rect);
  expect(floor.children.filter(p=>p.visible)).toHaveLength(4);
  draw(actors.map(p=>({...p,lift:1})),rect);
  expect(floor.children.every(p=>!p.visible)).toBe(true);
  stage.destroy({children:true});
});

it('keeps the principals during a cold load, restores far mesh shadow flags and tolerates a failed optional rig',async()=>{
  const root=new Container3D(),control=new AbortController();
  const cast=sceneModels({root},control.signal,profile);
  const [a,b]=poses(400);
  const extra={...b,id:'background',background:true,distant:true};
  const pending=Promise.withResolvers();
  vi.stubGlobal('fetch',vi.fn(async url=>String(url).includes('guard-04.bin')?
    pending.promise:new Response(readFileSync(url))));
  const rect={...frame().rect,principals:1};
  const draw=items=>cast.update(items,rect);
  try{
    await vi.waitFor(()=>expect(draw([a,extra])).toEqual([a]),{timeout:10000});
    pending.resolve(new Response(readFileSync(new URL('../features/map/prometheus/guard-04.bin',import.meta.url))));
    await vi.waitFor(()=>expect(draw([a,extra])).toHaveLength(2),{timeout:10000});
    const mesh=root.children[1].children.find(node=>node.label==='body');
    expect(mesh.castShadow).toBe(false);
    expect(draw([b])).toHaveLength(1);
    expect(mesh.castShadow).toBe(true);
    fetch.mockRejectedValue(new Error('blocked'));
    const other={...poses(400)[4],background:true};
    draw([b,other]);
    await new Promise(resolve=>setImmediate(resolve));
    expect(draw([b,other])).toEqual([b]);
  }finally{control.abort();cast.destroy();}
},15000);

it('holds the detail tier through small oscillations at the three-hex boundary',()=>{
  const levels=new Map();
  function range(hexes){
    const p={...rear,x:guard.x,y:-hexes*20*Math.sqrt(3)};
    return frame([p],{levels}).actors[2].distant;
  }
  expect([2.9,3.05,3.28,2.95,2.72].map(range)).toEqual([false,false,true,true,false]);
  frame([],{levels});
  expect(levels.size).toBe(0);
});
