import {plan177} from './plan177.js';
import {proof177,proof178,extra177} from './warm177.js';
import {within} from './meter.js';
import {gpuTime} from './max175.js';

const same=(a,b)=>a?.length===b?.length&&Array.isArray(b)&&b.every((v,i)=>a[i]===v);
const streams=r=>[r.map,r.lens,r.pairs];
const variants=['shadow','reuse','frustum'];
export const final177=t=>t.key==='endurance'||t.key==='target';
const by=(list,key)=>list.find(x=>x.key===key);

function configured(r,t){
  return !!t&&!r.error&&['id','part','key','dual','queue','study','prewarm','expanded','focus',
    'diagnosis','group','batch','pixels177','firstSeconds'].every(k=>r[k]===t[k])&&
    Object.entries(t.config).every(([k,v])=>v===r.config?.[k])&&
    ['map','lens'].every((k,i)=>same(r.rasters?.[k],t.rasters[k])&&r.dimensions?.[i]===t.rasters[k].join(' × '));
}
function timed(r,s){
  return r?.hardware===true&&r.invalid===false&&r.limited===false&&!r.functional&&r.incomplete===0&&
    Number.isFinite(r.elapsed)&&r.elapsed>=s*1000&&Number.isInteger(r.planned)&&r.planned>=60*s&&
    r.planned<=Math.ceil(r.elapsed*.06)+1&&streams(r).every(a=>a?.frames>0&&a.frames===a.answers&&
      a.frames===r.pairs?.frames&&a.frames+a.missed===r.planned&&a.missed>=0&&a.fps>0&&
      Math.abs(a.fps-1000*a.frames/r.elapsed)<.00001);
}
export function imageCheck177(proof,t,base){
  const samples=proof?.samples,ref=t.key==='reference';
  const poses=t.study==='hero178'?proof178:proof177;
  if(!proof?.valid||samples?.length!==2*poses.length||proof.normalized!=null)return 'Bildprov saknas';
  if(!ref&&(!base?.proof?.valid||base.key!=='reference'||proof.baseId!==base.id))return 'Bildreferens saknas';
  for(const [i,p] of samples.entries()){
    const k=i%2,[w,h]=k?t.rasters.lens:t.rasters.map;
    if(p?.camera!==k+1||p.t!==poses[i>>1]||p.width!==w||p.height!==h||
      p.sun!==(k?4096:2048)||!(p.triangles>0))return 'Fel vy, skugga eller figurantal';
    if(ref)continue;
    const d=p.delta;
    if(p.triangles!==base.proof.samples?.[i]?.triangles)return 'Ändrad figurgeometri';
    if(d?.total!==w*h||d.changed!==0||d.peak!==0||d.mae!==0)
      return 'Bildskillnad i K'+(k+1)+' vid '+p.t+' ms';
  }
  return !ref&&proof.identical!==true?'Bildlikhet ej bekräftad':null;
}
function applied(r,key){
  const s=r.experiments?.[key==='reuse'?'reuse':'terrain'];
  if(!s?.applied)return false;
  return key==='reuse'?s.rigidVertices>0&&s.colourCompiles>0&&s.shadowCompiles>0:
    key==='shadow'?s.shadowDraws>0:s.opaqueDraws>0;
}
function check(r,t,base){
  if(!configured(r,t))return r.error||'Fel profil, kö eller bildstorlek';
  if(r.sharedDevice!==true||r.sharedBudget!==false||base&&r.adapter!==base.adapter)
    return 'WebGPU-enhet eller kögräns avviker';
  if(!timed(r,t.config.seconds))return 'Ofullständig mätning eller begränsad vy';
  if(t.firstSeconds&&(!(r.first?.elapsed>=t.firstSeconds*1000)||r.first.adapter!==r.adapter||
      !same(r.first.dimensions,r.dimensions)))return 'Första varvet saknas';
  if(t.diagnosis)return r.diagnostic?.key!==t.key||!r.diagnostic.applied?'Ingen bekräftad isolering':null;
  if(r.warmTurn?.lyraReady!==true)return 'Lyras entré saknas';
  if(t.expanded){
    const poses=r.warmTurn.rehearsed;
    if(poses?.length!==extra177.length-1||!poses.every((p,i)=>p.t===extra177[i]&&p.ready&&
      p.principal===(p.t<5800?'evalin':p.t<9150?'astrid':p.t<13300?'d':'lyra')))
      return 'Alla övergångar kunde inte förberedas';
  }
  if(t.pixels177){
    const error=imageCheck177(r.proof,t,base);
    if(error)return error;
  }
  if(variants.includes(r.key)&&!applied(r,r.key))return 'Ingen bekräftad besparing i ritningen';
  if(r.diagnostic||r.experiments?.actors)return 'Diagnostik i kvalitetsprov';
  const expected=final177(t)?r.enabled:variants.includes(t.key)?[t.key]:[];
  const enabled=r.enabled;
  if(!same(enabled,expected)||!!r.experiments?.terrain!==enabled.some(k=>k==='shadow'||k==='frustum')||
    !!r.experiments?.reuse!==enabled.includes('reuse'))return 'Fel urval av optimeringar';
  return null;
}
function compare(a,b,c,read){
  const x=read(a),y=read(b),z=read(c);
  if(![x,y,z].every(v=>Number.isFinite(v)&&v>0))return null;
  return {change:y-(x+z)/2,drift:100*(z/x-1)};
}
const unstable=v=>v&&Math.abs(v.drift)>10.000001;
function changes(group,reason,probe){
  const [a,b,c]=group;
  if(group.some(r=>!r||reason.get(r)))return {reason:'Jämförbara prov saknas'};
  const fps=compare(a,b,c,r=>r.pairs.fps);
  function time(r){
    if(!probe)return gpuTime(r.lens);
    const gpu=r.diagnostic?.byProbe?.[b.key]?.gpu;
    return gpu?.count>=6?gpu.median:null;
  }
  const gpu=compare(a,b,c,time);
  if(unstable(fps)||unstable(gpu))return {reason:'Kontrollerna skiljer över 10 %'};
  if(!gpu)return {reason:'För få GPU-tider för jämförelse'};
  // A positive saving means the differential used less K2 GPU time.
  return {savedMs:-gpu.change,fps:fps.change,drift:gpu.drift};
}

// Decide once before I, solely from real, pixel-identical measurements.
// Avoid combining a variant that bought GPU time by stalling the pair.
export function options177(rows,short=false){
  const base=by(rows,'reference'),end=by(rows,'check'),plan=plan177({short});
  const reasons=new Map(rows.map(r=>[r,check(r,plan[r.id],base)]));
  const tests=variants.map(key=>{
    const row=by(rows,key);
    const comparison=changes([base,row,end],reasons);
    const enabled=short?!!(row?.proof?.identical&&row?.experiments):
      !comparison.reason&&comparison.savedMs>0&&comparison.fps>=-.5;
    return {key,...comparison,enabled};
  });
  return {tests,enabled:tests.filter(t=>t.enabled).map(t=>t.key)};
}

export function analyze177(rows,options={}){
  const {short=false}=options,plan=plan177({short}),base=by(rows,'reference');
  const complete=rows.length===plan.length&&rows.every((r,i)=>configured(r,plan[i]));
  const selection=options177(rows,short);
  const reasons=new Map();
  const results=rows.map((r,i)=>{
    const t=plan[i];
    let reason=short?r.error:check(r,t,base);
    if(!reason&&final177(r)&&(!same(r.enabled,selection.enabled)||!r.enabled.every(k=>applied(r,k))))
      reason='Slutproven använde olika eller obekräftade optimeringar';
    reasons.set(r,reason);
    const withinTarget=short||reason||!final177(r)?null:r.verdict==='within'&&r.blocked===0&&r.missedPulses===0&&
      streams(r).every(s=>Number.isFinite(s.p95)&&Number.isFinite(s.p99)&&within(s));
    return {id:r.id,reason,withinTarget};
  });
  const result={version:177,study:'lens177',expected:plan.length,complete,options,rows,results,verified:false,selection};
  if(short)return {...result,reason:'Funktionstest utan prestandabedömning.'};
  result.costs=rows.filter(r=>r.diagnosis&&r.key!=='control').map(r=>{
    const group=rows.filter(v=>v.group===r.group&&v.key==='control');
    return {id:r.id,part:r.part,key:r.key,title:r.title,...changes([group[0],r,group[1]],reasons,true)};
  });
  const [before,target,after]=['before','target','after'].map(key=>by(rows,key));
  result.change=changes([before,target,after],reasons);
  if(!complete)return {...result,reason:'Ofullständig serie. Färdiga prov finns kvar.'};
  if([base,by(rows,'check'),before,after,...rows.filter(final177)].some(r=>reasons.get(r)))
    return {...result,reason:'Kontrollera markerade bildprov och mätningar.'};
  const long=by(rows,'endurance');
  const frames=long.pairs.frames+target.pairs.frames;
  result.target={frames,planned:long.planned+target.planned,fps:1000*frames/(long.elapsed+target.elapsed)};
  if(unstable(compare(before,target,after,r=>r.pairs.fps))||unstable(compare(before,target,after,r=>gpuTime(r.lens))))
    return {...result,reason:'Slutkontrollerna skiljer mer än 10 %.'};
  result.verified=[long,target].every(r=>results[r.id].withinTarget===true);
  return result;
}

export {same,configured,timed,compare,unstable,streams};
