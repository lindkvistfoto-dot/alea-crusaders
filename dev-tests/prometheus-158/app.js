import {compare} from './bench.js';
const $=q=>document.querySelector(q);
const n=(x,d=0)=>x==null?'–':x.toLocaleString('sv-SE',{maximumFractionDigits:d,minimumFractionDigits:d});
const pct=(x,total)=>n(100*x/total,2)+' %';
const status=text=>$('#status').textContent=text;
const current=new URLSearchParams(location.search).get('plan')==='159';
if(current){
  $('#version').href='./';
  $('#version').textContent='Tillbaka till 158 · originaljämförelsen';
  document.title='Två kameror · PROMETHEUS 159';
  $('header span').textContent='ALEA CRUSADERS　/　PROMETHEUS 159';
  $('header p').textContent='Jämför 158 och 159 med samma fyra kameraklipp. Båda körs med ett gemensamt mål på 60 bildpar per sekund. Välj sedan det separata provet för delad WebGPU.';
  $('#scene').prepend(new Option('20 figurer · eld och omlopp','spell',true,true));
  $('#width').value='1888';
  $('#width').selectedOptions[0].textContent='1 888 × 1 888 · MAX 883 × 660';
  const label=document.createElement('label');
  label.textContent='Jämförelse';
  const plan=document.createElement('select');
  plan.id='plan';
  plan.append(new Option('158 mot 159','159'),new Option('159 · separat mot delad WebGPU','shared'));
  label.append(plan);$('#start').before(label);
  $('footer').textContent='Kötiden mäts från att bildparet börjar förberedas tills båda WebGPU-köerna har svarat. CPU, kö och återanrop ingår. Slutbilden på skärmen mäts inte. Snabbkontroll och mjukvarugrafik ger enbart funktionstest.';
}
let op,labels;
const samples=[];
function describe(){
  $('#info').textContent={
    spell:'Lyra förbereder eld medan en eldsalamander och 18 vakter rör sig. Kartan gör ett varv mellan 35° och 80°. Närbilden följer Lyra, elementaren och två vakter.',
    field:'Nio försvarare, slagman, tre löpare, två coacher, en spelare på däck och fyra domare. Skelettvakt 04 används som testfigur för alla roller. Fokus växlar mellan slagman, pitcher, löpare och centerfält.',
    battle:'Astrid, Lyra, Evalin och fyra vakter på samma terräng. Kartan rör sig i låg vinkel medan närbilden följer Astrid.',
    portrait:'Astrid i Film på kartan och MAX i porträtt. Samma pose, hårsvall och kameravinkel i båda jämförelserna.'
  }[$('#scene').value];
}
describe();
$('#scene').onchange=describe;
if(!navigator.gpu)$('#backend').value='webgl';
if(current){
  const sync=()=>{
    const gl=$('#backend').value==='webgl';
    if(gl)$('#plan').value='159';
    $('#plan').options[1].disabled=gl;
  };
  $('#backend').onchange=sync;sync();
}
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
  $('figcaption').textContent=labels[0];
  $('#caption').textContent=diff?'Skillnad × 6':labels[1];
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
  if(current&&results[0].cameras[0].size==='1888 × 1888')line('p','Kamera 2 · antagen panel 353 × 264 CSS-pixlar, MAX 2,5×. Skärmens pixeltäthet är '+n(results[0].pixelRatio,2)+'.');
  const table=line('table','');
  function row(values,tag='td'){
    const r=table.insertRow();
    for(const text of values){
      const cell=document.createElement(tag);cell.textContent=text;r.append(cell);
    }
  }
  labels=results.map(r=>r.tag);
  row(['Mätvärde',...labels],'th');
  function metric(label,fn){row([label,...results.map(fn)]);}
  if(!quick){
    metric('Bildpar/s',v=>n(v.timing.fps,1));
    metric('P95 mellan par',v=>n(v.timing.p95,2)+' ms');
    metric('Längsta intervall',v=>n(v.timing.max,2)+' ms');
    metric('Över 50 ms',v=>n(v.timing.long));
  }
  if(current&&results.every(v=>v.completed)){
    if(!quick){
      metric('Färdiga par/s',v=>n(v.completed.end.fps,1));
      metric('P95 till båda svaren',v=>n(v.completed.p95,2)+' ms');
      metric('P99 till båda svaren',v=>n(v.completed.p99,2)+' ms');
      metric('Längsta tid till svar',v=>n(v.completed.max,2)+' ms');
      metric('Marginal vid P95',v=>n(v.completed.reserve,2)+' ms');
      metric('Intervall över 50 ms mellan svar',v=>n(v.completed.end.long));
      metric('60/60 med marginal',v=>v.completed.withinBudget==null?'Ej bedömt':v.completed.withinBudget?'Ja':'Nej');
      line('p','Målet är minst 59,5 färdiga par/s, P95 högst 11 ms av 16,67 ms, inga omtag eller stopp över 50 ms. Bedömningen kräver minst 360 par på identifierad hårdvara.');
    }
    metric('Shadermoduler i minnet',v=>n(v.moduleCount));
    metric('WebGPU-enhet',v=>v.shared?'Delad':'Separata');
  }
  metric('Ofullständiga par som ritades om',v=>n(v.retries||0));
  for(const [i,name] of ['Karta','Kamera 2'].entries()){
    const size=results[0].cameras[i].size;
    metric(name+' · '+size,v=>n(v.cameras[i].geometry[0].triangles)+' tri.');
    if(current){
      metric(name+' · skuggstorlekar',v=>Object.keys(v.cameras[i].shadowSizes).join(' / ')||'–');
      metric(name+' · återanvänd skuggpassning',v=>n(v.cameras[i].shadowFits));
      metric(name+' · begärd skuggåteranvändning',v=>n(v.cameras[i].shadowRequests));
    }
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
    const results=await compare({plan:$('#plan')?.value,mode:$('#scene').value,width:Number($('#width').value),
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
