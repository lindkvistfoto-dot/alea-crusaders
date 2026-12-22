import {afterEach,beforeEach,test,vi} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {mageFrame,flameFrame} from '../features/map/prometheus/magic-events.js';
import {evalinFrame} from '../features/map/prometheus/evalin-events.js';
import {lyraModel} from '../features/map/prometheus/lyra-40.js';
import {elementModel} from '../features/map/prometheus/fire-41.js';

const read=file=>readFileSync('features/map/prometheus/'+file);
function bytes(file){
  const b=gunzipSync(read(file));
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}
beforeEach(()=>vi.stubGlobal('fetch',vi.fn(async url=>new Response(read(url.pathname.split('/').pop())))));
afterEach(()=>vi.unstubAllGlobals());

function close(actual,expected){
  assert.ok(Math.abs(actual-expected)<1e-5,`${actual} ≠ ${expected}`);
}

test('Lyra keeps the casting light on the posed palm and supplies the same projectile anchor',async()=>{
  const controller=new AbortController(),actor=await createAlly('lyra',controller.signal);
  assert.equal(fetch.mock.calls[0][1].signal,controller.signal);
  const rig=lyraModel(bytes('lyra-40.bin')),marker={};
  const [body,halo,lamp,rim]=actor.node.children;
  assert.equal(body.geometry.vertexCount,rig.info.count);
  assert.equal(halo.visible,false);
  actor.node.position.set(6,0,-5);
  for(const angle of [0,.9,Math.PI,-Math.PI/2]){
    const frame={...mageFrame(2050,0,{clip:'water',start:0,ready:1200}),angle};
    actor.node.rotation.y=angle;
    actor.pose(frame,marker);
    const {palm,palmOrigin:a}=rig.info;
    const m=rig.sample(frame.clip,frame.t,frame);
    const [x,y,z]=[0,4,8].map(row=>{
      const i=12*palm+row;
      return m[i]*a[0]+m[i+1]*a[1]+m[i+2]*a[2]+m[i+3];
    });
    const c=Math.cos(angle),s=Math.sin(angle);
    close(marker.palm[0],.5+(c*x-s*y)/3.1);
    close(marker.palm[1],.5-((s*x+c*y)*.984808+z*.173648)/3.1);
    assert.deepEqual(marker.hand,[x,z,-y]);
    for(const light of [halo,lamp]){
      assert.equal(light.visible,true);
      close(light.position.x,x);close(light.position.y,z);close(light.position.z,-y);
    }
    assert.equal(rim.visible,true);
    assert.equal(actor.node.position.x,6);
    close(actor.node.rotation.y,angle);
  }
  actor.pose(mageFrame(2600,0));
  assert.ok([halo,lamp,rim].every(light=>!light.visible));
  const material=body.material;
  actor.destroy();actor.destroy();
  assert.ok(actor.node.destroyed&&body.destroyed&&material.destroyed);
});

test('Evalin mirrors the same skeleton and hides the spear exactly on release',async()=>{
  const actor=await createAlly('evalin'),[body,spear]=actor.node.children;
  const {skeleton}=body;
  assert.equal(spear.skeleton,skeleton);
  assert.equal(body.geometry.vertexCount+spear.geometry.vertexCount,39326);
  const frame=evalinFrame(780,0,{clip:42,start:0,end:1560,angle:.5},{armed:true,mirror:false});
  actor.pose(frame);skeleton.updateWorld();
  const right=skeleton.worldMatrix.slice();
  actor.pose({...frame,mirror:true});skeleton.updateWorld();
  for(let i=0;i<right.length;i++)close(skeleton.worldMatrix[i],i%12<4?-right[i]:right[i]);
  for(const [u,armed,visible] of [[.219,false,true],[.22,true,false],[.909,true,false],[.91,false,false],[.91,true,true]]){
    actor.pose({...frame,u,armed});
    assert.equal(spear.visible,visible);
  }
  actor.pose(evalinFrame(3200,0,null,{armed:false,mirror:false}));
  assert.equal(spear.visible,false);
  actor.destroy();
});

test('the fire rig follows the eight original clips, facial shapes and board-owned glide',async()=>{
  const actor=await createAlly('fire'),[form,flame,lamp]=actor.node.children;
  const rig=elementModel(bytes('element-41.bin'));
  assert.equal(form.geometry.vertexCount+flame.geometry.vertexCount,rig.spec.count);
  assert.equal(form.skeleton,flame.skeleton);
  assert.equal(form.weights.length,rig.mkeys.length);
  for(const {id} of rig.clips){
    const frame=flameFrame(470,.3,{clip:id,start:0,end:1000});
    const p=rig.pose(id,frame.t);
    actor.pose(frame);
    form.skeleton.updateWorld();
    const m=form.skeleton.worldMatrix;
    assert.ok(m.every(Number.isFinite));
    close(m[3],-rig.paletteAt(p)[3]+p.world[0][0]);
    p.expression.forEach((value,i)=>close(form.weights[i],value));
    close(form.material.data.flameTime,frame.time);
    assert.ok(lamp.intensity>0);
  }
  actor.destroy();
});

test('unknown actors and cancelled boards start no model requests',async()=>{
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(createAlly('lyra',controller.signal),{name:'AbortError'});
  await assert.rejects(createAlly('not-a-model'),/Unknown/);
  assert.equal(fetch.mock.calls.length,0);
});
