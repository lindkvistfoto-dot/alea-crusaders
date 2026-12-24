// From the project root, with Playwright and a WebGPU Chromium executable.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';

const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
  optimizeDeps:{noDiscovery:true}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--use-angle=swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan,UseSkiaRenderer,WebGPU',
      '--disable-vulkan-surface','--enable-unsafe-webgpu','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({hasTouch:true});
  await page.route('**/probe',route=>route.fulfill({contentType:'text/html',body:'<canvas width="96" height="96"></canvas>'}));
  await page.goto(server.resolvedUrls.local[0]+'probe');
  const results=await page.evaluate(async()=>{
    const {mobileFrame}=await import('/features/map/prometheus/mobile-frame.js');
    const device=await (await navigator.gpu.requestAdapter()).requestDevice();
    const context=document.querySelector('canvas').getContext('webgpu');
    context.configure({device,format:'rgba8unorm',alphaMode:'premultiplied',
      usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
    device.pushErrorScope('validation');
    const guard=mobileFrame(device,context.canvas),counts=[];
    const rect={w:96,h:96,cx:0,cy:0,r:1,cam:{ortho:true,mode:'map',k:18,cw:96,ch:96,s:1,c:0,tx:0,tz:1}};
    const items=[-1,1].map((x,i)=>({x,y:0,id:String(i),model:'guard',shown:true}));
    async function frame(right,roster=items){
      const texture=context.getCurrentTexture();
      const data=new Uint8Array(96*96*4);
      for(let y=0;y<96;y++)for(let x=0;x<96;x++){
        if(x<48||right)data.set([x,32,12,255],4*(y*96+x));
      }
      device.queue.writeTexture({texture},data,{bytesPerRow:384},[96,96]);
      guard.inspect(roster,rect,{coverage:(_,seen,lost,held)=>counts.push([seen,lost,held])});
      const b=device.createBuffer({size:4,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
      const cmd=device.createCommandEncoder();
      cmd.copyTextureToBuffer({texture,origin:[66,48]},{buffer:b},[1,1]);
      device.queue.submit([cmd.finish()]);
      await b.mapAsync(GPUMapMode.READ);
      const pixel=[...new Uint8Array(b.getMappedRange())];
      b.unmap();b.destroy();return pixel;
    }
    const pixels=[];
    for(const on of [true,false,false,false,true])pixels.push(await frame(on));
    pixels.push(await frame(false,items.slice(0,1)));
    await frame(true);
    guard.reset();
    pixels.push(await frame(false));
    await frame(true);
    rect.cam.k++;
    pixels.push(await frame(false));
    const error=await device.popErrorScope();
    guard.destroy();device.destroy();
    return {pixels,counts,error:error?.message};
  });
  assert.equal(results.error,undefined);
  const solid=[66,32,12,255],empty=[0,0,0,0];
  assert.deepEqual(results.pixels,[solid,solid,solid,empty,solid,empty,empty,empty]);
  assert.deepEqual(results.counts.slice(0,4),[[3,0,0],[1,2,1],[1,2,2],[1,2,0]]);
  console.log(JSON.stringify(results));
}finally{await browser?.close();await server.close();}
