// Local, isolated scene with real poses. Run from the repository root with
// CHROMIUM_PATH and optional CAPTURE_DIR. Software rendering validates the
// scene on both backends. Its wall time is not a hardware FPS benchmark.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {join} from 'node:path';

// Pass the verified ARCANE original as the first argument. It stays outside
// the repository. No HERMES credentials, network or campaign are needed.
assert.ok(process.argv[2],'Supply the path to the ARCANE defeated coin WebP');

const server=await createServer({
  configFile:false,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
  cacheDir:'node_modules/.vite-prometheus-106',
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
  await page.route('**/coin.webp',route=>route.fulfill({path:process.argv[2],contentType:'image/webp'}));
  for(const backend of ['webgpu','webgl']){
    await page.evaluate(async backend=>{
      const {createScene}=await import('/features/map/prometheus/pixi-scene.js');
      const {secondCamera}=await import('/features/map/prometheus/second-camera.js');
      const {IMPACT}=await import('/features/map/prometheus/coin.js');
      const {warmBronze,bronzeImpact}=await import('/features/map/prometheus/bronze-sound.js');
      const {poses}=await import('/dev-tests/prometheus-89/trial.js');
      const image=new Image();
      image.crossOrigin='anonymous';image.src='/coin.webp';
      await Promise.all([image.decode(),warmBronze()]);
      if(!bronzeImpact()?.length)throw Error('Missing local audio sample');
      const [,b,,,a]=poses(720).map(p=>({...p,shown:true}));
      Object.assign(a,{x:0,y:0});
      Object.assign(b,{x:48,y:0,dx:0,kind:'down',beat:1.3,target:true});
      const items=[a,b];
      const root=document.createElement('div');
      root.innerHTML='<section id="combatArtViewer" data-battle-id="test" data-view="camera"><div class="combat-camera-feed" style="width:360px;height:270px"></div><div class="combat-camera-label"></div></section>';
      document.body.replaceChildren(root);
      const s={root,actors:items,fight:{id:'test',active_actor_id:a.id},defeatedImage:image,
        cameraTheme:'village',cameraVisible:()=>true};
      let bad,scene,ready,clock=0,stamp;
      const camera=secondCamera(async options=>{
        try{
          const profile={...options.profile,limit:512};
          scene=await createScene({...options,backend,profile,lost:()=>{bad='Device lost';}});
          return {...scene,draw(items,rect){
            try{
              const output=scene.draw(items,rect);
              if(output?.length===2){ready=rect.coin;stamp=clock;}
              return output;
            }catch(error){bad=error.message;throw error;}
          }};
        }catch(error){bad=error.message;throw error;}
      });
      window.pose106=async t=>{
        const until=performance.now()+120000;
        b.t=t;b.shown=t<IMPACT;
        const cue={id:'drop',kind:'down',solo:true,victim:b.id,source:a.id,t};
        const before=stamp;
        do{
          if(bad||performance.now()>until)throw Error(bad||'Missing coin frame at '+t);
          if(!scene||scene.canDraw())camera.update(s,items,cue,clock+=40);
          await new Promise(resolve=>setTimeout(resolve,50));
        }while(stamp===before||!scene.canDraw());
        if(ready?.t!==t||!scene.canvas.isConnected)throw Error('Lost victim at '+t);
        return [scene.name,t,ready.pose?.height];
      };
      window.cleanupProbe=()=>{
        s.cameraVisible=p=>p!==b;
        camera.recheck(s,items);
        if(scene.canvas.isConnected)throw Error('Stale camera frame');
        camera.stop();
        if(bad)throw Error(bad);
      };
    },backend);
    for(const t of [1.32,2.7,3.28,3.6,3.96,4.1,4.9]){
      const result=await page.evaluate(time=>window.pose106(time),t);
      console.log(result);
      if(t>=3.96)assert.equal(result[2],0);
      if(process.env.CAPTURE_DIR)await page.locator('.combat-camera-feed canvas').screenshot({
        path:join(process.env.CAPTURE_DIR,'coin-106-'+backend+'-'+t+'.png'),timeout:90000
      });
    }
    await page.evaluate(()=>window.cleanupProbe());
  }
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  await server.close();
}
