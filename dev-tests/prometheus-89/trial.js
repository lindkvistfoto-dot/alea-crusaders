import {mageFrame,flameFrame} from '../../features/map/prometheus/magic-events.js';
import {evalinFrame} from '../../features/map/prometheus/evalin-events.js';
import {SPEED} from '../../features/map/prometheus/life.js';

// Isolated cast, on the eight cells of Bystrid 05. No campaign or combat
// objects enter this module. The 3 s loops have independent phase offsets.
export const duration=60000,warmup=2000;
// Start the minute on the first frame accepted by the meter after warm-up.
// A stalled warm-up must never shorten the scored interval.
export function advance(run,now){
  run.start??=now;
  run.elapsed=now-run.start;
  if(run.elapsed>=warmup)run.steadyAt??=now;
  return run.steadyAt==null?run.elapsed:warmup+now-run.steadyAt;
}
export const modes={
  film:[3840,1945],
  square:[1888,1888],
  desktop:[1920,972],
  small:[960,486]
};
export const radius=27, center=[249,427];
export const names=['astrid','lyra','evalin','fire'];
const starts=[[-3,1.5],[1,-1.5],[-2,-1.5],[0,1.5]];
export const positions=starts.flatMap(([column,row],i)=>[0,1].map(side=>({
  id:names[i]+(side?'-guard':''),model:side?'guard':names[i],
  x:center[0]+radius*Math.sqrt(3)*(column+side+.5),y:center[1]+radius*row,r:radius,
  angle:side?-Math.PI/2:Math.PI/2
})));
const phases=[0,-.17,.54,-.265];
const contact=[1.343/SPEED,2.88/2.06,1.21/2.58*1.56,1.36];
export function poses(ms){
  const seconds=ms/1000;
  return positions.map((point,index)=>{
    const i=index>>1,hero=!(index%2),u=((seconds+phases[i])%3+3)%3;
    const t=i===0?u*SPEED:u<contact[i]?u*1.343/contact[i]:
      1.343+(u-contact[i])*(3.14-1.343)/(3-contact[i]);
    const p={...point,t,beat:1.343,kind:'hit',target:!hero,incoming:false,
      life:{time:seconds+i},kit:'right-dual'};
    if(!hero&&i===0)p.dx=-.12*radius*Math.sin(Math.PI*Math.min(1,t/2.7))**2;
    if(point.model==='lyra'){
      p.data=mageFrame(u*1000,0,null,{clip:'fire',success:true,start:0});
      p.data.angle=point.angle;
    }
    if(point.model==='evalin'){
      p.data=evalinFrame(u*1000,0,{clip:1,start:0,end:1560,angle:0},{armed:true,mirror:false});
    }
    if(point.model==='fire'){
      p.scale=1;
      p.data=flameFrame(u*1000,0,{start:0,end:3000,clip:3});
    }
    return p;
  });
}

export function scoreSummary(score){
  if(!score?.interval)return 'För få bilder efter uppvärmning för att mäta bildflytet.';
  const {fps,interval,over50}=score;
  const fmt=n=>n.toLocaleString('sv-SE',{maximumFractionDigits:2});
  return 'Efter uppvärmning · '+fmt(fps)+' bilder/s · P95 '+fmt(interval.p95)+' ms · '+
    over50+' av '+fmt(interval.count)+' intervall över 50 ms ('+fmt(100*over50/interval.count)+' %) · '+
    'Längsta intervall '+fmt(interval.max)+' ms.';
}

// Never credit an incomplete cast, hidden tab, partial sample or software
// rendering with passing the hardware test. Intervals include skipped ticks.
export function verdict(row,elapsed,complete){
  if(!complete||elapsed<warmup+duration)return 'Avbrutet prov';
  if(row?.software)return 'Mjukvarurendering · inget hårdvaruresultat';
  const m=row?.steady;
  if(row?.actors!==8||row.drawn!==8||!m?.interval||m.interval.count<60||!(m.fps>0)||
    1000*m.interval.count/m.fps<duration-1)return 'Otillräckligt mätunderlag';
  return m.fps>=57&&m.interval.p95<=18.5&&m.over50<=.01*m.interval.count
    ?'Bildflytet klarade gränserna i Labb 05':'Bildflytet låg utanför gränserna i Labb 05';
}
