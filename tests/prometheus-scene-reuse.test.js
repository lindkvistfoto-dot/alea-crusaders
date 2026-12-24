import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {sceneModels} from '../features/map/prometheus/pixi-scene.js';
import {presets} from '../features/map/prometheus/quality.js';
import {center,poses,radius} from '../dev-tests/prometheus-89/trial.js';

const rect={cx:center[0],cy:center[1],r:radius,cam:{mode:'duel'}};
function setup(){
  const root=new Container3D(),control=new AbortController();
  const cast=sceneModels({root},control.signal,presets.real3d.pixi);
  const draw=items=>cast.update(items,rect);
  const ready=items=>vi.waitFor(()=>expect(draw(items)).toHaveLength(items.length),{timeout:10000});
  vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url))));
  return {root,control,cast,draw,ready};
}
afterEach(()=>vi.unstubAllGlobals());

it('returns from a victim close-up to a complete duel on the very next draw',async()=>{
  const {root,cast,draw,ready}=setup();
  const [astrid,guard]=poses(400);
  try{
    await ready([{...astrid,kit:'left-dual'},{...guard,kit:'left-weapon',cameraZone:'chest',cameraGlow:.4}]);
    const enemy=root.children.find(node=>node.children.some(mesh=>mesh.label==='body'));
    const hero=root.children.find(node=>node!==enemy);
    const body=enemy.children.find(m=>m.label==='body');
    expect(body.material.data.pulse92).toBeCloseTo(.4);
    const hand=body.skeleton.inverseBindMatrices[25*16];
    expect(Math.abs(hand)).toBeGreaterThan(.1);
    expect(hero.scale.x).toBe(-1);
    draw([astrid]);
    expect(root.children).toHaveLength(1);
    expect(enemy.visible).toBe(false);
    expect(body.material.data.pulse92).toBe(0);
    const next={...guard,id:'other',kit:'right-shield',x:123};
    expect(draw([astrid,next])).toHaveLength(2);
    expect(root.children[1]).toBe(enemy);
    expect(body.skeleton.inverseBindMatrices[25*16]).toBeCloseTo(-hand);
    expect(enemy.position.x).toBeCloseTo((next.x+(next.dx||0)-rect.cx)/rect.r);
    for(const mesh of enemy.children)expect(mesh.visible).toBe(mesh.label!=='weapon');
    draw([next]);
    expect(hero.visible).toBe(false);
    expect(draw([next,{...astrid,id:'new'}])).toHaveLength(2);
    expect(root.children[1]).toBe(hero);
    expect(hero.scale.x).toBe(1);
  }finally{cast.destroy();}
  expect(root.children).toHaveLength(0);
},15000);

it('shares a pending load across turns and keeps duplicate allies independent with one spare',async()=>{
  const {root,cast,draw,ready}=setup();
  const actor=poses(600)[4],other={...actor,id:'other',data:{...actor.data,armed:false}};
  try{
    draw([actor]);draw([]);draw([other]);draw([]);
    await ready([actor]);
    expect(fetch).toHaveBeenCalledOnce();
    await ready([actor,other]);
    const [a,b]=root.children;
    const armed=node=>node.children.some(mesh=>mesh.label?.startsWith('spear/')&&mesh.visible);
    expect(armed(a)).toBe(true);
    expect(armed(b)).toBe(false);
    const keep=vi.spyOn(a,'destroy'),release=vi.spyOn(b,'destroy');
    draw([]);
    expect(root.children).toHaveLength(0);
    expect(keep).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledOnce();
    expect(draw([other])).toHaveLength(1);
    expect(root.children[0]).toBe(a);
    expect(armed(a)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
    draw([]);
    cast.destroy();
    expect(keep).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  }finally{cast.destroy();}
},15000);

it('prefers a ready rig when an older duplicate is still loading',async()=>{
  const {root,control,cast,draw}=setup();
  const request=Promise.withResolvers();
  fetch.mockReturnValueOnce(request.promise);
  const a=poses(600)[4],b={...a,id:'b'};
  try{
    await vi.waitFor(()=>expect(draw([a,b])).toHaveLength(1),{timeout:10000});
    const node=root.children[0];
    draw([]);
    expect(draw([{...a,id:'c'}])).toHaveLength(1);
    expect(root.children[0]).toBe(node);
    expect(fetch).toHaveBeenCalledTimes(2);
  }finally{
    control.abort();
    request.reject(control.signal.reason);
    cast.destroy();
  }
},15000);

it('does not reattach an abandoned load after the renderer is closed',async()=>{
  const {root,cast,control,draw}=setup();
  const request=Promise.withResolvers();
  fetch.mockReturnValueOnce(request.promise);
  const items=[poses(0)[2]];
  draw(items);
  draw([]);
  control.abort();
  cast.destroy();
  request.reject(control.signal.reason);
  await new Promise(resolve=>setImmediate(resolve));
  expect(draw(items)).toEqual([]);
  expect(fetch).toHaveBeenCalledOnce();
  expect(root.children).toHaveLength(0);
});
