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
      canvas.dataset?.profile?.toUpperCase(),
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
    read:()=>frameReport(intervals),
    show,
  };
}

// Optional ?test=profiles. Keep progress out of the picture and avoid
// measuring camera or profile changes as part of the next 15-second run.
export function profileTrial({names,canvas,backend,play,read}) {
  const panel=document.createElement('output');
  panel.id='trial';
  panel.setAttribute('role','status');
  canvas.closest('#stage').append(panel);
  const completed=[];
  const listeners=new AbortController();
  const options={signal:listeners.signal,capture:true};
  let index=0;
  function show(){
    const next=names[index];
    panel.textContent=[
      'Kameraprov  ·  '+backend+'  ·  '+(next?(index+1)+'/'+names.length:'Klart'),
      ...completed,
      next?nameOf(next)+'  ·  mäter …':'',
      next?'Tryck för att avbryta provet':'Tryck för att stänga',
    ].filter(Boolean).join('\n');
  }
  function nameOf(key){
    return key==='compare'?'Jämför':key[0].toUpperCase()+key.slice(1);
  }
  function close(){
    listeners.abort();
    panel.remove();
  }
  for(const key of ['pointerdown','keydown','resize','visibilitychange']){
    window.addEventListener(key,close,options);
  }
  canvas.addEventListener('webglcontextlost',close,options);
  const run=()=>{play(names[index]);show()};
  run();
  return ()=>{
    if(listeners.signal.aborted || index>=names.length) return;
    const result=read();
    const values=result?result.fps.toFixed(1)+' fps · P95 '+result.p95.toFixed(1)+' ms':'För få bilder';
    completed.push(nameOf(names[index])+' · '+canvas.width+'×'+canvas.height+' · '+values);
    if(++index<names.length) run();
    else show();
  };
}
