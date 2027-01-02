import {within} from './meter.js';
import {gpuTime} from './max175.js';
import {expectedSun,plan176} from './plan176.js';
import {poses} from './proof174.js';

const streams=r=>[r.map,r.lens,r.pairs];
const same=(a,b)=>a?.length===b.length&&b.every((v,i)=>a[i]===v);
function configured(r,t){
  return !!t&&!r.error&&['id','study','part','key','queue','dual','prewarm','variant','lensShadow','firstSeconds']
    .every(k=>r[k]===t[k])&&Object.entries(t.config).every(([k,v])=>r.config?.[k]===v)&&
    ['map','lens'].every((key,i)=>same(r.rasters?.[key],t.rasters[key])&&
      r.dimensions?.[i]===t.rasters[key].join(' × '));
}
function timed(r,seconds){
  return r?.hardware===true&&r.invalid===false&&r.limited===false&&r.incomplete===0&&
    r.elapsed>=seconds*1000&&Number.isFinite(r.elapsed)&&r.planned>=seconds*60&&
    streams(r).every(s=>s?.frames>0&&s.frames===r.pairs?.frames&&s.frames===s.answers&&
      s.frames+s.missed===r.planned&&s.missed>=0&&s.fps>0&&
      Math.abs(s.fps-1000*s.frames/r.elapsed)<.00001);
}
function images(r,t,base){
  const samples=r.proof?.samples;
  if(!r.proof?.valid||samples?.length!==6||r.proof.normalized!=null)return 'Bildprov saknas';
  const compare=t.proofGroup&&t.id!==0;
  if(compare&&(!base?.proof?.valid||r.proof.baseId!==0))return 'Bildreferens A saknas';
  for(let i=0;i<6;i++){
    const s=samples[i],camera=i%2+1;
    const [w,h]=camera===1?t.rasters.map:t.rasters.lens;
    if(s?.camera!==camera||s.t!==poses[i>>1]||s.width!==w||s.height!==h||!(s.triangles>0)||
       s.sun!==(camera===1?2048:expectedSun(t)))return 'Kontrollera vy, skuggor och figurer';
    if(!compare)continue;
    const original=base.proof.samples?.[i],delta=s.delta;
    if(s.triangles!==original?.triangles||delta?.total!==w*h||
       !Number.isInteger(delta.changed)||delta.changed<0)return 'Ofullständig bildjämförelse';
    // I intentionally changes only the lens atlas. The map must still match A.
    if((!t.lensShadow||camera===1)&&(delta.changed||delta.peak!==0||delta.mae!==0))
      return 'Bildskillnad mot A i K'+camera;
  }
  if(compare&&!t.lensShadow&&r.proof.identical!==true)return 'Bildlikhet ej bekräftad';
  return null;
}
function inspect(r,t,base,short){
  if(!configured(r,t))return r.error||'Fel profil, kö eller bildstorlek';
  if(short)return 'Funktionstest';
  if(r.functional||!r.hardware)return 'Hårdvaruaccelererad WebGPU saknas';
  if(!r.sharedDevice||r.sharedBudget!==(t.queue==='overlap')||base?.adapter&&r.adapter!==base.adapter)
    return 'WebGPU-enhet eller kögräns avviker';
  if(!timed(r,60)||!['miss','within'].includes(r.verdict))return 'Ofullständig mätminut eller begränsad vy';
  if(!r.first||r.first.elapsed<20000||r.first.adapter!==r.adapter||!same(r.first.dimensions,r.dimensions))
    return 'Första varvet saknas eller avviker i konfiguration';
  if(t.prewarm&&r.warmTurn?.lyraReady!==true)return 'Lyras entré kunde inte förberedas';
  if(t.variant==='sharedGround'&&!(r.experiment?.applied&&r.experiment.sharedContacts>0))
    return 'Ingen verifierad delning av markkontakt';
  return images(r,t,base);
}
function drift(a,b){
  const x=gpuTime(a.pairs),y=gpuTime(b.pairs);
  const fps=100*(b.pairs.fps/a.pairs.fps-1),gpu=x&&y?100*(y/x-1):null;
  return {fps,gpu,stable:Math.abs(fps)<=10.000001&&(gpu==null||Math.abs(gpu)<=10.000001)};
}
function compare(list,parts){
  const group=[...parts].map(p=>list.find(r=>r.part===p));
  const result={parts};
  if(group.some(r=>!r||r.reason))return {...result,reason:'Jämförbara prov saknas'};
  const [a,b,c]=group;
  const control=drift(a.row,c.row);
  if(!control.stable)return {...result,control,reason:'Kontrollerna skiljer mer än 10 %'};
  // B uses the shared limit, so show the gain from switching it off.
  function diff(read){
    const values=group.map(r=>read(r.row));
    if(!values.every(Number.isFinite))return null;
    const mean=(values[0]+values[2])/2;
    return parts==='ABC'?mean-values[1]:values[1]-mean;
  }
  return {...result,control,fps:diff(r=>r.pairs.fps),gpu:diff(r=>gpuTime(r.pairs)),
    lensSun:diff(r=>r.lens.sun?.median),p95:diff(r=>r.pairs.p95),blocked:diff(r=>r.blocked)};
}
export function analyze176(rows,options={}){
  const plan=plan176(options),base=rows[0];
  const list=rows.map((row,i)=>{
    const t=plan[i],reason=inspect(row,t,base,options.short);
    const firstComplete=options.short?null:!!(timed(row.first,20)&&row.first.adapter===row.adapter&&
      same(row.first.dimensions,row.dimensions??[]));
    const withinTarget=reason||t.lensShadow?null:row.verdict==='within'&&!row.blocked&&!row.missedPulses&&
      streams(row).every(s=>Number.isFinite(s.p95)&&Number.isFinite(s.p99)&&within(s));
    return {row,id:row.id,part:row.part,reason,firstComplete,withinTarget};
  });
  const result={version:176,study:'hybrid176',options,expected:plan.length,
    complete:rows.length===plan.length&&rows.every((r,i)=>configured(r,plan[i])),verified:false,
    results:list.map(({row,...r})=>r),rows};
  if(options.short)return {...result,reason:'Funktionstest utan prestandabedömning.'};
  result.changes=['ABC','DEF','HIJ'].map(parts=>compare(list,parts));
  // The repeated full-quality candidate is D, F, H and J, with independent
  // ground contacts and prewarm. Neither the 2048 probe nor G can win.
  const target=list.filter(r=>'DFHJ'.includes(r.part)&&!r.reason);
  const control=list.filter(r=>'AC'.includes(r.part)&&!r.reason);
  if(target.length===4){
    result.drift=drift(target[0].row,target[3].row);
    const rates=target.map(r=>r.row.pairs.fps);
    result.target={min:Math.min(...rates),max:Math.max(...rates),
      frames:target.reduce((sum,r)=>sum+r.row.pairs.frames,0),
      planned:target.reduce((sum,r)=>sum+r.row.planned,0)};
  }
  if(control.length===2&&target.length===4){
    const intervals=items=>items.map(r=>r.row.trace?.turns?.[0]?.ms??null);
    result.turn={standard:intervals(control),prepared:intervals(target)};
  }
  if(!result.complete)return {...result,reason:'Ofullständig serie. Färdiga prov finns kvar.'};
  if(list.some(x=>x.reason))return {...result,reason:'Kontrollera markerade prov före jämförelse.'};
  if(!result.drift?.stable||result.changes.some(c=>c.reason))
    return {...result,reason:'Kontrollerna varierade. Rangordna inte små skillnader.'};
  result.verified=target.length===4&&target.every(x=>x.withinTarget);
  return result;
}
