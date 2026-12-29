import {compare} from './bench.js';
const $=q=>document.querySelector(q);
const n=(x,d=0)=>x==null?'–':x.toLocaleString('sv-SE',{maximumFractionDigits:d,minimumFractionDigits:d});
const pct=(x,total)=>n(100*x/total,2)+' %';
const status=text=>$('#status').textContent=text;
let op;
const samples=[];
function describe(){
  $('#info').textContent={
    field:'Nio försvarare, slagman, tre löpare, två coacher, en spelare på däck och fyra domare. Skelettvakt 04 används som testfigur för alla roller. Fokus växlar mellan slagman, pitcher, löpare och centerfält.',
    battle:'Astrid, Lyra, Evalin och fyra vakter på samma terräng. Kartan rör sig i låg vinkel medan närbilden följer Astrid.',
    portrait:'Astrid i Film på kartan och MAX i porträtt. Samma pose, hårsvall och kameravinkel i båda jämförelserna.'
  }[$('#scene').value];
}
describe();
$('#scene').onchange=describe;
if(!navigator.gpu)$('#backend').value='webgl';
function mount(scenes){
  $('#live').hidden=false;
  scenes.forEach((s,i)=>$('#live').children[i].replaceChildren(s.canvas));
}
function show(){
  const tuple=samples[$('#frame').selectedIndex];
  if(!tuple)return;
  const i=$('#view').selectedIndex,[a,b,stats]=tuple;
  const check=stats[i],diff=$('#diff').checked;
  let next=b[i];
  if(diff){
    next=new ImageData(a[i].width,a[i].height);
    for(let j=0;j<a[i].data.length;j+=4){
      const offset=Math.abs(a[i].data[j+3]-b[i].data[j+3]);
      for(let k=j;k<j+3;k++)next.data[k]=6*Math.max(offset,Math.abs(a[i].data[k]-b[i].data[k]));
      next.data[j+3]=255;
    }
  }
  $('#caption').textContent=diff?'Skillnad × 6':'158';
  $('#delta').textContent=pct(check.changed,check.total)+' ändrade pixlar · '+pct(check.large,check.total)+
    ' av alla pixlar skiljer mer än 8 av 255 i någon kanal · medelfel '+n(check.mean,3)+' av 255 (RGBA)';
  document.querySelectorAll('figure canvas').forEach((canvas,index)=>{
    const image=index?next:a[i];
    canvas.width=image.width;canvas.height=image.height;
    canvas.getContext('2d').putImageData(image,0,0);
  });
}
$('#controls').onchange=show;
function summary(results,quick){
  const main=$('#report');
  const line=(tag,text)=>{
    const el=document.createElement(tag);el.textContent=text;main.append(el);return el;
  };
  line('h2',quick?'Snabbkontroll':'Båda kamerorna');
  line('p',[results[0].backend,results[0].device,results[0].timing.pairs+' bildpar per variant'].filter(Boolean).join(' · '));
  const table=line('table','');
  function row(values,tag='td'){
    const r=table.insertRow();
    for(const text of values){
      const cell=document.createElement(tag);cell.textContent=text;r.append(cell);
    }
  }
  row(['Mätvärde','Original','158'],'th');
  function metric(label,fn){row([label,...results.map(fn)]);}
  if(!quick){
    metric('Bildpar/s',v=>n(v.timing.fps,1));
    metric('P95 mellan par',v=>n(v.timing.p95,2)+' ms');
    metric('Längsta intervall',v=>n(v.timing.max,2)+' ms');
    metric('Över 50 ms',v=>n(v.timing.long));
  }
  metric('Ofullständiga par som ritades om',v=>n(v.retries||0));
  for(const [i,name] of ['Karta','Kamera 2'].entries()){
    const size=results[0].cameras[i].size;
    metric(name+' · '+size,v=>n(v.cameras[i].geometry[0].triangles)+' tri.');
    if(!quick)metric(name+' · GPU P95',v=>v.cameras[i].gpu.length?n(v.cameras[i].gpu95,2)+' ms ('+v.cameras[i].gpu.length+')':'Prov saknas');
  }
  for(const [key,name] of [['hair','Astrids hår'],['guard','En vakt på kartan']]){
    if(!results.every(r=>r[key]?.total))continue;
    metric(name+' · area < 1 px²',v=>pct(v[key].area1,v[key].total));
    metric(name+' · längsta kant < 3 px',v=>pct(v[key].edge3,v[key].total));
  }
  line('p','Figurtrianglar vid första kontrollbilden. Storlek före klippning och skymning. Terräng och extra skuggpass ingår i tiden, separat från figurantalet.');
  $('pre').textContent=JSON.stringify(results,null,2);$('details').hidden=false;
}
$('#stop').onclick=()=>op?.abort();
document.addEventListener('visibilitychange',()=>{if(document.hidden)op?.abort();});
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(op)return;
  op=new AbortController();
  const length=Number($('#length').value);
  $('#report').replaceChildren();samples.length=0;
  $('#start').hidden=$('#proof').hidden=$('details').hidden=true;
  $('#stop').hidden=false;
  for(const s of document.querySelectorAll('form select'))s.disabled=true;
  try{
    const results=await compare({mode:$('#scene').value,width:Number($('#width').value),
      length,backend:$('#backend').value,signal:op.signal,status,mount,proof:(j,...data)=>{samples[j]=data;}});
    summary(results,!length);show();
    $('#proof').hidden=false;
    status('Klart · Fyra jämförda bildpar i vardera kameran');
  }catch(error){
    status(op.signal.aborted?'Avbrutet · inga mätvärden sparades':'Testet avbröts · '+error.message);
    samples.length=0;
  }finally{
    op=null;
    $('#live').hidden=$('#stop').hidden=true;
    $('#start').hidden=false;
    for(const s of document.querySelectorAll('form select'))s.disabled=false;
  }
};
