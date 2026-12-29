import {timing,percentile} from '../prometheus-158/metrics.js';

export const names={
  empty:'Tom 3D-scen',ref:'MAX · ordinarie spel',one:'En bild i kön',three:'Tre bilder i kön',
  bare:'Utan figurskydd',meter:'Bildmätning utan figuravläsning',read:'Bildmätning med figuravläsning',
  terrain:'Dold terräng',sun:'Utan solskugga',post:'Utan eftereffekter',flat:'Enklare kroppsmaterial',
  astrid:'Utan Astrids modell',lyra:'Utan Lyras modell',evalin:'Utan Evalins modell',
  strands:'Färre hårsegment',plumes:'Lättare fjäderdräkt',combo:'Båda modellproven',
  again:'MAX · kontroll'
};
export function plan(group,backend){
  const gpu=backend==='webgpu';
  const pipeline=gpu?['one','three','bare','meter','read']:['meter'];
  const scene=['terrain','sun','post','flat'];
  const models=['astrid','lyra','evalin','strands','plumes','combo'];
  const cases={quick:[],queue:pipeline,passes:scene,models,all:[...pipeline,...scene,...models]};
  if(!Object.hasOwn(cases,group))throw Error('Okänd provserie');
  return ['empty','ref',...cases[group],'again'];
}
export function config(key){
  return {key,depth:key==='one'?1:key==='three'?3:2,skipGuard:key==='bare'||key==='empty',
    measured:key==='read'||key==='meter',read:key==='read'};
}
export function stats(stamps,cpu,ends,latencies,blocked){
  if(!stamps.every(Number.isFinite)||cpu.length!==stamps.length)throw Error('Ofullständig mätserie');
  const sent=timing(stamps);
  const completed=ends.length>0;
  if(completed&&([ends,latencies].some(a=>a.length!==stamps.length||!Array.from(a).every(Number.isFinite))||
    ends.some((t,i)=>i&&t<ends[i-1])))throw Error('Ofullständig kvittens');
  const done=completed?timing(ends):null;
  const fps=done?.fps??sent.fps;
  return {fps,submitted:sent.fps,blocked,cpu:percentile(cpu,.5),cpu95:percentile(cpu),
    latency:percentile(latencies,.5),latency95:percentile(latencies),maxLatency:latencies.length?Math.max(...latencies):null,
    p95:(done??sent).p95,long:(done??sent).long,max:(done??sent).max};
}
export function review(rows){
  const base=rows.find(r=>r.key==='ref'),last=rows.find(r=>r.key==='again');
  if(!base||!last||rows.some(r=>r.software||!r.adapter||r.frames<120||r.fps<=0))return 'Endast funktionsprov eller ofullständig serie';
  const read=rows.find(r=>r.key==='read');
  if(read&&(!read.coverage?.samples||read.coverage.held||read.coverage.rows.some(r=>r.empty)))
    return 'Kontrollera figurtäckningen före jämförelse.';
  const drift=Math.abs(last.fps/base.fps-1);
  if(drift>.1)return 'Referensen varierade mer än 10 %. Kör en kortare delserie.';
  if(last.delta>0)return 'Kontrollbilden ändrades. Bekräfta resultatet med samma stillastående vy.';
  const reference=Math.max(base.fps,last.fps);
  const candidates=rows.filter(r=>!['empty','ref','again','meter','read'].includes(r.key)&&r.fps>reference*1.05&&
    r.p95<=Math.max(base.p95,last.p95)).sort((a,b)=>b.fps-a.fps);
  const meter=rows.find(r=>r.key==='meter');
  const overhead=[];
  const low=Math.min(base.fps,last.fps);
  if(meter&&meter.fps<low*.95)overhead.push('Bildmätning gav '+Math.round(100*(1-meter.fps/low))+' % lägre bildtakt än den långsammare kontrollen.');
  if(read&&meter&&read.fps<meter.fps*.95)overhead.push('Med figuravläsning sjönk bildtakten jämfört med enbart mätning ('+Math.round(100*(1-read.fps/meter.fps))+' %).');
  const gain=candidates.length?'Störst uppmätt ökning mot båda referenserna · '+names[candidates[0].key]+
    ' (+'+Math.round(100*(candidates[0].fps/reference-1))+' %). Bekräfta i en ny körning.':
    'Ingen variant gav över 5 % högre bildtakt än båda referenserna med stabil P95.';
  return [...overhead,gain].join(' ');
}
