import {plan174,splitPlantsPlan} from './plan174.js';

const main=r=>r.pairs??r.map;
const stable=(first,last)=>first>0&&Math.abs(last/first-1)<=.1;
const change=(v,a,c)=>v-(a+c)/2;
function ready(r){
  return r&&!r.error&&r.hardware&&!r.invalid&&!r.limited&&!r.incomplete&&r.verdict!=='pending'&&
    r.elapsed>=r.config.seconds*1000&&r.config.seconds>=20&&
    (r.dual?[r.map,r.lens,r.pairs]:[r.map]).every(m=>m?.frames>0&&m.answers===m.frames&&m.fps>0);
}
function sameScene(a,r){
  return a.adapter===r.adapter&&a.config.profile===r.config.profile&&
    a.config.seconds===r.config.seconds&&a.config.lens===r.config.lens&&
    r.dimensions?.[0]===(r.rasterEdge||1014)+' × '+(r.rasterEdge||1014)&&
    (!r.dual||r.dimensions[1]===a.dimensions[1]);
}
function compare(a,b,c){
  const {part,key,id,title}=b;
  const line={part,key,id,title,before:a?.id,after:c?.id};
  const skip=reason=>({...line,reason});
  if(!a||!c)return skip('Kontroll saknas');
  if(![a,b,c].every(ready))return skip('Ofullständigt prov eller funktionstest');
  if(![a,b,c].every(r=>sameScene(a,r)))return skip('Ändrad konfiguration');
  if('CDFGJ'.includes(part)&&!b.experiment?.applied)return skip('Ändringen kunde inte verifieras');
  if(part==='B'){
    const matches=r=>a.proof?.valid&&r.proof?.valid&&r.proof.samples.every((p,i)=>{
      const q=a.proof.samples[i];
      return p.triangles>0&&p.triangles===q?.triangles&&p.sun===q.sun;
    });
    if(!matches(b)||!matches(c))return skip('Figurdetaljer eller skuggor ej verifierade');
  }
  const [x,y,z]=[a,b,c].map(r=>part==='A'?r.map:main(r));
  const gpu=[x,y,z].every(v=>v.gpu?.count>=6&&v.gpu.median>0);
  if(!stable(x.fps,z.fps)||gpu&&!stable(x.gpu.median,z.gpu.median))
    return skip('Referenserna skiljer mer än 10 %');
  const images=b.proof?.baseId===a.id&&c.proof?.baseId===a.id&&b.proof?.identical!=null&&c.proof?.identical!=null
    ?b.proof.identical&&c.proof.identical:null;
  return {...line,images,fps:change(y.fps,x.fps,z.fps),
    gpu:gpu?change(y.gpu.median,x.gpu.median,z.gpu.median):null,
    p95:change(y.p95,x.p95,z.p95),latency:change(y.latency.p95,x.latency.p95,z.latency.p95)};
}
export function analyze174(rows,options={}){
  if(options.study==='splitPlants')return analyzeSplit(rows,options);
  const expected=plan174(options);
  const complete=rows.length===expected.length&&rows.every((r,i)=>{
    const t=expected[i];
    return !r.error&&t.id===r.id&&t.part===r.part&&t.key===r.key&&t.dual===r.dual&&
      JSON.stringify(t.config)===JSON.stringify(r.config);
  });
  const changes=[];
  for(const [i,b] of rows.entries()){
    if(b.key==='reference')continue;
    const ref=r=>r.part===b.part&&r.key==='reference';
    changes.push(compare(rows.slice(0,i).findLast(ref),b,rows.slice(i+1).find(ref)));
  }
  // These are alternative omissions, never additive shares of total work.
  const bottlenecks=changes.filter(d=>'CDE'.includes(d.part)&&d.gpu<0)
    .sort((a,b)=>a.gpu-b.gpu);
  const run=rows.filter(r=>r.part==='I');
  let endurance;
  if(run.length===3&&run.every(r=>ready(r)&&sameScene(run[0],r))){
    const [a,,c]=run.map(main);
    endurance={fps:c.fps-a.fps,percent:100*(c.fps/a.fps-1),
      p95:c.p95-a.p95,gpu:c.gpu&&a.gpu?c.gpu.median-a.gpu.median:null};
  }
  const j=changes.find(d=>d.part==='J');
  const candidate=rows.find(r=>r.part==='J'&&r.key==='candidate');
  const verified=!!(complete&&!options.short&&j?.images&&candidate?.verdict==='within'&&
    candidate.elapsed>=60000&&candidate.dual&&candidate.pairs?.frames>0);
  return {version:174,options,expected:expected.length,complete,verified,changes,bottlenecks,endurance,rows};
}

function removed(layer,stream,incomplete=0){
  // The lens may draw its principals while a background actor is loading.
  // That draw must also be masked, but never counts as a complete picture.
  return layer?.applied&&layer.hidden>0&&stream?.frames>0&&
    layer.measuredFrames>=stream.frames&&layer.measuredFrames<=stream.frames+incomplete&&
    layer.measuredAppliedFrames===layer.measuredFrames;
}
function samePoses(a,r){
  return a.proof?.valid&&r.proof?.valid&&a.proof.samples.length===6&&r.proof.samples.length===6&&
    r.proof.samples.every((p,i)=>{
      const q=a.proof.samples[i];
      return p.camera===q.camera&&p.t===q.t&&p.width===q.width&&p.height===q.height&&
        p.triangles>0&&p.triangles===q.triangles&&p.sun>0&&p.sun===q.sun;
    });
}
function analyzeSplit(rows,options){
  const plan=splitPlantsPlan();
  const complete=rows.length===plan.length&&rows.every((r,i)=>{
    const t=plan[i];
    return !r.error&&r.id===t.id&&r.study===t.study&&r.key===t.key&&r.queue===t.queue&&r.dual&&
      r.config?.profile==='real3d'&&r.config.lens==='real3d'&&r.config.size==='1014'&&r.config.seconds===60;
  });
  const [a,b,c]=rows;
  const split=complete&&rows.every(r=>r.sharedDevice===false&&r.sharedBudget===false);
  const masked=!!(removed(b?.experiment,b?.map,b?.incomplete)&&removed(b?.lensExperiment,b?.lens,b?.incomplete));
  const summary={version:174,study:'splitPlants',options,expected:3,complete,split,masked,verified:false,rows};
  const skip=reason=>({...summary,reason});
  if(!complete)return skip('Serien är ofullständig.');
  if(!split)return skip('Separata WebGPU-enheter kunde inte verifieras.');
  if(!masked)return skip('Växtlagren kunde inte verifieras i båda vyerna under hela mätningen.');
  if(rows.some(r=>!r.hardware||r.functional))return skip('Mjukvarurendering · endast funktionstest.');
  if(!rows.every(r=>ready(r)&&r.pairs.frames===r.map.frames&&r.pairs.frames===r.lens.frames))
    return skip('Ofullständiga bildpar, kökvitton eller mättider.');
  if(!rows.every(r=>sameScene(a,r)&&r.lensAdapter===a.lensAdapter&&samePoses(a,r))||
     a.experiment||a.lensExperiment||c.experiment||c.lensExperiment)
    return skip('Bildprov saknas eller kamerornas innehåll, detaljnivå eller skuggstorlek ändrades.');
  const delta=compare(a,b,c);
  if(delta.reason)return skip(delta.reason);
  // The missing foliage intentionally changes pixels. This is a timing
  // verdict for the diagnostic scene only, never full-quality approval.
  return {...summary,referenceFps:(a.pairs.fps+c.pairs.fps)/2,delta,
    withinTarget:b.verdict==='within'};
}
