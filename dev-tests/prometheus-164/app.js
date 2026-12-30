import {run} from '../prometheus-161/bench.js';
import {sequence164,trials} from './sequence.js';
import {track164,verdict} from './measure.js';

const $=s=>document.querySelector(s);
const status=text=>$('#status').textContent=text;
const fmt=v=>Number.isFinite(v)?v.toLocaleString('sv-SE',{maximumFractionDigits:2}):'–';
const el=(tag,text)=>{
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
};
let op;

function report(result){
  const row=result.series.at(-1),table=el('table',''),head=table.insertRow();
  for(const label of ['Kamera','Kontakter','Bilder/s','P95 ms','Max ms','> 50 ms','CPU P95 ms','GPU P95 ms','Marginal ms']){
    head.append(el('th',label));
  }
  const missing=[];
  for(const [i,c] of row.cameras.entries()){
    const tr=table.insertRow();
    tr.append(el('th',String(i+1)));
    tr.insertCell().textContent=c.contacts+' av '+trials.length;
    for(const n of [c.fps,c.p95,c.max,c.long,c.cpu95,row.gpu[i].p95,c.reserve])tr.insertCell().textContent=fmt(n);
    for(const item of c.incomplete){
      const what=[!item.before&&'före',!item.contact&&'vid',!item.after&&'efter'].filter(Boolean).join(', ');
      missing.push(el('p','Kamera '+(i+1)+' · '+item.label+' · saknas '+what+' kontakt.'));
    }
  }
  const both=row.cameras.length===2?fmt(row.both.fps)+' bildpar/s · ':'';
  $('#rows').append(el('h3','Omgång '+result.series.length+' · '+verdict(result)),table,...missing,
    el('p',both+'Svar P95 '+fmt(row.p95)+' ms · marginal '+fmt(row.reserve)+' ms · omförsök '+row.retries+
      ' · förberedelse '+fmt(result.preparation.ms/1000)+' s · störst fördröjning vid '+row.trace.slowest[0].phase));
  $('pre').textContent=JSON.stringify({version:164,runs:[result]},(k,v)=>typeof v==='number'?Math.round(v*100)/100:v,2);
  $('#report').hidden=false;
}

$('#copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('pre').textContent);status('Kopierat');}
  catch{$('#report details').open=true;window.getSelection().selectAllChildren($('pre'));status('Kopiera den markerade texten');}
};
$('#stop').onclick=()=>op?.abort();
document.addEventListener('visibilitychange',()=>{if(document.hidden)op?.abort();});
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(op)return;
  op=new AbortController();
  const inputs=document.querySelectorAll('select, #start');
  for(const el of inputs)el.disabled=true;
  $('#stop').hidden=false;
  $('#rows').replaceChildren();$('#report').hidden=true;
  try{
    const scene=$('#scene').value;
    const options={scene,prep:$('#prep').value,rounds:$('#rounds').value,probe:'sample',device:scene==='mobile'?'single':'separate'};
    await run(options,op.signal,scenes=>$('#views').replaceChildren(...scenes.map(s=>s.canvas)),
      status,report,track164(scene),sequence164(options));
    status('Mätningen är klar.');
  }catch(error){
    status(op.signal.aborted?'Avbrutet':/WebGPU unavailable|WebGPU setup|No available renderer/.test(error.message)?
      'Provet kräver WebGPU och stöd för indirect-first-instance.':error.message);
    if(!op.signal.aborted)console.error(error);
  }finally{
    op=null;
    for(const el of inputs)el.disabled=false;
    $('#stop').hidden=true;$('#views').replaceChildren();
  }
};
