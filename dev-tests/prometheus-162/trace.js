const end=r=>Math.max(...r.answers);
const heap=()=>globalThis.performance?.memory?.usedJSHeapSize??null;
export function phase(t){
  return t<500?'Vila':t<2500?'Förberedelse':t<5500?'Framträdande':t<8500?'Upplösning':'Återgång';
}

// Keep clocks distinct. Queue callbacks can run late on the main thread.
// A GPU timestamp covers Pixi only. Unsupported probes remain null.
export function describe(r,prev,events,label=phase){
  const to=end(r),from=prev?end(prev):r.start;
  const overlap=events.filter(e=>e.startTime<to&&e.startTime+e.duration>from);
  return {at:r.t,phase:label(r.t),gap:prev?to-from:null,latency:to-r.start,
    maxPulseGap:r.pulseGap??null,mainReturn:r.returned==null?null:r.returned-r.end.at(-1),
    startGap:prev?r.start-prev.start:null,rafLag:r.start-r.tick,pose:r.begin[0]-r.start,
    heapDeltaMiB:prev?.heap!=null&&r.heap!=null?(r.heap-prev.heap)/1048576:null,
    cameras:r.answers.map((answer,i)=>({
      blocked:r.blocked[i],cpu:r.end[i]-r.begin[i],gpu:r.gpu[i]??null,
      submittedAfter:r.end[i]-r.start,callbackAfter:answer-r.start,
      afterDraw:answer-r.end[i],interval:prev?answer-prev.answers[i]:null
    })),
    events:overlap.map(e=>({type:e.entryType,offset:e.startTime-from,ms:e.duration,
      blocking:e.blockingDuration??null,scriptMax:e.scripts?.reduce((m,s)=>Math.max(m,s.duration),0)??null}))};
}

export function recorder(probe,label=phase){
  const events=[],observers=[],types=[];
  let blocked=[0,0],lastTick,pulseGap,channel,seq=0;
  // A queued task independent of the two GPU callbacks. Fast delivery
  // during a late GPU answer shows the event loop could still run.
  const pending=new Map();
  function collect(entries){for(const e of entries)events.push(e);}
  return {
    probe,
    reset(){
      events.length=0;blocked=[0,0];lastTick=pulseGap=null;
      pending.clear();
      if(!channel&&typeof MessageChannel==='function'){
        channel=new MessageChannel();
        channel.port1.onmessage=({data})=>{
          const row=pending.get(data);
          if(row)row.returned=performance.now();
          pending.delete(data);
        };
      }
      if(observers.length){for(const o of observers)o.takeRecords();return;}
      for(const type of ['longtask','long-animation-frame','gc']){
        if(!globalThis.PerformanceObserver?.supportedEntryTypes?.includes(type))continue;
        try{
          const observer=new PerformanceObserver(list=>collect(list.getEntries()));
          observer.observe({type});observers.push(observer);types.push(type);
        }catch{/* This browser does not expose this entry type. */}
      }
    },
    pulse(tick){
      if(lastTick!=null)pulseGap=Math.max(pulseGap??0,tick-lastTick);
      lastTick=tick;
    },
    sent(row){
      if(!channel)return;
      pending.set(++seq,row);
      channel.port2.postMessage(seq);
    },
    blocked(scenes){
      for(let i=0;i<scenes.length;i++)if(!scenes[i].canDraw())blocked[i]++;
    },
    begin(r,tick){
      r.pulseGap=pulseGap;pulseGap=null;
      r.tick=tick;r.blocked=blocked;blocked=[0,0];r.heap=heap();
      r.begin=[];r.end=[];r.gpu=[];
    },
    finish(records,summary){
      for(const o of observers)collect(o.takeRecords());
      const worst=[],peaks={},counts=records[0].answers.map(()=>0);
      for(let i=0;i<records.length;i++){
        const r=records[i],prev=records[i-1],latency=end(r)-r.start;
        const gap=prev?end(r)-end(prev):0;
        const score=Math.max(gap,latency,...r.answers.map((v,k)=>prev?v-prev.answers[k]:0));
        const key=label(r.t);
        peaks[key]=Math.max(peaks[key]??0,score);
        for(let j=0;j<counts.length;j++)counts[j]+=r.blocked[j];
        worst.push({i,score});
      }
      worst.sort((a,b)=>b.score-a.score);
      summary.trace={types:[...types],heap:records[0].heap!=null,blocked:counts,peaks,
        slowest:worst.slice(0,8).map(({i})=>describe(records[i],records[i-1],events,label))};
      summary.goal=summary.goal==null?null:summary.goal&&summary.reserve>=5;
    },
    close(){
      for(const o of observers)o.disconnect();
      channel?.port1.close();channel?.port2.close();pending.clear();events.length=0;
    }
  };
}
