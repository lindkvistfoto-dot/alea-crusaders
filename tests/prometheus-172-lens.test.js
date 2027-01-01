import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {expect,it} from 'vitest';
import {evalinModel} from '../features/map/prometheus/evalin-42.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';
import {secondCamera} from '../features/map/prometheus/second-camera.js';
import {secondLens} from '../features/map/prometheus/second-lens.js';
import {presets} from '../features/map/prometheus/quality.js';

const source=gunzipSync(readFileSync('features/map/prometheus/evalin-42.bin'));
const rig=evalinModel(Uint8Array.from(source).buffer);

it.each([false,true])('keeps the carried spear and wrist in a moving shot without changing scale (mirror %s)',mirror=>{
  const player={id:'a',model:'evalin',x:10,y:15,r:25,moving:true,data:{armed:true,mirror}};
  const viewport={clientWidth:353,clientHeight:264,viewBox:{baseVal:{x:0,y:0,width:353,height:264}}};
  const lens=secondLens(),control=secondLens();
  let border=Infinity,oldBorder=Infinity;
  for(let i=0;i<180;i++){
    const t=i/60,angle=2*Math.sin(t*2);
    const gait={phase:t*1.6,stride:Math.sqrt(3)/5,weight:1,carry:1};
    Object.assign(player,{angle,gait});
    rig.sample(0,t,{evalin134:true,evalin136:true,gait,armed:true,mirror});
    const shot=(camera,armed)=>{
      const actor={...player,data:{...player.data,armed}};
      const rect=framing(viewport,[actor],presets.real3d.pixi,'portrait','a');
      camera.frame(rect,[actor],null,t*1000,false,false);
      return rect.cam;
    };
    const cam=shot(lens,true),base=shot(control,false);
    expect(cam.F).toBe(base.F);
    function margin(c,[side,front,y]){
      const x=mirror?-side:side;
      const [u,v]=project(c,(player.x-c.cx)/player.r+Math.cos(angle)*x+Math.sin(angle)*front,
        y,(player.y-c.cy)/player.r+Math.cos(angle)*front-Math.sin(angle)*x);
      return Math.min(u,v,c.cw-u,c.ch-v);
    }
    border=Math.min(border,margin(cam,rig.trace.tip),margin(cam,rig.trace.wrist));
    oldBorder=Math.min(oldBorder,margin(base,rig.trace.tip));
  }
  expect(border).toBeGreaterThan(6);
  expect(border).toBeGreaterThan(oldBorder);
});

it.each([25,30])('recovers detail after unavailable slots despite late browser pulses at %i Hz',async hz=>{
  const hero={model:'evalin',id:'a',shown:true,moving:true,x:0,y:0,r:25,angle:0};
  const feed={clientWidth:353,clientHeight:264,append(el){el.parentNode=this;}};
  const section={dataset:{view:'camera',battleId:'f'},querySelector:k=>k==='.combat-camera-feed'?feed:{}};
  const state={actors:[hero],root:{querySelector:()=>section},camera2Mode:'real3d',cameraVisible:()=>true,
    fight:{id:'f',active_actor_id:'a',round_number:1},cameraTheme:'village'};
  const samples=[];
  const meter={secondSample:(now,motion,rate)=>({now,motion,rate}),secondFrame:s=>samples.push(s),stage(){}};
  let ready=true;
  const scene={name:'WebGPU',limit:8192,canvas:{setAttribute(){},remove(){}},canDraw:()=>ready,draw:items=>items};
  const camera=secondCamera(async()=>scene,meter);
  for(let i=0;i<=120;i++){
    ready=i<30||i>=33;
    camera.update(state,[hero],null,i*1000/hz,false,true);
    await Promise.resolve();
  }
  expect(samples.length).toBeGreaterThan(100);
  expect(samples.slice(0,27).every(s=>!s.constrained&&s.rate===60)).toBe(true);
  expect(samples.some(s=>s.constrained)).toBe(true);
  expect(samples.at(-1).constrained).toBe(false);
  camera.stop();
});
