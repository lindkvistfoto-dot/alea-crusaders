import {run} from '../prometheus-161/bench.js';
import {sequence163} from './sequence.js';
import {proof} from './proof.js';
import {track163,verdict} from './measure.js';

const $=s=>document.querySelector(s);
const el=(tag,text)=>{
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
};
const fmt=v=>Number.isFinite(v)?v.toLocaleString('sv-SE',{maximumFractionDigits:2}):'–';
const plates=[...document.querySelectorAll('#plates canvas')];
const picks=[...document.querySelectorAll('#picks button')];
const inputs=[...document.querySelectorAll('select, #picks button, #start')];
let model='guard',full=false,operation;
function lock(value){
  for(const el of inputs)el.disabled=value;
}
async function inspect(){
  if(operation)return;
  operation=new AbortController();
  lock(true);
  for(const c of plates)c.style.visibility='hidden';
  for(const b of picks){
    b.setAttribute('aria-pressed',String(b.dataset.model?b.dataset.model===model:(b.dataset.view==='full')===full));
  }
  $('#proof').textContent='Ritar båda modellerna …';
  try{
    const {counts,name}=await proof(model,full,+$('#angle').value,plates,operation.signal);
    $('#plates').hidden=false;
    for(const c of plates)c.style.visibility='visible';
    $('#proof').textContent=name+' · Kamera 2 · '+counts.map(fmt).join(' → ')+' figurtrianglar vid samma pose.';
  }catch(error){
    $('#plates').hidden=true;
    $('#proof').textContent=/No available renderer|WebGL2 setup/.test(error.message)
      ? '3D saknas i den här webbläsaren. Bildjämförelsen kräver WebGPU eller WebGL 2 med grafikacceleration.'
      : 'Kunde inte visa båda bilderna. Välj motiv för att försöka igen.';
    console.error(error);
  }finally{lock(false);operation=null;}
}
for(const button of picks)button.onclick=()=>{
  if(button.dataset.model)model=button.dataset.model;
  else full=button.dataset.view==='full';
  void inspect();
};
$('#angle').onchange=inspect;

function save(result){
  const r=result.series.at(-1);
  const table=el('table','');
  const tr=table.insertRow();
  for(const label of ['Kamera','Bilder/s','P95 ms','GPU P95 ms','CPU P95 ms','Max ms','> 50 ms']){
    tr.append(el('th',label));
  }
  for(const [i,c] of r.cameras.entries()){
    const row=table.insertRow();
    row.append(el('th',String(i+1)));
    for(const v of [c.fps,c.p95,r.gpu[i].p95,c.cpu95,c.max,c.long])row.insertCell().textContent=fmt(v);
  }
  const both=r.cameras.length===2?'Båda · '+fmt(r.both.fps)+' bildpar/s · ':'';
  $('#rows').append(el('h3',result.options.variant+' · Omgång '+result.series.length+' · '+verdict(result)),table,
    el('p',both+'Svar P95 '+fmt(r.p95)+' ms · marginal '+fmt(r.reserve)+' ms · omförsök '+r.retries+
      ' · förberedelse '+fmt(result.preparation.ms/1000)+' s · '+r.trace.slowest[0].phase));
}

$('#stop').onclick=()=>operation?.abort();
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!$('#stop').hidden)operation?.abort();});
$('#copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('pre').textContent);$('#status').textContent='Kopierat';}
  catch{$('#report details').open=true;window.getSelection().selectAllChildren($('pre'));}
};
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(operation)return;
  operation=new AbortController();
  lock(true);
  const scene=$('#scene').value,choice=$('#variant').value,rounds=$('#rounds').value;
  const variants=choice==='both'?['162','163']:choice==='reverse'?['163','162']:[choice];
  $('#rows').replaceChildren();$('#report').hidden=true;
  $('#stop').hidden=false;
  const runs=[];
  try{
    for(const variant of variants){
      operation.signal.throwIfAborted();
      const options={variant,scene,rounds,probe:'sample',prep:'warm',device:scene==='mobile'?'single':'separate'};
      await run(options,operation.signal,scenes=>$('#views').replaceChildren(...scenes.map(s=>s.canvas)),
        msg=>$('#status').textContent=variant+' · '+msg,result=>{
          if(result.series.length===1)runs.push(result);
          save(result);
          $('pre').textContent=JSON.stringify({version:163,runs},(k,v)=>typeof v==='number'?Math.round(v*100)/100:v,2);
          $('#report').hidden=false;
        },track163(),sequence163(options));
    }
    $('#status').textContent='Mätningen är klar.';
  }catch(error){
    $('#status').textContent=operation.signal.aborted?'Avbrutet':
      /WebGPU unavailable|WebGPU setup|No available renderer/.test(error.message)
        ? 'Mätningen kräver en webbläsare med WebGPU och stöd för indirect-first-instance.'
        : error.message;
    if(!operation.signal.aborted)console.error(error);
  }finally{
    operation=null;lock(false);$('#stop').hidden=true;$('#views').replaceChildren();
  }
};
void inspect();
