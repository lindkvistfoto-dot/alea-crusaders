import {run} from '../prometheus-161/bench.js';
import {recorder} from './trace.js';
const $=s=>document.querySelector(s);
let op;
const status=s=>$('#status').textContent=s;
const fmt=n=>n.toLocaleString('sv-SE',{maximumFractionDigits:2});
function save(result){
  const s=result.series.at(-1),line=document.createElement('p');
  const rates=s.cameras.map((c,i)=>'Kamera '+(i+1)+' · '+fmt(c.fps)+' bilder/s').join(' · ');
  const mode={shared:'Delad',separate:'Separata',single:'Mobil'}[result.options.device];
  line.textContent=mode+' · Omgång '+result.series.length+' · '+rates+' · längsta intervall '+fmt(s.both.max)+' ms · marginal '+fmt(s.reserve)+' ms · '+
    (s.goal==null?'Funktionsprov':s.goal?'Målet uppnått':'Målet återstår');
  const slow=s.trace.slowest[0];
  const info=document.createElement('small');
  info.textContent=slow.phase+' vid '+fmt(slow.at/1000)+' s · '+slow.cameras.map((c,i)=>
    'K'+(i+1)+' CPU '+fmt(c.cpu)+' ms, GPU '+(c.gpu==null?'saknas':fmt(c.gpu)+' ms')+', från ritningens slut till kvittens '+fmt(c.afterDraw)+' ms').join(' · ');
  if(slow.mainReturn!=null)info.textContent+=' · huvudtråden svarade efter '+fmt(slow.mainReturn)+' ms';
  line.append(document.createElement('br'),info);
  $('#rows').append(line);
}
function report(result){
  $('pre').textContent=JSON.stringify(result,(k,v)=>typeof v==='number'?Math.round(v*100)/100:v,2);
  $('#copy').hidden=false;
}
$('#stop').onclick=()=>op?.abort();
document.addEventListener('visibilitychange',()=>{if(document.hidden)op?.abort();});
$('#copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('pre').textContent);status('Kopierat');}
  catch{$('details').open=true;window.getSelection().selectAllChildren($('pre'));status('Kopiera den markerade texten');}
};
$('#scene').onchange=()=>$('#device').disabled=$('#scene').value==='mobile';
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(op)return;
  op=new AbortController();
  const selects=[...document.querySelectorAll('select')];
  const options=Object.fromEntries(selects.map(s=>[s.id,s.disabled?'single':s.value]));
  for(const s of selects)s.disabled=true;
  $('#start').hidden=$('#copy').hidden=true;$('#stop').hidden=false;
  $('pre').textContent=$('#rows').textContent='';
  try{
    const runs=[];
    const devices=options.device==='compare'?['separate','shared']:[options.device];
    for(const device of devices){
      op.signal.throwIfAborted();
      await run({...options,device},op.signal,scenes=>$('#views').replaceChildren(...scenes.map(s=>s.canvas)),
        msg=>status((devices.indexOf(device)+1)+'/'+devices.length+' · '+msg),result=>{
          if(result.series.length===1)runs.push(result);
          save(result);
          report({version:162,runs});
        },recorder(options.probe));
    }
    status('Klart');
  }catch(e){status(op.signal.aborted?'Avbrutet':e.message);console.error(e);}
  finally{
    op=null;$('#views').replaceChildren();$('#start').hidden=false;$('#stop').hidden=true;
    for(const s of selects)s.disabled=false;
    $('#scene').onchange();
  }
};
