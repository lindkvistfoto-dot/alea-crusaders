import {run} from './bench.js';
const $=s=>document.querySelector(s);
let op;
const status=s=>$('#status').textContent=s;
const fmt=n=>n.toLocaleString('sv-SE',{maximumFractionDigits:2});
function save(result){
  const s=result.series.at(-1),line=document.createElement('p');
  const rates=s.cameras.map((c,i)=>'Kamera '+(i+1)+' · '+fmt(c.fps)+' bilder/s').join(' · ');
  line.textContent='Omgång '+result.series.length+' · '+rates+' · längsta intervall '+fmt(s.both.max)+' ms · marginal '+fmt(s.reserve)+' ms · '+
    (s.goal==null?'Funktionsprov':s.goal?'Målet uppnått':'Målet återstår');
  $('#rows').append(line);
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
    await run(options,op.signal,scenes=>$('#views').replaceChildren(...scenes.map(s=>s.canvas)),status,save);
    status('Klart');
  }catch(e){status(op.signal.aborted?'Avbrutet':e.message);console.error(e);}
  finally{
    op=null;$('#views').replaceChildren();$('#start').hidden=false;$('#stop').hidden=true;
    for(const s of selects)s.disabled=false;
    $('#scene').onchange();
  }
};
