import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {village} from '../features/map/prometheus/gaia-layout.js';
import {villageLoader} from '../features/map/prometheus/village-loader.js';
import {villagePacket} from '../features/map/prometheus/village-packet.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {presets} from '../features/map/prometheus/quality.js';

const room={village:{...village,floor:true}};
const profile={...presets.film3d.pixi,camera2:true};
const scenery={terrain:'3d',objects:'3d'};
const workers=[];
class WorkerStub{
  constructor(){workers.push(this);}
  postMessage(data){this.config=data;}
  terminate(){this.stopped=true;}
}
afterEach(()=>{vi.unstubAllGlobals();workers.length=0;});

function sameBuffers(a,b){
  const bytes=t=>Buffer.from(t.buffer,t.byteOffset,t.byteLength);
  expect([a.label,a.position.x,a.position.y,a.position.z,a.visible,a.castShadow,a.receiveShadow])
    .toEqual([b.label,b.position.x,b.position.y,b.position.z,b.visible,b.castShadow,b.receiveShadow]);
  if(a.geometry){
    const attrs=g=>[g.positions,g.indices,g.uvs,g.normals,g.attributes.aColor.buffer.data];
    const expected=attrs(b.geometry);
    attrs(a.geometry).forEach((value,i)=>{
      if(value)expect(bytes(value).equals(bytes(expected[i]))).toBe(true);
      else expect(value).toBe(expected[i]);
    });
    const data=m=>[m.roughness,m.metallic,m.state.culling,m.extraBits,m.data.ruinPhase,m.data.gaiaSeconds];
    expect(data(a.material)).toEqual(data(b.material));
    for(const k of ['min','max']){
      const box=n=>['x','y','z'].map(axis=>n.geometry.bounds3D[k][axis]);
      expect(box(a)).toEqual(box(b));
    }
  }
  expect(a.children.length).toBe(b.children.length);
  a.children.forEach((c,i)=>sameBuffers(c,b.children[i]));
}

it('transfers Film terrain, contact, vegetation, ruins and camera 2 variants byte for byte',async()=>{
  vi.stubGlobal('Worker',WorkerStub);
  const controller=new AbortController(),upload=vi.fn();
  const loader=villageLoader(profile,{},controller.signal,upload);
  expect(loader.ready(structuredClone(room),scenery)).toBe(false);
  const [worker]=workers;
  expect(worker.config).toEqual({...scenery,withFar:true});
  const {packet,transfers}=villagePacket(worker.config);
  worker.onmessage({data:structuredClone(packet,{transfer:transfers})});
  expect(transfers.every(t=>!t.byteLength)).toBe(true);
  await vi.waitUntil(()=>loader.ready(room,scenery),{timeout:10000});
  expect(upload).toHaveBeenCalled();
  const a={root:new Container3D()},b={root:new Container3D()};
  const batch=roomGeometry(a,profile,{},loader),local=roomGeometry(b,profile,{});
  const rect={cam:{},r:83.6,room,scenery};
  const surface=batch.prepare(rect),baseline=local.prepare(rect);
  sameBuffers(a.root,b.root);
  for(const {x,z} of village.cells)expect(surface(x,z)).toBe(baseline(x,z));
  const next={...room,doors:[{a:[400,480],b:[500,480],open:true}]};
  expect(loader.ready(next,{terrain:'auto',objects:'auto'})).toBe(true);
  expect(workers).toHaveLength(1);
  batch.prepare({...rect,room:next});
  local.prepare({...rect,room:next});
  sameBuffers(a.root,b.root);
  // The scene stays live during an upgrade. Only the terrain tier is
  // held. Newly opened or closed doors must still follow the latest view.
  const upgrade={terrain:'max',objects:'max'};
  expect(loader.ready(next,upgrade)).toBe(true);
  expect(loader.pendingTier).toEqual(scenery);
  expect(workers).toHaveLength(2);
  const closed={...next,doors:[{...next.doors[0],open:false}]};
  expect(batch.prepare({...rect,room:closed,scenery:upgrade})).toBe(surface);
  local.prepare({...rect,room:closed});
  sameBuffers(a.root,b.root);
  expect(loader.ready(closed,scenery)).toBe(true);
  expect(workers[1].stopped).toBe(true);
  expect(workers).toHaveLength(2);
  expect(loader.pendingTier).toBeUndefined();
  expect(loader.ready(closed,upgrade)).toBe(true);
  expect(loader.ready({village:{floor:true,cells:[]}},upgrade)).toBe(true);
  expect(loader.pendingTier).toBeUndefined();
  expect(workers[2].stopped).toBe(true);
  expect(loader.ready(room,scenery)).toBe(false);
  controller.abort();batch.destroy();local.destroy();
},30000);

it('shares work until both lenses leave the village and rejects late replies',async()=>{
  vi.stubGlobal('Worker',WorkerStub);
  const owner={},a=new AbortController(),b=new AbortController();
  const first=villageLoader(profile,owner,a.signal);
  const second=villageLoader(profile,owner,b.signal);
  expect(first.ready(room,scenery)).toBe(false);
  expect(second.ready({village:structuredClone(village)},scenery)).toBe(false);
  expect(workers).toHaveLength(1);
  a.abort();
  expect(workers[0].stopped).toBeFalsy();
  expect(second.ready(room,{...scenery,terrain:'max'})).toBe(false);
  expect(workers[0].stopped).toBe(true);
  expect(workers[0].onmessage).toBeNull();
  expect(workers).toHaveLength(2);
  expect(second.ready(null)).toBe(true);
  expect(workers[1].stopped).toBe(true);
  await Promise.resolve();
  expect(second.ready(room,scenery)).toBe(false);
  b.abort();
  expect(workers[2].stopped).toBe(true);
});

it('never builds a full board from a partial, modified or painted release, and falls back on worker failure',async()=>{
  vi.stubGlobal('Worker',WorkerStub);
  const loader=villageLoader(presets.film3d.pixi,{},new AbortController().signal);
  const changed=structuredClone(room);
  changed.village.cells[0].seed++;
  expect(loader.ready(changed,scenery)).toBe(true);
  expect(loader.ready({village:{floor:true,cells:village.cells.slice(1)}},scenery)).toBe(true);
  expect(loader.ready({village},scenery)).toBe(true);
  expect(workers).toHaveLength(0);
  expect(loader.ready(room,scenery)).toBe(false);
  workers[0].onerror();
  await Promise.resolve();
  expect(loader.ready(room,scenery)).toBe(true);
  expect(workers).toHaveLength(1);
});
