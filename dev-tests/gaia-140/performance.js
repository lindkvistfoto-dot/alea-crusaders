// Local trial only. Measure submitted frames rather than RAF callbacks.
// One ring covers 1.5 s at 120 Hz with room for denied submissions.
const span=1500,capacity=512;

export function performanceMeter(){
  const history=[];
  let count=0,last,submitted;
  function reset(){
    history.length=count=0;
    last=submitted=undefined;
  }
  function append(now,frame,sample,cpu){
    if(!Number.isFinite(now))return;
    if(now<last||now-last>750)reset();
    if(frame&&now===submitted)return;
    last=now;
    if(frame)submitted=now;
    history[count++%capacity]={now,frame,cpu,sample};
    // Both Pixi timers deliver milliseconds asynchronously to the original
    // sample. A late reply cannot touch a reused slot or a new test run.
    if(sample&&!sample.receiveGPU)sample.receiveGPU=ms=>{sample.gpuMs=ms;};
  }
  function read(now=last){
    // Hold the final window when paused. A fresh event after a gap resets it.
    const end=Math.min(now,last);
    if(!Number.isFinite(end))return null;
    let frames=0,blocked=0,previous,cpu=0,cpus=0,gpu=0,gpus=0;
    const intervals=[];
    for(let i=count-1;i>=Math.max(0,count-capacity);i--){
      const row=history[i%capacity];
      if(row.now<end-span)break;
      if(row.now>end)continue;
      if(!row.frame){blocked++;continue;}
      if(frames)intervals.push(previous-row.now);
      frames++;
      previous=row.now;
      if(Number.isFinite(row.cpu)&&row.cpu>=0){cpu+=row.cpu;cpus++;}
      const ms=row.sample?.gpuMs;
      if(Number.isFinite(ms)&&ms>0){gpu+=ms;gpus++;}
    }
    if(frames<4)return null;
    intervals.sort((a,b)=>a-b);
    // N submissions delimit N-1 intervals. A pending queue wait also costs
    // wall time, but only completed intervals enter the nearest-rank P95.
    return {fps:1000*(frames-1)/(end-previous),p95:intervals[Math.ceil(.95*intervals.length)-1],
      cpu:cpus?cpu/cpus:null,gpu:gpus?gpu/gpus:null,blocked,frames};
  }
  return {reset,record:(now,sample,cpuMs)=>append(now,true,sample,cpuMs),
    blocked:now=>append(now,false),read};
}
