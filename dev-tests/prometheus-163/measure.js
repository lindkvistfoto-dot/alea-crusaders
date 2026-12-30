import {recorder} from '../prometheus-162/trace.js';
import {percentile} from '../prometheus-158/metrics.js';
import {phase163} from './sequence.js';

export function track163(phase=phase163){
  const trace=recorder('sample',phase);
  return {...trace,
    begin(row,tick){
      trace.begin(row,tick);
      row.triangles=[];
    },
    finish(records,summary){
      trace.finish(records,summary);
      summary.cameras.forEach((c,i)=>{
        const workload=records.map(r=>r.triangles[i]);
        c.triangles={median:percentile(workload,.5),peak:Math.max(...workload)};
        c.cpu95=percentile(records.map(r=>r.end[i]-r.begin[i]));
        c.latency95=percentile(records.map(r=>r.answers[i]-r.start));
      });
    }
  };
}

export function verdict(result){
  const row=result.series.at(-1);
  if(row.goal==null||result.options.scene==='small')return 'Funktionsprov';
  if(result.options.scene==='mobile')return row.goal?'60 på mobilen':'Mobilmålet återstår';
  if(row.cameras.length!==2)return 'Ofullständigt prov';
  return row.goal?'60/60 uppnått':'60/60 återstår';
}
