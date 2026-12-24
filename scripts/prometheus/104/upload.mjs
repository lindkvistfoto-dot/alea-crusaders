// Run from the repository root with Playwright and optional CHROMIUM_PATH.
// SwiftShader verifies WebGPU resource creation and reuse. This does not
// render a scene, measure FPS or establish a hardware performance target.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';

const server=await createServer({
  configFile:false,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
  cacheDir:'node_modules/.vite-prometheus-upload',
  optimizeDeps:{include:['pixi.js','@pixi/3d']},
  plugins:[{
    name:'upload-probe',
    resolveId(id){if(id==='/upload-probe.js')return process.cwd()+id;},
    load(id){if(id.endsWith('/upload-probe.js'))return 'export {Application} from "pixi.js";';}
  }]
});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:[
    '--use-angle=swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan,UseSkiaRenderer,WebGPU',
    '--disable-vulkan-surface','--enable-unsafe-webgpu','--enable-unsafe-swiftshader'
  ]});
  const page=await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]+'tests/fixtures/combat-art-viewer-desktop.html');
  const result=await page.evaluate(async()=>{
    const {Application}=await import('/upload-probe.js');
    const {createMax,maxAssets}=await import('/features/map/prometheus/astrid-max.js');
    const {presets}=await import('/features/map/prometheus/quality.js');
    const {maxUpload}=await import('/features/map/prometheus/pixi-timing.js');
    const app=new Application();
    await app.init({preference:['webgpu'],width:16,height:16,autoStart:false});
    const {renderer}=app,controller=new AbortController(),preloaded=new Map();
    let actor,bytes=0,largest=0,triangles=0,reused=0;
    try{
      const warm=maxUpload({gpu:renderer.gpu,buffer:{getGPUBuffer(buffer){
        const original=renderer.buffer.getGPUBuffer(buffer);
        if(preloaded.has(buffer))throw Error('Repeated warm-up');
        bytes+=buffer.data.byteLength;
        largest=Math.max(largest,buffer.data.byteLength);
        preloaded.set(buffer,original);
        return original;
      }}},controller.signal,()=>true);
      if(!warm)throw Error('Missing desktop WebGPU support');
      actor=await createMax(presets.max3d.pixi,controller.signal,undefined,warm);
      const nodes=[actor.node],seen=new Set();
      while(nodes.length){
        const node=nodes.pop();
        if(node.children?.length)nodes.push(...node.children);
        if(!node.geometry)continue;
        triangles+=node.geometry.indices.length/3;
        if(!node.geometry.dynamic)continue;
        for(const buffer of node.geometry.buffers){
          if(seen.has(buffer))continue;
          seen.add(buffer);
          const current=renderer.buffer.getGPUBuffer(buffer);
          if(current&&preloaded.get(buffer)===current)reused++;
        }
      }
      await renderer.gpu.device.queue.onSubmittedWorkDone();
      return {dynamic:seen.size,preloaded:preloaded.size,reused,bytes,largest,triangles,expected:maxAssets.total};
    }finally{
      controller.abort();
      actor?.destroy();
      app.destroy({removeView:true,releaseGlobalResources:false},{children:true});
    }
  });
  console.log('SwiftShader, geometry buffers only',result);
  assert.ok(result.dynamic>0&&result.bytes>0);
  assert.equal(result.dynamic,result.preloaded);
  assert.equal(result.dynamic,result.reused);
  assert.equal(result.triangles,result.expected);
}finally{
  await browser?.close();
  await server.close();
}
