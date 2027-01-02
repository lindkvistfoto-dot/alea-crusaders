// The lab counts submitted frames and queue receipts. Neither is proof
// of scan-out. All clocks are in this page's performance time origin.
import {period} from './plan.js';
const mark=()=>performance.now();

// Keep exact ranks for this finite run. A live read never sorts a frame
// history or commits its provisional trailing gap to the distribution.
function series(){
  const values=[];
  let over50=0,short=0;
  function index(ms){
    let lo=0,hi=values.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(values[mid]<ms)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  function add(ms){
    if(!(Number.isFinite(ms)&&ms>=0))return;
    values.splice(index(ms),0,ms);
    if(ms>50)over50++;else if(ms>=25)short++;
  }
  function read(tail=0){
    const count=values.length+Number(tail>0);
    if(!count)return null;
    const at=tail>0?index(tail):count;
    function rank(p){
      const i=Math.ceil(count*p)-1;
      return i===at?tail:values[i-Number(i>at)];
    }
    return {count,median:rank(.5),p95:rank(.95),p99:rank(.99),max:rank(1),
      over50:over50+Number(tail>50),short:short+Number(tail>=25&&tail<=50)};
  }
  return {add,read};
}

function stream(start){
  const gap=series(),cpu=series(),response=series(),latency=series();
  const gpu=series(),sun=series(),fire=series();
  let last=start,frames=0,answers=0;
  return {
    gpu,sun,fire,
    submit(now,ms){
      if(now>last)gap.add(now-last);
      last=now;frames++;cpu.add(ms);
    },
    answer(now,began,done){
      answers++;response.add(done-began);latency.add(done-now);
    },
    read(end,planned){
      const intervals=gap.read(end-last);
      return {frames,answers,missed:planned-frames,fps:end>start?1000*frames/(end-start):0,
        p95:intervals?.p95??null,p99:intervals?.p99??null,max:intervals?.max??null,
        over50:intervals?.over50??0,short:intervals?.short??0,
        cpu:cpu.read(),response:response.read(),latency:latency.read(),
        gpu:gpu.read(),sun:sun.read(),fire:fire.read()};
    }
  };
}

export function within(row){
  return row.frames>=360&&!row.missed&&row.answers===row.frames&&row.fps>=59.5&&
    row.p95<=18.5&&row.p99<=25&&!row.over50&&row.response?.count===row.frames&&
    row.latency?.count===row.frames&&row.response.p95<=11&&!row.response.over50&&row.latency.p95<=period;
}

export function createMeter({start,duration,dual,hardware}){
  if(!Number.isFinite(start)||!Number.isFinite(duration)||duration<=0)throw Error('Ogiltigt mätfönster');
  const map=stream(start),lens=dual?stream(start):null,pairs=dual?stream(start):null;
  const drains=new Set(),token={};
  let scheduled=0,pulses=0,blocked=0,outstanding=0,last=-Infinity;
  let end,finishing,settled=false,wake,invalid=false,limited=false,physical=hardware===true;
  function pulse(now,slots=1){
    if(end!=null||!(Number.isFinite(now)&&now>=start&&now>last&&Number.isSafeInteger(slots)&&slots>=1))
      throw Error('Ogiltig eller upprepad bildpuls');
    last=now;scheduled+=slots;pulses++;
    // One closure owns each pulse. Camera order and callback order can
    // differ. A missing view cannot borrow another pulse's submission.
    const active=[];
    let stalled=false;
    function sample(second=false){
      const i=second?1:0,row=second?lens:map;
      if(!row||end!=null||now!==last)throw Error('Inaktiv kameravy');
      if(active[i])return active[i].sample;
      const frame=active[i]={begin:mark()};
      function gpu(ms,key){
        if(settled||!frame.accepted||frame[key]!=null||!(ms>0&&Number.isFinite(ms)))return;
        frame[key]=ms;row[key].add(ms);
        // Sum only measured work on this exact pair, never a sum of
        // percentiles, a zero for missing data, or end-to-end latency.
        const other=active[1-i]?.[key];
        if(other!=null)pairs[key].add(ms+other);
      }
      function onComplete(done=mark()){
        if(settled||!frame.accepted||frame.done!=null)return;
        frame.done=done;
        if(!Number.isFinite(done)||done<frame.submitted||done<now)invalid=true;
        row.answer(now,frame.begin,done);
        const other=active[1-i];
        if(other?.done!=null)pairs.answer(now,Math.min(frame.begin,other.begin),Math.max(done,other.done));
        if(!--outstanding)wake?.();
      }
      return frame.sample={token,now,phase:second?'lens':'map',mark,onComplete,
        receiveGPU:ms=>gpu(ms,'gpu'),
        receiveShadowGPU(ms,layer){if(layer===0)gpu(ms,'sun');else if(layer===1)gpu(ms,'fire');}};
    }
    function accepted(second=false){
      const i=second?1:0,frame=active[i],other=active[1-i];
      if(!frame||frame.accepted||end!=null||now!==last)return;
      const s=frame.sample;
      frame.accepted=true;outstanding++;
      const submitted=frame.submitted=s.submittedAt??mark();
      if(!Number.isFinite(submitted)||submitted<frame.begin)invalid=true;
      if(s.software||s.backend&&s.backend!=='WebGPU'||s.method?.startsWith('WebGL'))physical=false;
      if(s.constrained||s.backdrop==='pending'||s.backdrop==='fallback')limited=true;
      if(typeof s.drain==='function')drains.add(s.drain);
      (second?lens:map).submit(now,submitted-frame.begin);
      if(other?.accepted)pairs.submit(now,Math.max(submitted,other.submitted)-Math.min(frame.begin,other.begin));
    }
    return {sample,accepted,blocked(){
      if(!stalled&&end==null&&now===last){stalled=true;blocked++;}
    }};
  }
  function read(now){
    const stop=end??now,elapsed=Math.max(0,stop-start);
    const planned=Math.max(scheduled,Math.floor(elapsed/period+1e-8));
    const a=map.read(stop,planned),b=lens?.read(stop,planned)??null,p=pairs?.read(stop,planned)??null;
    let verdict='measuring';
    if(settled){
      if(!physical||invalid||elapsed<60000||elapsed<duration||!dual)verdict='insufficient';
      else if(outstanding)verdict='pending';
      else if(!limited&&!blocked&&planned<=Math.ceil(elapsed/period)+1&&[a,b,p].every(within))verdict='within';
      else verdict='miss';
    }
    return {elapsed,planned,blocked,missedPulses:planned-pulses,hardware:physical,invalid,limited,verdict,map:a,lens:b,pairs:p};
  }
  function finish(now){
    if(finishing)return finishing;
    if(!Number.isFinite(now)||now<start||now<last)throw Error('Ogiltig sluttid');
    end=now;
    finishing=(async()=>{
      const receipts=outstanding?new Promise(resolve=>{wake=resolve;}):null;
      const queries=Promise.all([...drains].map(async drain=>{try{await drain();}catch{if(!settled)invalid=true;}}));
      let timer;
      const timeout=new Promise(resolve=>{timer=setTimeout(()=>{if(!outstanding)invalid=true;resolve();},300);});
      await Promise.race([Promise.all([receipts,queries]),timeout]);
      clearTimeout(timer);
      settled=true;wake=undefined;drains.clear();
      return read(now);
    })();
    return finishing;
  }
  return {pulse,read,finish};
}
