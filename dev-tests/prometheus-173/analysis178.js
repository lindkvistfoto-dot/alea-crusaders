import {plan178,variants178,final178} from './plan178.js';
import {same,configured,timed,imageCheck177,compare,unstable,streams} from './analysis177.js';
import {extra178,extra177,proof178} from './warm177.js';
import {within} from './meter.js';
import {gpuTime} from './max175.js';

const by=(list,key)=>list.find(x=>x.key===key);
const brackets={
  shadow:['reference','postShadow'],hair:['postShadow','postLyra'],fabric:['postShadow','postLyra'],
  armor:['postLyra','postArmor'],shared:['postArmor','postPose']
};
const controls=new Set(Object.values(brackets).flat().concat(['before','after']));
export function keys178(t){
  if(t.part==='I'&&t.key!=='stock')return ['legacy'];
  return Object.hasOwn(variants178,t.key)?[t.key]:[];
}
function applied(r,key){
  const exp=r.experiments;
  if(key==='hair'||key==='fabric')return exp?.lyra?.[key==='fabric'?'clothes':key]?.applied===true;
  if(key==='armor')return exp?.armor?.applied===true&&exp.armor.peakRemoved===0;
  if(key==='legacy')return exp?.legacy?.applied===true;
  return exp?.evalin?.applied===true&&exp.evalin[key]===true&&
    exp.evalin[key==='shadow'?'shared':'shadow']===false;
}

export function active178(r){
  const exp=r.startup;
  if(!exp)return null;
  if(r.diagnosis)return !!exp.actors?.applied;
  if(!r.enabled?.length)return null;
  return r.enabled.every(key=>applied({experiments:exp},key));
}
function check(r,t,base){
  if(!configured(r,t)||r.prepare!==t.prepare)return r.error||'Konfigurationen avviker';
  if(r.sharedDevice!==true||r.sharedBudget!==false||base&&r.adapter!==base.adapter)
    return 'WebGPU-enhet eller kögräns avviker';
  if(!timed(r,t.config.seconds))return 'Ofullständig mätning eller begränsad vy';
  if(t.firstSeconds&&(!(r.first?.elapsed>=t.firstSeconds*1000)||r.first.adapter!==r.adapter||
    !same(r.first.dimensions,r.dimensions)))return 'Första varvet saknas';
  if(t.diagnosis){
    if(r.diagnostic?.key!==t.key||!r.diagnostic.applied||r.enabled?.length!==0)
      return r.diagnostic?.reason||'Ingen bekräftad isolering';
    if(t.part==='G'){
      const p=r.proof;
      if(!p?.valid||p.baseId!==base?.id||p.samples?.length!==2*proof178.length||
        !p.samples.every((s,i)=>s.delta?.total===s.width*s.height&&s.t===proof178[i>>1]&&
          s.camera===i%2+1&&(i%2||s.delta.changed===0)))return 'Ofullständig jämförelse av bålens geometri';
    }
    return null;
  }
  if(r.diagnostic||r.experiments?.actors)return 'Diagnostik i kvalitetsprov';
  const extra=t.prepare?extra178:extra177;
  const poses=r.warmTurn?.rehearsed;
  if(!r.warmTurn?.lyraReady||poses?.length!==extra.length-1||
    !poses.every((p,i)=>p.t===extra[i]&&p.ready&&p.principal===(p.t<5800?'evalin':p.t<9150?'astrid':p.t<13300?'d':'lyra')))
    return 'Förberedelsen av övergångarna avviker';
  if(t.prepare&&!poses.some(p=>p.t===3700&&p.near?.includes('fire')))
    return 'Eldsalamandern saknas i den förberedda bakgrunden';
  if(t.pixels177){
    const issue=imageCheck177(r.proof,t,base);
    if(issue)return issue;
  }
  const enabled=r.enabled;
  if(!Array.isArray(enabled)||(!final178(t)&&!same(enabled,keys178(t)))||
    !!r.experiments?.legacy!==enabled.includes('legacy')||
    !!r.experiments?.lyra!==enabled.some(k=>k==='fabric'||k==='hair')||
    !!r.experiments?.armor!==enabled.includes('armor')||
    !!r.experiments?.evalin!==enabled.some(k=>k==='shared'||k==='shadow'))return 'Fel urval av ändringar';
  if(!enabled.every(k=>applied(r,k)))return 'Ingen bekräftad användning av ändringen';
  return null;
}

function difference(rows,reasons,read){
  if(rows.some(r=>!r||reasons.get(r)))return {reason:'Jämförbara prov saknas'};
  const [a,b,c]=rows;
  const gpu=compare(a,b,c,read),fps=compare(a,b,c,r=>r.pairs.fps);
  if(!gpu||!fps)return {reason:'För få GPU-tider'};
  if(unstable(gpu)||unstable(fps))return {reason:'Kontrollerna skiljer över 10 %'};
  return {savedMs:-gpu.change,fps:fps.change,drift:gpu.drift};
}
function checks(rows,plan){
  const base=by(rows,'reference');
  return new Map(rows.map((r,i)=>[r,check(r,plan[i],base)]));
}
export function options178(rows,short=false){
  const reasons=checks(rows,plan178({short}));
  const tests=Object.entries(variants178).map(([key,{hero,title}])=>{
    const row=by(rows,key),[before,after]=brackets[key];
    const group=[by(rows,before),row,by(rows,after)];
    const shot=difference(group,reasons,r=>{
      const s=r.experiments?.shots?.[hero];
      return s?.count>=6?s.median:null;
    });
    const all=difference(group,reasons,r=>gpuTime(r.lens));
    // Keep diagnostics, noisy comparisons and the 177 compiler experiment
    // out of the measured combination. Short runs only exercise the path.
    const enabled=short?!!(row?.proof?.identical&&!row.error&&active178(row)):
      !shot.reason&&!all.reason&&shot.savedMs>=.15&&all.savedMs>=-.15&&all.fps>=-.5;
    return {key,hero,title,...shot,all,enabled};
  });
  const a=by(tests,'shadow'),b=by(tests,'shared');
  if(a.enabled&&b.enabled)(!short&&a.savedMs>=b.savedMs?b:a).enabled=false;
  return {tests,enabled:tests.filter(t=>t.enabled).map(t=>t.key)};
}

export function corner178(run){
  return run?.trace?.turns?.find(s=>s.transition==='corner')?.ms??null;
}
export function analyze178(rows,options={}){
  const {short=false}=options,plan=plan178({short});
  const complete=rows.length===plan.length&&rows.every((r,i)=>configured(r,plan[i])&&r.prepare===plan[i].prepare);
  const selection=options178(rows,short),reasons=checks(rows,plan);
  const results=rows.map(r=>{
    let reason=short?r.error:reasons.get(r);
    if(!reason&&!short&&final178(r)&&!same(r.enabled,selection.enabled))reason='Fel kombination i slutprovet';
    const withinTarget=short||reason||!final178(r)?null:r.verdict==='within'&&!r.blocked&&!r.missedPulses&&
      streams(r).every(s=>Number.isFinite(s.p95)&&Number.isFinite(s.p99)&&within(s));
    return {id:r.id,reason,withinTarget};
  });
  const result={version:178,study:'hero178',options,expected:plan.length,complete,verified:false,rows,results,selection};
  if(short)return {...result,reason:'Funktionstest utan prestandabedömning.'};
  const controlsAB=rows.filter(t=>t.key==='control');
  result.costs=rows.filter(t=>t.part==='B'&&t.key!=='control').map(r=>{
    const group=[controlsAB[0],r,controlsAB[1]];
    const cost=difference(group,reasons,x=>gpuTime(x.lens));
    const sun=difference(group,reasons,x=>x.lens.sun?.count>=6?x.lens.sun.median:null);
    return {id:r.id,title:r.title,...cost,sunMs:sun.savedMs};
  });
  const [before,long,target,after]=['before','endurance','target','after'].map(key=>by(rows,key));
  result.change=difference([before,target,after],reasons,r=>gpuTime(r.lens));
  const [cold,hot]=['cold','hot'].map(k=>by(rows,k));
  if([cold,hot].every(x=>x&&!reasons.get(x)))
    result.hitch={cold:corner178(cold.first),hot:corner178(hot.first)};
  if(!complete)return {...result,reason:'Serien är ofullständig. Se resultaten för de genomförda proven.'};
  if(rows.some(r=>(controls.has(r.key)||final178(r))&&results[r.id].reason))
    return {...result,reason:'Kontrollera markerade mätningar eller bildprov.'};
  const frames=long.pairs.frames+target.pairs.frames;
  result.target={frames,planned:long.planned+target.planned,fps:1000*frames/(long.elapsed+target.elapsed)};
  if(result.change.reason)return {...result,reason:result.change.reason};
  result.verified=[long,target].every(r=>results[r.id].withinTarget===true);
  return result;
}
