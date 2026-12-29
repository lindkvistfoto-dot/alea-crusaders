import {run} from './runner.js';
import {names,review} from './plan.js';
const $=q=>document.querySelector(q);
const num=x=>x==null?'–':x.toLocaleString('sv-SE',{maximumFractionDigits:2});
const status=text=>$('#status').textContent=text;
let op;
const images=[];
function show(){
  const item=images[$('#view').selectedIndex];
  if(!item)return;
  const {diff}=item;
  $('#delta').textContent=num(100*diff.large/diff.total)+' % av pixlarna skiljer över 8/255 i någon kanal. Medelfel '+num(diff.mean)+' av 255.';
  document.querySelectorAll('figure canvas').forEach((canvas,i)=>{
    const data=i?item.img:item.base;
    canvas.width=data.width;canvas.height=data.height;
    canvas.getContext('2d').putImageData(data,0,0);
  });
}
$('#view').onchange=show;
$('#stop').onclick=()=>op?.abort();
document.addEventListener('visibilitychange',()=>{if(document.hidden)op?.abort();});
$('#copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('pre').textContent);status('Resultaten kopierades');}
  catch{$('#data').open=true;window.getSelection().selectAllChildren($('pre'));status('Kopiera den markerade texten');}
};
$('form').onsubmit=async e=>{
  e.preventDefault();if(op)return;
  op=new AbortController();
  const options=Object.fromEntries([...document.querySelectorAll('form select')].map(s=>[s.id,s.value]));
  const {group,backend}=options,width=+options.width,frames=+options.frames,orbit=+options.orbit;
  const runs=[];
  const save=()=>{
    $('#data').hidden=$('#copy').hidden=false;
    $('pre').textContent=JSON.stringify({version:160,options,runs},(k,v)=>typeof v==='number'?Math.round(100*v)/100:v,2);
  };
  $('#results').replaceChildren();images.length=0;$('#view').replaceChildren();
  $('#data').hidden=$('#copy').hidden=$('#inspect').hidden=$('#start').hidden=true;
  $('#stop').hidden=false;
  for(const s of document.querySelectorAll('form select'))s.disabled=true;
  try{
    for(const api of backend==='both'?['webgpu','webgl']:[backend]){
      if(op.signal.aborted)break;
      const title=api==='webgpu'?'WebGPU':'WebGL 2';
      const box=document.createElement('section');
      box.innerHTML='<h2></h2><p></p><div class="scroll"><table><thead><tr><th>Variant</th><th>Bilder/s</th><th>P95 ms</th><th>Över 50 ms</th><th>CPU ms</th><th>Svar P95 ms</th><th>Kö upptagen</th><th>Pixi GPU ms</th><th>Skydd GPU ms</th></tr></thead><tbody></tbody></table></div>';
      box.querySelector('h2').textContent=title;
      $('#results').append(box);
      const result={api,rows:[]};runs.push(result);
      const progress=s=>status(title+' · '+s);
      progress('startar');
      try{
        await run({group,backend:api,orbit,width,frames,signal:op.signal,status:progress,
          mount:canvas=>$('#board').replaceChildren(canvas),
          proof(key,base,img,diff){
            if(key==='ref')return;
            $('#view').add(new Option(title+' · '+names[key],images.length));images.push({base,img,diff});
          },
          record(row){
            result.rows.push(row);
            const tr=box.querySelector('tbody').insertRow();
            tr.insertCell().textContent=names[row.key];
            for(const x of [row.fps,row.p95,row.long,row.cpu,row.latency95,row.blocked,row.separate.pixi.median,row.separate.protection.median])tr.insertCell().textContent=num(x);
            save();
          }});
        result.note=review(result.rows);
      }catch(error){result.error=op.signal.aborted?'Avbrutet':error.message;console.error(error);}
      finally{$('#board').replaceChildren();box.querySelector('p').textContent=result.error||result.note;save();}
    }
    status(op.signal.aborted?'Avbrutet':runs.some(r=>r.error)?'Ofullständigt prov · se resultat':'Klart · resultaten finns nedan');
    if(images.length){$('#inspect').hidden=false;show();}
  }finally{
    op=null;$('#stop').hidden=true;$('#start').hidden=false;
    for(const s of document.querySelectorAll('form select'))s.disabled=false;
  }
};
