// One local, opt-in measurement. No actor, row, session or campaign data.
const LIMIT=300;
function series(){
  const values=new Float64Array(LIMIT);
  let count=0;
  return {
    add(ms){
      if(Number.isFinite(ms)&&ms>=0)values[count++%LIMIT]=ms;
    },
    read(){
      if(!count)return null;
      const v=values.slice(0,Math.min(count,LIMIT)).sort();
      const rank=k=>v[Math.ceil(v.length*k)-1];
      return {count,samples:v.length,median:rank(.5),p95:rank(.95),max:v[v.length-1]};
    }
  };
}

export function frameMeter(){
  let generation=0,active=false,stats,duel,previous,raf,late=0,webglLate=0,gpu,presentation;
  function reset(){
    stats={};presentation={gpu:0,cpu:0};
    for(const key of ['raf','interval','cpu','roundTrip','put','webglWorker','webglTrip','webglInterval','gpu']){
      stats[key]=series();
    }
    late=webglLate=0;gpu='none';duel=previous=raf=undefined;
  }
  reset();
  function separate(id){
    if(duel!==id){duel=id;previous=raf=undefined;}
  }
  function snapshot(){
    const out={active,late,webglLate,gpuStatus:gpu,limit:LIMIT,duel:{...presentation}};
    for(const key in stats)out[key]=stats[key].read();
    return out;
  }
  return {
    start(){reset();active=true;generation++;},
    stop(){active=false;return snapshot();},
    snapshot,
    get token(){return active?generation:0;},
    // Do not join the last frame of one strike to the first of the next.
    interrupt(){previous=raf=undefined;if(active)generation++;},
    tick(id,now){
      if(!active)return;
      separate(id);
      if(raf!==undefined)stats.raf.add(now-raf);
      raf=now;
    },
    pair(token,id,now,fps,render,elapsed,put,backend,width){
      if(!active||token!==generation)return;
      separate(id);
      if(backend){
        presentation[backend==='CPU'?'cpu':'gpu']++;
        presentation.last=backend;
        presentation.width=width;
      }
      stats.cpu.add(render);stats.roundTrip.add(elapsed);stats.put.add(put);
      if(previous!==undefined){
        const dt=now-previous;
        stats.interval.add(dt);
        if(dt>1500/fps)late++;
      }
      previous=now;
    },
    webgl(token,worker,elapsed,timing,interval,fps){
      if(!active||token!==generation)return;
      if(Number.isFinite(interval)&&interval>0&&fps>0){
        stats.webglInterval.add(interval);
        if(interval>1500/fps)webglLate++;
      }
      stats.webglWorker.add(worker);stats.webglTrip.add(elapsed);
      if(timing?.ms>=0 && Number.isFinite(timing.ms)){
        stats.gpu.add(timing.ms);gpu='measured';
      }else if(gpu!=='measured'){
        gpu=timing?.supported?'pending':'unavailable';
      }
    }
  };
}
