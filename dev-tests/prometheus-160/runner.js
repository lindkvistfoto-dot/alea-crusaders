import {frameMeter} from '../../features/map/prometheus/frame-meter.js';
import {plan,stats,names} from './plan.js';
import {setup,controls} from './scene.js';
import {guardClock} from './guard-clock.js';
import {pixels,percentile} from '../prometheus-158/metrics.js';

function picture(canvas){
  const sheet=document.createElement('canvas');
  sheet.width=canvas.width;sheet.height=canvas.height;
  const c=sheet.getContext('2d',{willReadFrequently:true});
  c.drawImage(canvas,0,0);
  return c.getImageData(0,0,sheet.width,sheet.height);
}
export async function run({group,backend,width,frames,orbit,signal,status,mount,record,proof}){
  const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
  const {profile,pose}=setup(width,orbit),trial=controls();
  const controller=new AbortController(),clock=performance,now=()=>clock.now();
  function cancel(){controller.abort();}
  signal.addEventListener('abort',cancel,{once:true});
  let lost=false,scene,prepared=false,reference;
  const cold={};
  function check(){
    signal.throwIfAborted();
    if(lost)throw Error('Grafikenheten kopplades från');
    if(document.hidden)throw Error('Fliken doldes');
  }
  async function pulse(){
    const t=await new Promise(resolve=>requestAnimationFrame(resolve));
    check();return t;
  }
  async function drain(){
    const start=now();
    while(!scene.canDraw(undefined,1)){
      if(now()-start>60000)throw Error('Kön svarar inte');
      await pulse();
    }
  }
  async function warm(empty,first){
    const start=now();
    let n=0;
    for(;;){
      await pulse();
      if(now()-start>180000)throw Error('Scenen blev inte klar');
      if(!scene.canDraw(undefined,1))continue;
      const {items,rect}=pose(0,empty);
      if(rect.room&&!scene.villageReady(rect.room,rect.scenery))continue;
      if(first)cold.terrain??=now()-start;
      const sample={inspectActor:trial.inspect};
      const ready=scene.draw(items,rect,sample);
      if(ready?.length!==items.length)continue;
      if(first)cold.firstDraw??=now()-start;
      if(scene.pending158())continue;
      if(++n>=(frames<30?2:6)){
        await drain();
        if(first)cold.stable=now()-start;
        return sample;
      }
    }
  }
  // GPU queries change command submission and may force a tile resolve.
  // Never inject these additional probes into the timed cadence above.
  async function isolate(empty){
    const costs=[],guard=guardClock(),count=frames<30?1:12;
    const summary=a=>({count:a.length,median:percentile(a,.5),p95:percentile(a)});
    try{
      for(let i=0;i<count;i++){
        await pulse();
        const {items,rect}=pose(i*6000/count,empty);
        const sample={token:{},phase:'isolated',guardClock:guard.begin,receiveGPU:ms=>costs.push(ms)};
        if(scene.draw(items,rect)?.length!==items.length)throw Error('Ofullständig GPU-bild');
        await drain();
        await pulse();
        if(scene.draw(items,rect,sample)?.length!==items.length)throw Error('Ofullständigt GPU-prov');
        await drain();
        await Promise.all([sample.drain?.(),guard.drain()]);
        if(!sample.method)break;
      }
      return {pixi:summary(costs),protection:summary(guard.times)};
    }finally{guard.destroy();}
  }
  async function audit(){
    status('Kontrollerar synlighet i första posen');
    const checks=[];
    for(const {id,mesh} of trial.audit()){
      await pulse();
      const {items,rect}=pose(0);
      // The poser owns visibility. Hide a mesh after the pose is set
      // and restore it even if the device disconnects.
      const before=trial.beforeRender;
      trial.beforeRender=(...args)=>{before(...args);mesh.visible=false;};
      try{
        if(scene.draw(items,rect)?.length!==items.length)throw Error('Ofullständig modell');
        const diff=pixels(reference.data,picture(scene.canvas).data);
        checks.push({model:id,part:mesh.label,triangles:mesh.geometry.indices.length/3,changed:diff.changed,large:diff.large});
      }finally{trial.beforeRender=before;mesh.visible=true;}
      await drain();
    }
    return checks;
  }
  async function measure(key,index,total){
    const empty=key==='empty';
    const progress=(index+1)+'/'+total+' · '+names[key];
    status(progress+' · förbereder');
    trial.select(key);
    scene.resetCoverage?.();
    const sample=await warm(empty,key==='ref');
    if(!empty&&!prepared&&['all','models'].includes(group)){
      trial.prepare();prepared=true;
    }
    const compare=['ref','strands','plumes','combo','again'].includes(key);
    let diff;
    if(compare){
      // Capture immediately after submission, never inside timed frames.
      const {items,rect}=pose(0);
      if(scene.draw(items,rect)?.length!==items.length)throw Error('Ofullständig kontrollbild');
      const img=picture(scene.canvas);
      await drain();
      if(key==='ref')reference=img;
      diff=pixels(reference.data,img.data);
      proof(key,reference,img,diff);
    }
    if(scene.canvas.width!==width||scene.canvas.height!==width)throw Error('Fel upplösning');
    const meter=trial.measured?frameMeter():null;
    const stamps=[],cpu=[],ends=[],latencies=[];
    let blocked=0,probes=0;
    status(progress+' · mäter');
    meter?.start();
    try{
      const started=now();
      for(let i=0;i<frames;){
        const t=await pulse();
        if(now()-started>300000)throw Error('Tidsgräns för delprov');
        meter?.scenePulse(t);
        if(!scene.canDraw()){blocked++;meter?.sceneNote('queue');continue;}
        const at=now(),slot=i;
        const {items,rect}=pose(6000*i/frames,empty);
        const s=meter?.sceneSample('idle',undefined,t,60);
        if(s&&!trial.read)delete s.coverage;
        if(backend==='webgpu')trial.complete=end=>{ends[slot]=end;latencies[slot]=end-at;};
        const ready=scene.draw(items,rect,s);
        if(ready?.length!==items.length||scene.pending158())throw Error('Ofullständig bild');
        if(s?.coverageSubmitted)probes++;
        meter?.sceneFrame(s,scene.name,width,width,ready.length);
        cpu.push(now()-at);stamps.push(now());i++;
      }
      await drain();
      if(backend==='webgpu'&&ends.length!==frames)throw Error('Saknar WebGPU-svar');
      const report=await meter?.finish();
      trial.complete=undefined;
      const gpu=report?.scene?.[0]?.gpu;
      status(progress+' · separat GPU-prov');
      const separate=await isolate(empty);
      const visibility=key==='again'&&prepared&&diff.changed===0?await audit():undefined;
      const delta=diff?100*diff.large/diff.total:null;
      record({key,backend,frames,orbit,width,guard:!trial.skipGuard&&scene.hasCoverage,probes,visibility,
        software:scene.software,adapter:scene.adapterLabel,depth:backend==='webgpu'?trial.depth:1,
        ...stats(stamps,cpu,ends,latencies,blocked),gpu,separate,coverage:report?.coverage,delta,
        triangles:sample.triangles,sun:key==='sun'?0:sample.sunSize,...(key==='ref'?{cold}:{})});
    }finally{trial.complete=undefined;meter?.stop();}
  }
  try{
    check();
    const started=now();
    scene=await createScene({profile,backend,signal:controller.signal,trial,waitForAll:true,lost:()=>{lost=true;}});
    cold.init=now()-started;
    if(backend==='webgpu'&&!scene.hasCoverage)throw Error('Figurskydd saknas');
    mount(scene.canvas);
    const solo=['astrid','lyra','evalin','evalin'][orbit-3];
    const steps=plan(group,backend).filter(k=>{
      if(orbit>=2&&orbit!==6&&k==='terrain'||solo==='lyra'&&k==='flat')return false;
      if(!solo)return true;
      if(['astrid','lyra','evalin','combo'].includes(k))return false;
      return k!==(solo==='evalin'?'strands':'plumes');
    });
    for(const [i,key] of steps.entries())await measure(key,i,steps.length);
  }finally{
    signal.removeEventListener('abort',cancel);
    controller.abort();
    try{trial.destroy();}finally{scene?.destroy();}
  }
}
