// Local, isolated scene with real poses. Run from the repository root with
// CHROMIUM_PATH and optional CAPTURE_DIR. Software rendering validates the
// scene on both backends. Its wall time is not a hardware FPS benchmark.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {join} from 'node:path';

const server=await createServer({
  configFile:false,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
  cacheDir:'node_modules/.vite-prometheus-105',
  optimizeDeps:{include:['pixi.js','@pixi/3d','@pixi/3d/extras']}
});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:[
    '--use-angle=swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan,UseSkiaRenderer,WebGPU',
    '--disable-vulkan-surface','--enable-unsafe-webgpu','--enable-unsafe-swiftshader','--disable-gpu-watchdog'
  ]});
  const page=await browser.newPage({viewport:{width:1500,height:1100}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('[BindGroup]'))errors.push(m.text().slice(0,200));});
  await page.goto(server.resolvedUrls.local[0]+'tests/fixtures/combat-art-viewer-desktop.html');
  for(const backend of ['webgpu','webgl']){
    const result=await page.evaluate(async backend=>{
      const {createScene}=await import('/features/map/prometheus/pixi-scene.js');
      const {secondCamera}=await import('/features/map/prometheus/second-camera.js');
      const {poses}=await import('/dev-tests/prometheus-89/trial.js');
      const [,b,,,a]=poses(720).map(p=>({...p,shown:true}));
      Object.assign(a,{x:0,y:0});Object.assign(b,{x:48,y:0});
      const c={...b,id:'rear',x:20,y:-70,angle:.5,target:false};
      const d={...b,id:'far',x:-39,y:-159,angle:-.11,target:false};
      const e={...a,id:'e',model:'fire',x:20,y:33,marker:{fire:{x:.08,y:1,z:.18,time:3,strength:1}}};
      const items=[a,b,c,d,e],room={lamps:[{x:55,y:-40,h:1,color:0xffbb78,power:.45,range:140,motion:.15,period:120}]};
      const root=document.createElement('div');
      root.innerHTML='<section id="combatArtViewer" data-battle-id="test" data-view="camera"><div class="combat-camera-feed" style="width:360px;height:270px"></div><div class="combat-camera-label"></div></section>';
      document.body.replaceChildren(root);
      const s={root,actors:items,fight:{id:'test',active_actor_id:a.id},focus:b.id,cameraTheme:'village',
        cameraVisible:()=>true,visibleFire:()=>true};
      let bad,scene,ready=0,clock=0,theme;
      const progress=[];
      const camera=secondCamera(async options=>{
        try{
          const profile={...options.profile,limit:384};
          scene=await createScene({...options,backend,profile,lost:()=>{bad='Device lost';}});
          // Exercise the hardware-quality path even on SwiftShader.
          const draw=scene.draw;
          return {...scene,software:false,draw(items,rect){
            try{
              const output=draw(items,rect);
              if(output?.length){
                ready=output.length;
                progress.push(ready);
                theme=rect.backdrop.theme;
              }
              return output;
            }catch(error){bad=error.message;throw error;}
          }};
        }catch(error){bad=error.message;throw error;}
      });
      const until=performance.now()+240000;
      while(ready<4||!scene?.canDraw()){
        if(bad||performance.now()>until)throw Error(bad||'Incomplete camera scene');
        if(!scene||scene.canDraw())camera.update(s,items,null,clock+=16.6667,false,true,room);
        await new Promise(resolve=>setTimeout(resolve,80));
      }
      window.cleanupProbe=()=>{
        s.cameraVisible=p=>p!==c;
        camera.recheck(s,items,room);
        if(scene.canvas.isConnected)throw Error('Stale camera frame');
        camera.stop();
        if(bad)throw Error(bad);
      };
      return {backend:scene.name,progress,theme};
    },backend);
    console.log(result);
    assert.equal(result.theme,'village');
    assert.equal(result.progress[0],2);
    assert.equal(result.progress.at(-1),4);
    if(process.env.CAPTURE_DIR)await page.locator('.combat-camera-feed canvas').screenshot({
      path:join(process.env.CAPTURE_DIR,'camera-105-'+backend+'.png'),timeout:90000
    });
    await page.evaluate(()=>window.cleanupProbe());
  }
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  await server.close();
}
