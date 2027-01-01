// Intervals between submitted animation frames during playback. Do not mix
// in paused time, seeking, or the time it took to construct the stadium.
export function frameReport(intervals) {
  const count=intervals.length;
  if(!count) return null;
  const ordered=intervals.slice().sort((a,b)=>a-b);
  return {
    frames:count,
    fps:1000*count/intervals.reduce((sum,d)=>sum+d,0),
    p95:ordered[Math.ceil(count*.95)-1],
    worst:ordered[count-1],
    long:ordered.filter(ms=>ms>25).length,
  };
}

export function meter(canvas,button,output,backend,cameras) {
  const intervals=[];
  const lenses=new Map();
  let refreshed=-Infinity;
  function show() {
    const report=frameReport(intervals);
    const fps=report ? report.fps.toFixed(1)+' fps' : 'FPS';
    button.textContent=fps;
    if(output.hidden) return;
    const breakdown=[];
    for(const [key,intervals] of lenses){
      const values=frameReport(intervals);
      breakdown.push(cameras.get(key)+'   '+values.fps.toFixed(1)+' fps');
    }
    output.textContent=[
      backend+'  ·  '+canvas.width+' × '+canvas.height,
      report ? fps+'  ·  P95 '+report.p95.toFixed(1)+' ms' : 'Spela för att mäta bildflödet',
      report ? 'Över 25 ms  '+report.long+' / '+report.frames : '',
      ...breakdown,
    ].filter(Boolean).join('\n');
  }
  button.onclick=()=>{
    output.hidden=!output.hidden;
    button.setAttribute('aria-pressed',String(!output.hidden));
    show();
  };
  show();
  return {
    reset(){intervals.length=0;lenses.clear();refreshed=-Infinity;show()},
    sample(ms,now,final,key){
      if(ms>0) {
        intervals.push(ms);
        if(!lenses.has(key)) lenses.set(key,[]);
        lenses.get(key).push(ms);
      }
      if(final || now-refreshed>=500){show();refreshed=now}
    },
    show,
  };
}
