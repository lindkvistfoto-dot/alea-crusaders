import {readback} from './readback.js';
import {framing} from '../../features/map/prometheus/pixi-camera.js';
import {presets} from '../../features/map/prometheus/quality.js';

export const versions=[
  {tier:'legacy',label:'Lyra 127',type:'Referens'},
  {tier:'pixi',label:'Lyra 131',type:'3D'},
  {tier:'maxi',label:'Lyra 131',type:'MAX'}
];

// Limit the comparison to Lyra's surfaces. No campaign, adaptive tier,
// global video setting or viewport resize should change one of the shots.
export function setupShot({view,pose,size,light},tier){
  const profile={...presets.max3d.pixi,lyraTier:tier};
  const data={clip:'idle',t:1.5,mirror:false};
  if(pose==='orb')data.preparation={kind:'orb',age:1.5};
  const cast=[{id:'lyra',model:'lyra',x:0,y:0,r:1,angle:0,t:0,life:{time:1.5},kind:'miss',data}];
  const pitch=29,cy=-.87/Math.tan(pitch*Math.PI/180);
  const height=2.24,width=height*.8;
  const viewport={clientWidth:size,clientHeight:size*1.25,
    viewBox:{baseVal:{x:-width/2,y:cy-height/2,width,height}}};
  const rect=framing(viewport,cast,profile,view,'lyra',null,0,{pitch,dpr:1,scale:1});
  rect.timeOfDay=light;
  rect.room={lamps:[]};
  return {profile,cast,rect};
}

function timing(times,gpu){
  if(times.length<2)return null;
  const n=times.length-1;
  const gaps=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
  const median=a=>(a[(a.length-1)>>1]+a[a.length>>1])/2;
  return {n,fps:1000*n/(times[n]-times[0]),median:median(gaps),
    p95:gaps[Math.ceil(n*.95)-1],max:gaps[n-1],long:gaps.filter(t=>t>50).length,
    gpuMs:gpu.length?median(gpu.sort((a,b)=>a-b)):null,gpuSamples:gpu.length};
}

// Only accepted submissions count. A full GPU queue still contributes
// to the next interval. Exclude loading, warm-up, readback and PNG encoding.
export async function compare(settings,{open,signal,progress,capture,
  frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))}){
  let backend='webgpu';
  for(const [index,{tier}] of versions.entries()){
    signal.throwIfAborted();
    progress(index,'Laddar');
    const {profile,cast,rect}=setupShot(settings,tier);
    const owner=new AbortController();
    const local=AbortSignal.any([signal,owner.signal]);
    const lost=()=>owner.abort(Error('Grafikanslutningen bröts.'));
    const start=()=>open({profile,backend,signal:local,lost,waitForAll:true});
    let scene;
    try{
      try{scene=await start();}
      catch(error){
        local.throwIfAborted();
        // Keep the backend identical across all three samples.
        if(index!==0)throw error;
        backend='webgl';
        scene=await start();
      }
      local.throwIfAborted();
      if(Math.max(rect.w,rect.h)>scene.limit)throw Error('Välj en mindre bildstorlek.');
      const times=[],gpu=[];
      let drain;
      const receiveGPU=ms=>gpu.push(ms);
      let warmStart,deadline=performance.now()+120000;
      while(true){
        const now=await frame();
        local.throwIfAborted();
        if(performance.now()>deadline)throw Error('Grafiken svarar inte. Prova en mindre bildstorlek.');
        if(!scene.canDraw())continue;
        const measuring=settings.intervals&&now-warmStart>=1500;
        const sample=measuring?{token:times,phase:'measure',receiveGPU}:{};
        if(scene.draw(cast,rect,sample)?.length!==1)continue;
        deadline=performance.now()+30000;
        if(settings.intervals&&warmStart===undefined){
          warmStart=now;
          progress(index,'Värmer upp');
          continue;
        }
        if(settings.intervals&&!measuring)continue;
        drain=sample.drain??drain;
        if(settings.intervals&&!times.length)progress(index,'Mäter bildintervall');
        times.push(now);
        if(times.length<=settings.intervals)continue;
        // A WebGPU swapchain image must be copied in the frame it was drawn.
        const pixels=await readback(scene.canvas,scene.name);
        // Only wait for outstanding GPU queries after the measured intervals.
        await drain?.();
        local.throwIfAborted();
        capture(index,pixels,{backend:scene.name,software:sample.software,
          triangles:sample.triangles,width:rect.w,height:rect.h,timing:timing(times,gpu)});
        break;
      }
    }finally{
      owner.abort();
      scene?.destroy();
    }
  }
}
