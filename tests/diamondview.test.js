import {describe, it, expect} from 'vitest';
import {Container3D, Vector3, View3D} from '@pixi/3d';
import {frameReport, meter} from '../apps/diamondview/performance.js';
import {fieldBit} from '../apps/diamondview/field-shader.js';
import {createPlay, clock, situation, events} from '../apps/diamondview/game.js';
import {caption} from '../apps/diamondview/echo.js';
import {BASE, SIDE, RUBBER, exitWear} from '../apps/diamondview/field.js';
import {cameraRig, cut, cameras} from '../apps/diamondview/camera.js';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';

describe('DiamondView · isolated broadcast', () => {
  it('uses the 90 foot diamond and 60 ft 6 in pitching distance', () => {
    expect(Math.hypot(SIDE,SIDE)).toBeCloseTo(BASE,6);
    expect(BASE).toBeCloseTo(27.432,6);
    expect(RUBBER).toBeCloseTo(18.4404,6);
  });
  it('ties the scoreboard and ECHO to the displayed events', () => {
    expect(situation(0)).toEqual({count:'1–1',outs:0,occupied:true});
    expect(situation(clock.second-.001).outs).toBe(0);
    expect(situation(clock.second)).toMatchObject({outs:1,occupied:false});
    expect(situation(clock.first-.001).outs).toBe(1);
    expect(caption(clock.first-.001)).toBeNull();
    expect(situation(clock.first)).toMatchObject({outs:2,occupied:false});
    expect(caption(clock.first).text).toBe('Dubbelspel!');
    expect(caption(12).role).toBe('Expert');
    expect(events.map(e=>e[0])).toEqual([0,4.7,5.2,6.72,7.99,9.4]);
  });
  it('replays deterministically from the glove, hand and bat at each contact', () => {
    const world=new Container3D();
    const {update,ball,contacts}=createPlay(world);
    const marks={pitch:'release',hit:'contact',field:'pickup',throw:'feed',second:'out2',pivot:'across',first:'out1'};
    for (const [event,point] of Object.entries(marks).reverse()) {
      update(clock[event]);
      expect(ball.position.distanceTo(contacts[point])).toBeLessThan(.0001);
      const here=ball.position.clone();
      update(clock[event]-.0001);
      expect(here.distanceTo(ball.position)).toBeLessThan(.04);
    }
    const last=new Vector3();
    for(let i=0;i<=150;i++){
      update(i/10);
      expect(ball.position.y).toBeGreaterThan(0);
      if(i) expect(last.distanceTo(ball.position)).toBeLessThan(4.5);
      last.copyFrom(ball.position);
    }
    expect(contacts.contact.x).toBeCloseTo(0,4);
  });
  it('matches the seven original world-space handoffs within 0.1 mm',()=>{
    // Reference coordinates from the 01 branch at 7d6ac9a, in metres.
    const expected={
      release:[-.337,2.10073,-17.54611],contact:[0,1,-.48],
      pickup:[-9.95748,.18003,-32.78312],feed:[-9.30267,1.84673,-33.56635],
      out2:[-.67575,1.30851,-38.05555],across:[.30508,1.84673,-37.67373],
      out1:[18.1811,1.30851,-19.81966],
    };
    const {contacts}=createPlay(new Container3D());
    for(const [key,xyz] of Object.entries(expected)){
      expect(contacts[key].distanceTo(new Vector3(...xyz))).toBeLessThan(.0001);
    }
  });
  it('keeps the feet and head of the pitcher and batter in the centre-field shot', () => {
    const view=new View3D();
    const aim=cameraRig(view,()=>{});
    for(const aspect of [320/480,393/660,16/9,2.4,2.9]){
      view.setSize(1000*aspect,1000);
      expect(aim('auto',4.2)).toBe('center');
      for(const [x,y,z] of [[0,.254,-RUBBER],[0,2.35,-RUBBER],[-.86,0,0],[-.86,2.3,0]]){
        const p=view.worldToScreen(new Vector3(x,y,z));
        expect(Math.max(Math.abs(2*p.x/view.width-1),Math.abs(2*p.y/view.height-1))).toBeLessThan(1);
      }
    }
  });
  it('cuts at the original times and supports orbiting then returning to TV',()=>{
    const view=new View3D({width:1920,height:1080});
    const aim=cameraRig(view,()=>{});
    for(const [i,t] of [0,2.8,5.29,6.46,8.63,11.15].entries()){
      expect(cut(t)).toBe(['home','center','home','second','first','home'][i]);
      aim('auto',t);
      const before=view.camera.position.clone();
      expect(aim('free',t)).toBe('free');
      expect(aim('auto',t)).toBe(cut(t));
      expect(before.distanceTo(view.camera.position)).toBeLessThan(1e-6);
    }
  });
  it('keeps the worn stripe and plate visible on mobile and desktop',()=>{
    const view=new View3D();
    const aim=cameraRig(view,()=>{});
    for(const aspect of [390/660,16/9,2.65]){
      view.setSize(1000*aspect,1000);
      aim('plate',6);
      for(const [x,z] of [[-.368,-.64],[0,0],[-1.59,-1.13],[1.59,.70]]){
        const p=view.worldToScreen(new Vector3(x,0,z));
        expect(Math.max(Math.abs(2*p.x/view.width-1),Math.abs(2*p.y/view.height-1))).toBeLessThan(1);
      }
    }
  });
  it('rewinds the same scuff on both field shaders',()=>{
    const hit=clock.hit;
    expect(exitWear(hit+.90,hit)).toBe(1);
    expect(exitWear(hit+.745,hit)).toBeCloseTo(.5);
    expect(exitWear(hit,hit)).toBe(0);
    expect(exitWear(hit+.745,hit)).toBeCloseTo(.5);
    for(const target of ['gpu','gl']){
      expect(fieldBit[target].fragment.material).toContain('material.exitWear');
    }
  });
  it('measures wall clock intervals including slow frames, without a 60 Hz clamp',()=>{
    expect(frameReport([])).toBeNull();
    expect(frameReport([8,8,8]).fps).toBe(125);
    expect(frameReport([...Array(19).fill(16),96])).toEqual({frames:20,fps:50,p95:16,worst:96,long:1});
  });
  it('breaks down timings by the last drawn lens and resets on replay',()=>{
    const button={setAttribute(){}}, output={hidden:true};
    const result=meter({width:1920,height:1080},button,output,'WebGPU',new Map(cameras));
    button.onclick();
    result.sample(10,100,false,'center');
    result.sample(30,130,true,'first');
    expect(output.textContent).toContain('Centerfield   100.0 fps');
    expect(output.textContent).toContain('Första bas   33.3 fps');
    expect(output.textContent).toContain('Över 25 ms  1 / 2');
    result.reset();
    expect(output.textContent).not.toContain('Centerfield');
  });
  it('builds both renderer paths without another engine or session code',async()=>{
    const {build}=await import('vite');
    const result=await build({configFile:false,root:'apps/diamondview',publicDir:false,
      logLevel:'silent',build:{write:false,minify:false}});
    const modules=result.output.filter(a=>a.type==='chunk')
      .flatMap(a=>Object.keys(a.modules)).join('\n').replaceAll('\\','/');
    expect(modules).toContain('/@pixi/3d/dist/core/gpu/');
    expect(modules).toContain('/@pixi/3d/dist/core/gl/');
    expect(modules).not.toMatch(/node_modules\/(three|@3d-dice|@supabase)\//);
  },20000);
  it('never imports the ALEA runtime or reads the game session', () => {
    const dir=join(process.cwd(),'apps','diamondview');
    for(const file of readdirSync(dir).filter(p=>p.endsWith('.js')||p==='index.html')){
      const content=readFileSync(join(dir,file),'utf8');
      expect(content).not.toMatch(/supabase|localStorage|sessionStorage|document\.cookie|import\s*\(/i);
      for(const [,path] of content.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)){
        expect(path).toMatch(/^(?:\.\/[\w.-]+\.js|pixi\.js|@pixi\/3d(?:\/extras)?)$/);
      }
    }
  });
  it('selects only DEV and the dedicated review branch for deployment', () => {
    const script=`
      const config=(await import('./vite.config.js')).default;
      console.log(config.plugins.some(p=>p.name==='alea-build-diamondview'));
    `;
    for(const [cf,branch,build,expected] of [
      ['1','development','',true],['1','feat/diamondview-pixi','',true],
      ['1','main','development',false],['1','candidate-123','',false],
      ['','','development',true],['','','live',false],['','','',false],
    ]){
      const env={...process.env, CF_PAGES:cf, CF_PAGES_BRANCH:branch, ALEA_BUILD_ENV:build};
      const value=execFileSync(process.execPath,['--input-type=module','-e',script],{env,encoding:'utf8'});
      expect(value.trim()).toBe(String(expected));
    }
  },20000);
});
