// Record the longest interruptions for the dual-camera studies
// without per-frame allocations. The surrounding actions give context,
// not attribution. A trailing gap ends at the measurement boundary.
export function trace175(turns){
  const gaps=[];
  let previous=0,event=null,blocked=0,skipped=0,peakMap=0,peakLens=0,peakPair=0;
  function gap(t,next,data){
    turns?.record(previous,t,event,next,blocked,skipped,data);
    const ms=t-previous;
    if(ms>50&&(gaps.length<12||ms>gaps.at(-1).ms)){
      gaps.push({from:previous,to:t,ms,before:event,after:next,blocked,skipped});
      gaps.sort((a,b)=>b.ms-a.ms);
      if(gaps.length>12)gaps.pop();
    }
  }
  return {
    pulse(count,available){
      skipped+=count-1;
      if(!available)blocked++;
    },
    pair(t,action,data){
      gap(t,action,data);
      previous=t;event=action;blocked=skipped=0;
      const a=data.triangles,b=data.lensTriangles;
      if(a>0&&b>0){
        peakMap=Math.max(peakMap,a);peakLens=Math.max(peakLens,b);peakPair=Math.max(peakPair,a+b);
      }
    },
    end(t){
      gap(t,null);
      return {gaps,peakMap:peakMap||null,peakLens:peakLens||null,peakPair:peakPair||null,
        ...(turns?{turns:turns.rows}:{})};
    }
  };
}
