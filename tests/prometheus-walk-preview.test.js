import {afterEach,expect,it,vi} from 'vitest';
import {project,groundMatrix} from '../features/map/prometheus/pixi-camera.js';
import {advance,framing,walker} from '../dev-tests/prometheus-109/walk.js';

afterEach(()=>vi.unstubAllEnvs());

it('keeps phase continuous through changes in pace and quarter-speed playback',()=>{
  let phase=advance(.8,500,120,false);
  expect(phase).toBeCloseTo(1.3);
  phase=advance(phase,1000,96,true);
  expect(phase).toBeCloseTo(1.5);
  for(const [model,stride] of Object.entries({astrid:.6,guard:.57,lyra:.46,evalin:.32}))for(const hand of ['right','left']){
    const pose=walker(model,hand,phase);
    expect(pose.kit).toBe(hand+'-same-dual');
    expect(pose.gait).toMatchObject({phase,weight:1,stride});
    if(model==='lyra'||model==='evalin')expect(pose.data.gait).toBe(pose.gait);
    if(model==='evalin')expect(pose.data).toMatchObject({armed:true,mirror:hand==='left'});
    expect(Math.abs(pose.gait.look)).toBeLessThanOrEqual(.12);
    expect(pose.t).toBe(0);
  }
});

it('aligns the moving ground with the rig in profile and at the map angle',()=>{
  for(const [w,h,yaw,tilt] of [[810,462,-90,10],[370,412,45,80],[1920,970,180,0]]){
    const rect=framing(w,h,yaw,tilt,2),cam=rect.cam;
    expect(Math.max(rect.w,rect.h)).toBeLessThanOrEqual(1440);
    const m=groundMatrix(cam);
    for(const z of [-.3,.3]){
      const x=cam.px,y=cam.py+z*cam.k;
      const at=i=>m[i]*x+m[i+4]*y+m[i+12];
      const [u,v]=project(cam,0,0,z);
      expect(at(0)/at(3)).toBeCloseTo(u);
      expect(at(1)/at(3)).toBeCloseTo(v);
    }
  }
});

it('keeps the preview out of LIVE and rejects indirect imports of game startup',async()=>{
  vi.stubEnv('CF_PAGES','1');
  async function config(branch){
    vi.stubEnv('CF_PAGES_BRANCH',branch);
    vi.resetModules();
    return (await import('../vite.config.js')).default;
  }
  expect((await config('main')).build.rollupOptions?.input?.prometheus109).toBeUndefined();
  expect((await config('main')).build.rollupOptions?.input?.dice117).toBeUndefined();
  const dev=await config('development');
  expect(dev.build.rollupOptions.input.dice117).toMatch(/dev-tests[/\\]dice-117[/\\]index.html$/);
  expect(dev.build.rollupOptions.input.prometheus109).toMatch(/dev-tests[/\\]prometheus-109[/\\]index.html$/);
  const check=dev.plugins.find(p=>p.name==='alea-check-prometheus-trial');
  const chunks={};
  for(const name of ['index','prometheus89','prometheus109','dice117','shared']){
    chunks[name]={name,type:'chunk',fileName:name,isEntry:name!=='shared',imports:[],dynamicImports:[]};
  }
  chunks.prometheus109.imports.push('shared');
  const verify=()=>check.generateBundle.call({error:message=>{throw Error(message);}},null,chunks);
  expect(verify).not.toThrow();
  chunks.shared.dynamicImports.push('index');
  expect(verify).toThrow(/imports the main game/);
});
