import {percentile,timing} from './metrics.js';

// One receipt per attempt. A retry has different closures even when both
// submissions share a queue. Only a complete pair can enter the ledger.
export function receipt(began){
  const done=[];
  return {
    finish:i=>at=>{done[i]=at;},
    get end(){return Math.max(done[0],done[1]);},
    get cost(){return this.end-began;}
  };
}

export function pairedResult(records,retries,hardware){
  const values=records.map(record=>record.cost);
  if(!values.length||!values.every(v=>Number.isFinite(v)&&v>=0))return null;
  const end=timing(records.map(record=>record.end));
  const p95=percentile(values);
  const measured=hardware&&values.length>=360;
  return {count:values.length,median:percentile(values,.5),p95,p99:percentile(values,.99),
    max:Math.max(...values),long:values.filter(v=>v>50).length,end,
    reserve:1000/60-p95,
    withinBudget:measured?end.fps>=59.5&&!end.long&&!retries&&p95<=11&&Math.max(...values)<=50:null};
}
