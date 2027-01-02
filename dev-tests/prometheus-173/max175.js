import {poses} from './proof174.js';

// Keep the original framing and detail selection throughout. First vary
// only the map, then the lens at 1888, then both at their largest size.
// The last pass repeats the first with a newly constructed renderer.
const sizes=[[1014,706,528],[1440,706,528],[1888,706,528],[2560,706,528],
  [1888,883,660],[1888,1059,792],[1888,1412,1056],[2560,1412,1056],[1014,706,528]];
export function plan175({short=false}={}){
  return sizes.map(([edge,width,height],id)=>({
    id,study:'maxPair',part:'R',key:id===0||id===sizes.length-1?'reference':'resolution',
    title:edge+' × '+edge+' + '+width+' × '+height+(id===sizes.length-1?' · kontroll':''),
    dual:true,queue:'overlap',rasters:{map:[edge,edge],lens:[width,height]},
    firstSeconds:short?0:20,
    config:{profile:'max3d',lens:'max3d',size:'1014',seconds:short?2:60,dual:true}
  }));
}

// No pixel equality claim across resolutions. Check both backing stores
// and compare submitted character detail & sun maps at identical moments.
function posesMatch(row,base,test){
  const samples=row.proof?.samples;
  return !!(row.proof?.valid&&samples?.length===6&&samples.every((s,i)=>{
    const view=i%2,ref=base?.proof?.samples?.[i];
    const [w,h]=view?test.rasters.lens:test.rasters.map;
    return s.camera===view+1&&s.t===poses[i>>1]&&s.width===w&&s.height===h&&
      s.triangles>0&&s.triangles===ref?.triangles&&s.sun>0&&s.sun===ref?.sun;
  }));
}
function completeRun(r,t){
  return r&&!r.error&&r.id===t.id&&r.study===t.study&&r.key===t.key&&r.dual&&
    r.queue===t.queue&&r.firstSeconds===t.firstSeconds&&r.config?.dual&&
    r.config.profile==='max3d'&&r.config.lens==='max3d'&&r.config.size==='1014'&&
    r.config.seconds===t.config.seconds&&['map','lens'].every((k,i)=>
      r.rasters?.[k]?.join(' × ')===t.rasters[k].join(' × ')&&r.dimensions?.[i]===t.rasters[k].join(' × '));
}
function timed(r,seconds){
  return r?.hardware===true&&r.elapsed>=seconds*1000&&!r.limited&&!r.invalid&&r.incomplete===0&&r.pairs?.frames>0&&
    [r.map,r.lens,r.pairs].every(s=>s?.frames>0&&s.frames===r.pairs.frames&&s.answers===s.frames&&s.fps>0);
}
function warning(row,base,test,short){
  if(!test||!completeRun(row,test))return row.error||'Fel profil eller bildstorlek';
  if(short)return 'Funktionstest';
  if(!row.hardware||row.functional)return 'Mjukvarurendering';
  if(!row.sharedDevice||!row.sharedBudget||row.adapter!==base.adapter)return 'WebGPU-konfigurationen ändrades';
  if(!timed(row,60)||!['miss','within'].includes(row.verdict))return 'Ofullständig mätning eller begränsad vy';
  if(!posesMatch(row,base,test))return 'Kontrollera figurdetaljer, bildstorlek och skuggor';
  return null;
}
export function gpuTime(s){
  return s?.gpu?.count>=6&&s.gpu.median>0?s.gpu.median:null;
}
export function analyze175(rows,options={}){
  const plan=plan175(options),base=rows[0],last=rows.at(-1);
  const complete=rows.length===plan.length&&rows.every((r,i)=>completeRun(r,plan[i]));
  const results=rows.map((r,i)=>{
    const reason=warning(r,base,plan[i],options.short);
    // The first loop deliberately exposes partial camera draws. Never use
    // them as a veto on the following independent, fully measured minute.
    const firstComplete=options.short?null:!!(timed(r.first,20)&&r.first.adapter===r.adapter&&
      r.dimensions?.every((size,i)=>size===r.first.dimensions?.[i]));
    return {id:r.id,reason,firstComplete,withinTarget:reason?null:r.verdict==='within'};
  });
  const result={version:175,study:'maxPair',options,expected:plan.length,complete,
    verified:false,results,rows};
  if(options.short)return {...result,reason:'Funktionstest utan prestandabedömning.'};
  if(!complete)return {...result,reason:'Ofullständig serie. Enskilda mätningar finns nedan.'};
  if(results.some(s=>s.reason))return {...result,reason:'Alla prov kunde inte jämföras. Se respektive mätning.'};
  const drift=(x,y)=>100*(y/x-1);
  const a=gpuTime(base.pairs),b=gpuTime(last.pairs);
  result.drift={fps:drift(base.pairs.fps,last.pairs.fps),gpu:a&&b?drift(a,b):null};
  if(Math.abs(result.drift.fps)>10.000001||Math.abs(result.drift.gpu)>10.000001)
    return {...result,reason:'Kontrollproven skiljer mer än 10 %. Undvik att rangordna upplösningarna.'};
  if(results.some(s=>!s.firstComplete))return {...result,reason:'Ofullständiga första varv redovisas separat. Bedöm varje mätminut i tabellen.'};
  result.verified=results.every(s=>s.withinTarget);
  return result;
}
