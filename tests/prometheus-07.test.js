import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {ART_WIDTH,coinPose,DROP,IMPACT,END} from '../features/map/prometheus/coin.js';
import {gunzipSync} from 'node:zlib';
import {guardFrame,rig} from '../features/map/prometheus/renderer.js';
import {toll} from '../features/map/prometheus/toll.js';

test('wait for the fall, accelerate downwards and stay at 87 percent of the hex width',()=>{
  assert.equal(coinPose(2.58),null);
  assert.ok(DROP>2.58);
  const a=coinPose(DROP),b=coinPose((DROP+IMPACT)/2),c=coinPose(IMPACT);
  assert.ok(a.height>3&&a.scale>2);
  assert.ok(a.height-b.height<b.height-c.height);
  assert.equal(b.glow,0);
  assert.ok(c.glow>0);
  assert.ok(Math.abs(ART_WIDTH*405/550-.87*Math.sqrt(3))<1e-6);
  for(const time of [IMPACT,IMPACT+.02,IMPACT+.15,END,END+30]){
    const p=coinPose(time);
    assert.deepEqual([p.height,p.scale,p.tilt,p.alpha],[0,1,1,1]);
    assert.ok(Math.abs(p.angle)<1e-10);
  }
  assert.ok(coinPose(IMPACT+.22).wave>c.wave);
  assert.equal(coinPose(END).glow,0);
});

test('one local bell has a bounded transient and a fading tail at 24 kHz',()=>{
  const pcm=toll();
  assert.equal(pcm.length,5*24000);
  assert.ok(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
  const energy=second=>pcm.subarray(24000*second,24000*(second+1)).reduce((s,x)=>s+x*x,0);
  assert.ok(energy(0)>energy(1)&&energy(1)>energy(3)&&energy(3)>energy(4)&&energy(4)>0);
  assert.ok(Math.abs(pcm.at(-1))<.00001);
});

test('the local event obeys the ALEA mixer, including mute, stop and no broadcast',()=>{
  let plays=0,stops=0,gain;
  class Context{
    state='running';
    createBuffer(channels,n,rate){
      assert.deepEqual([channels,n,rate],[1,24,24000]);
      return {copyToChannel(){}};
    }
    createGain(){return {gain:{value:0},connect(){gain=this.gain.value;}};}
    createBufferSource(){return {connect(){},start(){plays++;},stop(){stops++;}};}
  }
  const window={AudioContext:Context,aleaSoundboard:{broadcastCue(){assert.fail('broadcast');}}};
  const document={readyState:'loading',addEventListener(){},getElementById(){return null;}};
  runInNewContext(readFileSync('features/audio/engine.js','utf8'),{window,document});
  const audio=window.aleaAudio,samples=new Float32Array(24);
  audio.setPrefs({enabled:true,master:.5,event:0});
  assert.equal(audio.playLocalEvent(samples),false);
  audio.setPrefs({event:.6});
  assert.equal(audio.playLocalEvent(samples),true);
  assert.equal(gain,.3);
  audio.setPrefs({enabled:false});
  assert.equal(audio.playLocalEvent(samples),false);
  assert.deepEqual([plays,stops],[1,1]);
});

test('feet settle outside the rim in all six bearings and only the guard remains in the crop',()=>{
  const data=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
  const draw=rig(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  for(let i=0;i<6;i++){
    const angle=i*Math.PI/3-Math.PI/2,kit=i%2?'left-dual':'left-weapon';
    const sample=t=>new Uint32Array(guardFrame(draw,t,angle,kit,256));
    const still=sample(END),kick=sample(IMPACT+.11);
    assert.equal(still.length,128**2);
    assert.deepEqual(still,sample(END+1));
    assert.notDeepEqual(still,kick);
    let visible=0,moved=0;
    for(let n=0;n<still.length;n++){
      const radius=Math.hypot(n%128-64,Math.floor(n/128)-64);
      if(radius<.87*Math.sqrt(3)/2*256/5)continue;
      if(still[n]>>>24===255){
        visible++;
        assert.ok(radius<62);
        if(kick[n]!==still[n])moved++;
      }
    }
    assert.ok(visible>100&&moved>10);
  }
});
