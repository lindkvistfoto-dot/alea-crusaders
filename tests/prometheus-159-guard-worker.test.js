import {readFileSync} from 'node:fs';
import {Worker as Thread} from 'node:worker_threads';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {presets} from '../features/map/prometheus/quality.js';

const profile=presets.film3d.pixi;
const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
beforeEach(()=>vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url)))));
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

// Run the actual module in a second thread. Only the transport between
// browser Worker and node:worker_threads differs.
const bridge=new URL('data:text/javascript,'+encodeURIComponent(`
  import {parentPort,workerData} from 'node:worker_threads';
  globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage({data,count:transfer?.length},transfer)};
  await import(workerData);
  parentPort.on('message',data=>self.onmessage({data}));
`));

it('decodes each cold packet once across concurrent requests and reproduces all live arrays and poses',async()=>{
  let posts=0,stops=0;
  const replies=[];
  vi.stubGlobal('Worker',class{
    constructor(url,{type}){
      this.thread=new Thread(bridge,{workerData:url.href});
      this.thread.on('error',error=>this.onerror?.(error));
      this.thread.on('message',({data,count})=>{
        replies.push([type,count]);
        this.onmessage?.({data});
      });
    }
    postMessage(data,transfer){
      posts++;
      this.thread.postMessage(data,transfer);
      expect(data.bytes.byteLength).toBeGreaterThan(0);
    }
    terminate(){stops++;this.thread.terminate();}
  });
  const scene=new AbortController(),signal=new AbortController().signal;
  const [a,b]=await Promise.all([profile,presets.real3d.pixi].map(p=>guardFactory(signal,p,scene.signal)));
  const base=await guardFactory(signal,presets.base3d.pixi,scene.signal);
  const local=await guardFactory(signal,{...profile,reference159:true},scene.signal);
  try{
    expect(posts).toBe(2);
    expect(stops).toBe(2);
    expect(replies).toEqual([['module',19],['module',19]]);
    expect(fetch).toHaveBeenCalledTimes(5);
    const actor=a.create(),extra=b.create(),full=local.create(),plain=base.create();
    for(const [i,mesh] of actor.node.children.entries()){
      const g=mesh.geometry,f=full.node.children[i].geometry,e=extra.node.children[i].geometry;
      expect(g===e).toBe(false);
      expect(g.positions.buffer===e.positions.buffer).toBe(true);
      expect(bytes(g.indices).equals(bytes(f.indices))).toBe(true);
      for(const [key,attribute] of Object.entries(g.attributes)){
        expect(bytes(attribute.buffer.data).equals(bytes(f.attributes[key].buffer.data))).toBe(true);
      }
    }
    const colors=a=>bytes(a.node.children[0].geometry.attributes.aColor.buffer.data);
    expect(colors(actor).equals(colors(plain))).toBe(false);
    for(const pose of [{life:{time:2}},{incoming:true,t:1.26},{kind:'down',t:3}]){
      actor.pose(pose);full.pose(pose);
      expect(actor.skeleton.inverseBindMatrices).toEqual(full.skeleton.inverseBindMatrices);
    }
    a.destroy();
    expect(extra.visibleTriangles).toBe(172020);
  }finally{scene.abort();a.destroy();b.destroy();local.destroy();base.destroy();}
});

it.each(['unavailable','error','timeout'])('uses the original local bytes without a second fetch after %s',async mode=>{
  const ready=Promise.withResolvers(),stop=vi.fn();
  let stale;
  if(mode==='timeout')vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  vi.stubGlobal('Worker',mode==='unavailable'?undefined:class{
    postMessage(){
      stale=this.onmessage;
      ready.resolve();
      if(mode==='error')this.onerror();
    }
    terminate(){stop();}
  });
  const pending=guardFactory(undefined,profile,new AbortController().signal);
  if(mode==='timeout'){
    await ready.promise;
    vi.advanceTimersByTime(2000);
  }
  const factory=await pending;
  try{
    stale?.({data:null});
    expect(stop).toHaveBeenCalledTimes(mode==='unavailable'?0:1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(factory.create().visibleTriangles).toBe(172020);
  }finally{factory.destroy();}
});

it.each(['camera','board'])('terminates on %s teardown and ignores a late worker reply',async source=>{
  const ready=Promise.withResolvers(),stop=vi.fn();
  vi.stubGlobal('Worker',class{
    postMessage(){ready.resolve(this.onmessage);}
    terminate(){stop();}
  });
  const camera=new AbortController(),board=new AbortController();
  const pending=guardFactory(board.signal,profile,camera.signal);
  const stale=await ready.promise;
  (source==='camera'?camera:board).abort();
  await expect(pending).rejects.toMatchObject({name:'AbortError'});
  stale({data:null});
  expect(stop).toHaveBeenCalledOnce();
});
