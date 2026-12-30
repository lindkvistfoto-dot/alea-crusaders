import {track163} from '../prometheus-163/measure.js';
import {indexAt,trials} from './sequence.js';

function posed(actor,{model,item,failed}){
  if(actor?.model!==model||!actor.target||actor.kind!==(failed?'hit':'parry')||
     !!actor.attemptedParry!==failed)return false;
  const data=actor.data;
  if(model==='lyra')return data?.staffDefence?.failed===failed&&data.staffDefence.block===!failed;
  if(model==='evalin')return data?.clip===(failed?'hit':'block')&&data.attemptedParry===failed;
  if(model==='fire')return data?.clip===(failed?5:4)&&data.attemptedParry===failed;
  return (failed?actor.parryItem:actor.defense)===item;
}

// Only completed submissions with both visible principals can supply evidence.
// A pose scheduled on the timeline, a spare rig and an earlier retry never count.
export function track164(scene){
  const trace=track163(t=>trials[indexAt(t)].label);
  return {...trace,
    drawn(row,i,ready){
      const shot=trials[indexAt(row.t)];
      const target=ready?.find(p=>p.id===shot.target&&p.shown&&!p.background);
      if(!posed(target,shot)||!ready.some(p=>p.id===shot.source&&p.shown&&!p.background&&p.t===target.t))return;
      const delta=target.t-target.beat;
      const phase=delta===0?'contact':delta>-.50&&delta<-.12?'before':delta>.12&&delta<.50?'after':null;
      if(phase)(row.defence??=[])[i]=phase;
    },
    finish(records,summary){
      trace.finish(records,summary);
      for(const [i,c] of summary.cameras.entries()){
        const checks=trials.map(({label})=>({label,before:false,contact:false,after:false}));
        for(const row of records){
          const phase=row.defence?.[i];
          if(phase&&Number.isFinite(row.answers[i]))checks[indexAt(row.t)][phase]=true;
        }
        c.reserve=1000/60-c.latency95;
        c.contacts=checks.filter(x=>x.contact).length;
        c.incomplete=checks.filter(x=>!x.before||!x.contact||!x.after);
      }
      summary.complete=summary.cameras.length===(scene==='mobile'?1:2)&&summary.cameras.every(c=>!c.incomplete.length);
      if(scene==='small')summary.goal=null;
      else if(summary.goal!=null)summary.goal=summary.goal&&summary.complete;
    }
  };
}

export function verdict(result){
  const row=result.series.at(-1);
  if(!row.complete)return 'Försvarssekvens saknas';
  if(row.goal==null)return 'Funktionsprov';
  if(result.options.scene==='mobile')return row.goal?'60 på mobilen':'Mobilmålet återstår';
  return row.goal?'60/60 uppnått':'60/60 återstår';
}
