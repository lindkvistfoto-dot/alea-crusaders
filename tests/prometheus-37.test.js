import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {adaptiveQuality,validMode} from '../features/map/prometheus/quality.js';
import {idleBudget} from '../features/map/prometheus/idle-budget.js';
import {contact} from '../features/map/prometheus/contact.js';
import {weightTransfer} from '../features/map/prometheus/astrid-37.js';
import {prometheus} from '../features/map/prometheus/controller.js';
import {rig} from '../features/map/prometheus/renderer.js';
import {gunzipSync} from 'node:zlib';

test('autonomous local ceilings, no shared state, 2D remains off even after warm-up',()=>{
  const laptop=adaptiveQuality(),phone=adaptiveQuality('low');
  for(const [mode,width,fps,idle] of [['auto',560,30,true],['medium',368,30,true],['low',256,20,false],['flat',0,0,false]]){
    const q=adaptiveQuality(mode);
    q.warm([3,5,4]);
    for(let i=0;i<80;i++)q.sample(4,6,16);
    q.begin();
    assert.deepEqual([q.width,q.fps,q.idle],[width,fps,idle]);
  }
  for(const key of [null,undefined,'toString','__proto__','bad'])assert.equal(validMode(key),'auto');
  laptop.warm([4,3,7]);
  for(let i=0;i<5;i++)phone.sample(58,72,17);
  phone.sample(19,22,17);
  for(let i=0;i<5;i++)phone.sample(58,72,17);
  assert.equal(phone.width,256);
  phone.sample(58,72,17);
  assert.deepEqual([phone.width,phone.snapshot().reason,laptop.width],[0,'slow',560]);
  assert.equal(adaptiveQuality('low').width,256);
});

test('sustained load steps through both 3D reductions before 2D, idle has a separate budget',()=>{
  const q=adaptiveQuality(),b=idleBudget();
  q.warm([3,6,3]);
  for(const w of [368,256,256,256,256,256,256,0]){
    q.sample(80,94,17);
    assert.equal(q.width,w);
  }
  for(let i=0;i<7;i++)b.sample(60,77);
  assert.equal(b.overloaded,true);
  assert.equal(idleBudget().overloaded,false);
  assert.equal(q.snapshot().changes,3);
  assert.equal(q.snapshot().reason,'slow');
});

test('disabled renderer does no board reads or worker allocation during normal redraws',()=>{
  const unexpected=()=>assert.fail('2D should not draw');
  const app=prometheus({mode:'flat',view:unexpected,loadout:unexpected,createWorker:unexpected});
  app.confirmed();app.redraw();
  assert.equal(app.handles({},{}),false);
  assert.deepEqual([app.stats().width,app.stats().frames,app.stats().reason],[0,0,null]);
});

test('the real footprint has nine adjacent placements in each of six rotations, including double contacts',()=>{
  const [cells,distance]=runInNewContext(readFileSync('features/combat/footprint.js','utf8')+
    '\n;[combatFootprintCells,combatFootprintDistance]');
  for(let facing=0;facing<6;facing++){
    const g={q:0,r:0,state:{footprint:{shape:'triangle3',facing}}};
    let count=0,double=0;
    for(let q=-3;q<=3;q++)for(let r=-3;r<=3;r++){
      const a={q,r},c=contact(a,g,cells);
      assert.equal(!!c,distance(a,g)===1);
      if(!c)continue;
      count++;
      if(c.edges===2)double++;
      assert.deepEqual(c,contact(a,g,x=>cells(x).reverse()));
      assert.ok(Math.abs(Math.cos(contact(g,a,cells).angle-c.angle)+1)<1e-8);
    }
    assert.deepEqual([count,double],[9,3]);
  }
});

test('Astrid transfers weight while both feet and the guard stay put. Contact stays authored',()=>{
  const m=new Float32Array(58*16);
  for(let i=0;i<58;i++)m[i*16]=m[i*16+5]=m[i*16+10]=1;
  for(const f of [18,23]){
    for(let j=1;j<=2;j++){
      const d=(f+j)*16;
      m[d+9]=(j===1?-.22:.22);m[d+10]=.36;
    }
  }
  const old=m.slice();
  weightTransfer(m,1.3,1.3);
  assert.deepEqual(m,old);
  weightTransfer(m,1.224,1.343);
  assert.ok(m[14]<-.025);
  const bone=(v,j)=>v.slice(j*16,(j+1)*16);
  for(const j of [18,23])assert.deepEqual(bone(m,j),bone(old,j));
  for(const j of [19,20,24,25]){
    const len=v=>Math.hypot(...bone(v,j).slice(8,11));
    assert.ok(Math.abs(len(m)-len(old))<1e-6);
  }
  assert.deepEqual(m.slice(40*16),old.slice(40*16));
  assert.deepEqual(bone(m,28),bone(m,31));
});

test('real motion is repeatable across detail changes, on both hands and at both landings',()=>{
  const raw=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
  const draw=rig(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  for(const kit of ['right-shield','left-dual'])for(const t of [1.223,2.46]){
    const image=()=>draw('hit',t,Math.PI/3,kit,256).slice();
    const before=image();
    assert.ok(before.some(v=>v>>>24===255));
    draw('miss',.8,-Math.PI,kit,560);
    assert.deepEqual(image(),before);
  }
});

test('smaller workers paint the same pose without requiring larger colour and depth buffers',()=>{
  const raw=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
  const bytes=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
  const full=rig(bytes);
  for(const size of [256,368]){
    const limited=rig(bytes,size);
    for(const kind of ['hit','parry','miss','down']){
      const args=[kind,1.22,-Math.PI/6,'left-dual'];
      assert.deepEqual(limited(...args),full(...args,size));
      assert.equal(limited(...args,560).length,size*size);
    }
  }
});
