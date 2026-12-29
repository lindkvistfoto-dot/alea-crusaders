import {assess,label} from './trial.js';

export const diagnosticNames={
  reference:'Referens',noShadows:'Utan solskuggor',noLighting:'Utan scenljus',
  noEffects:'Utan bildeffekter',noInlays:'Markdekor i SVG',flat:'Utan 3D-terräng',repeat:'Referens igen'
};

export function mobileSeries(){
  return ['before','mobile','after'].map(variant=>({
    variant,pitch:80,lens:'off',terrain:'3d',quality:'max3d',camera:'map'
  }));
}
const mobileNames={before:'Mobil 154',mobile:'Mobil 155',after:'Mobil 154 igen'};
export const variantName=key=>mobileNames[key]??diagnosticNames[key];

// Alternate the order so warming up the device does not always penalise MAX.
export function orbitSeries(){
  return [35,60,80].flatMap((pitch,i)=>
    (i%2?['max3d','real3d','off']:['off','real3d','max3d']).map(lens=>
      ({pitch,lens,terrain:'3d',quality:'real3d'})));
}
export function diagnostics({terrain,quality,lens}){
  return Object.keys(diagnosticNames).map(variant=>({
    terrain:variant==='flat'?'2d':terrain,quality,lens,variant
  }));
}

// The historic verdict only covers the board. A healthy map must never
// mask a stalled lens or a near-empty secondary measurement.
export function verdict(report,run){
  if(run.camera==='map'&&report.scene[0]?.camera!=='map')return 'Fel kartkamera';
  const first=assess(report,run);
  if(run.camera==='map'&&first==='Inom testgränserna'){
    // The entire group stays inside this orbit. Avoid a green verdict
    // when a device did not check every actor, even if frames arrived fast.
    const coverage=report.coverage;
    if(!coverage?.samples||coverage.rows.length!==run.actors||
       coverage.rows.some(r=>r.samples!==coverage.samples))return 'Ofullständig figurkontroll';
    if(coverage.held||coverage.rows.some(r=>r.empty))return 'Kontrollera figurtäckningen';
  }
  if(!run.dual||!['Inom testgränserna','Inom BAS-målet','Utanför testgränserna'].includes(first))return first;
  const motion=report.camera2?.motion;
  if(!motion?.interval||!(motion.fps>0)||motion.interval.count<60||
     motion.interval.count*1000/motion.fps<run.duration*.95)return 'För kort mätserie i Kamera 2';
  const smooth=motion.over50<=.01*motion.interval.count;
  if(!smooth||motion.fps<28.5||motion.interval.p95>37)return 'Utanför testgränserna';
  if(motion.fps>=57&&motion.interval.p95<=18.5)return first;
  return run.lens==='base3d'&&first!=='Utanför testgränserna'?'Inom BAS-målet':'Utanför testgränserna';
}

const round=x=>Math.round(x*100)/100;
const fixed=(x,unit='')=>Number.isFinite(x)?String(round(x)).replace('.',',')+unit:'–';
const budget=1000/60;
// A margin is relative to one camera's 60 Hz frame budget, not an
// estimate of free device capacity. A shared queue may overlap work.
export function marginLabel(ms){
  if(!Number.isFinite(ms))return 'För få prov';
  if(ms<0)return 'Över budget';
  return ms<2?'Liten':ms<4?'Måttlig':'God';
}
export function cameraStats(row,secondary=false){
  if(!row)return null;
  const cadence=secondary?row.motion:row;
  const triangles=secondary?Math.max(...(row.profiles||[]).map(r=>r.peakTriangles||0)):row.triangles;
  const spare=series=>series?.count>=10&&Number.isFinite(series.p95)?round(budget-series.p95):null;
  return {
    fps:cadence?.fps??null,p95:cadence?.interval?.p95??null,over50:cadence?.over50??null,
    width:row.width,height:row.height,triangles:triangles>0?triangles:null,
    gpuMarginLabel:marginLabel(spare(row.gpu)),
    cpuMedian:row.cpu?.median??null,cpuP95:row.cpu?.p95??null,cpuMargin:spare(row.cpu),
    gpuSamples:row.gpu?.count||0,gpuMedian:row.gpu?.median??null,gpuP95:row.gpu?.p95??null,gpuMargin:spare(row.gpu)
  };
}

export function describeStats(name,stats){
  if(!stats)return name+' av';
  return name+' '+stats.width+' × '+stats.height+' px · '+fixed(stats.fps,' fps')+' · P95 '+fixed(stats.p95,' ms')+
    ' · CPU P95 '+fixed(stats.cpuP95,' ms')+' · GPU P95 '+fixed(stats.gpuP95,' ms')+
    ' ('+stats.gpuSamples+' prov) · marginal CPU / GPU '+fixed(stats.cpuMargin)+' / '+fixed(stats.gpuMargin)+' ms'+
    ' · GPU-marginal '+stats.gpuMarginLabel+
    (stats.triangles?' · '+fixed(stats.triangles)+(name==='K2'?' figurtrianglar som mest':' figurtrianglar i sista bilden'):'');
}

export function compareReference(row,ref){
  if(!ref||!row.variant||row===ref)return;
  const valid=r=>['Inom testgränserna','Inom BAS-målet','Utanför testgränserna'].includes(r.assessment);
  if(!valid(ref)||!valid(row)||ref.pitch!==row.pitch||ref.zoom!==row.zoom||ref.queue!==row.queue||
      ref.quality!==row.quality||ref.lens!==row.lens||ref.paired!==row.paired||
      ref.report.scene[0].backend!==row.report.scene[0].backend)return;
  const lines=[];
  for(const key of ['k1','k2']){
    const a=ref[key],b=row[key];
    if(!a||!b||a.width!==b.width||a.height!==b.height)continue;
    const gpu=a.gpuSamples>=10&&b.gpuSamples>=10?b.gpuMedian-a.gpuMedian:null;
    const cpu=Number.isFinite(a.cpuMedian)&&Number.isFinite(b.cpuMedian)?b.cpuMedian-a.cpuMedian:null;
    const delta=ms=>(ms>0?'+':'')+fixed(ms,' ms');
    lines.push(key.toUpperCase()+' CPU '+delta(cpu)+' och GPU '+delta(gpu));
  }
  if(lines.length)return 'Ändring av mediantid mot varv 1 · '+lines.join(' · ');
}

export function compactReport(session,results){
  const lines=['PROMETHEUS '+(session.plan==='mobile'?'155':'154')+' · '+results.length+' / '+session.list.length+' varv · '+session.width+' × '+session.height+
    ' CSS-px · DPR '+fixed(session.dpr)+' · '+(session.adapter||'Grafikadapter okänd')];
  for(const r of results){
    lines.push('',r.index+'. '+[variantName(r.variant),r.model||label(r.terrain),label(r.quality),label(r.lens),
      r.pitch+'°',r.zoom?fixed(r.zoom*100,' %'):'',fixed(r.duration/1000,' s'),r.queue,
      r.report.scene[0]?.backend,r.dual?(r.paired?'delad enhet':'separata enheter'):'',
      'Bildpulser '+fixed(r.pulses,'/s'),r.assessment].filter(Boolean).join(' · '),
      describeStats('K1',r.k1),describeStats('K2',r.k2));
    if(session.plan==='mobile'){
      const main=r.report.scene[0],coverage=r.report.coverage;
      lines.push('Karta · '+(main?.actors??'–')+' figurer · solskugga '+(main?.sunSize||'–')+' px · '+
        (coverage?'Kontrollerade bilder '+coverage.samples+' · figurer '+coverage.rows.length+' · tomma figurprov '+
          coverage.rows.reduce((sum,row)=>sum+row.empty,0)+' · återanvända bilder '+coverage.held:'Figurkontroll saknas'));
    }
    const delta=compareReference(r,results[0]);
    if(delta)lines.push(delta);
  }
  lines.push('Marginal per kamera vid 60 fps är 16,67 ms minus P95. Liten under 2 ms, måttlig 2–4 ms, god från 4 ms. Tider kan överlappa.');
  return lines.join('\n');
}
