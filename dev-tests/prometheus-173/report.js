import {presets} from '../../features/map/prometheus/quality.js';
import {compare,labels,lightingChanges} from './plan.js';

const decimal=new Intl.NumberFormat('sv-SE',{maximumFractionDigits:2});
const signed=new Intl.NumberFormat('sv-SE',{maximumFractionDigits:2,signDisplay:'exceptZero'});
const n=value=>Number.isFinite(value)?decimal.format(value):'–';
const delta=value=>Number.isFinite(value)?signed.format(value):'–';

function el(tag,text){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  return node;
}

function status(row){
  if(row.incomplete)return 'Ofullständig scen';
  if(row.pixels?.some(p=>p.changed>0))return 'Bildproven skiljer sig';
  if(row.invalid)return 'Ogiltiga tidsprov';
  if(!row.hardware)return 'Hårdvara ej bekräftad';
  if(row.limited)return 'Begränsad bildkvalitet';
  if(row.verdict==='pending')return 'Kösvar saknas';
  if(!row.pairs)return 'En kamera';
  if(row.verdict==='within')return 'Tidsmålet 60/60 nått';
  if(row.verdict==='miss')return 'Tidsmålet missat';
  return 'Otillräckligt underlag';
}

function table(row){
  const wrapper=el('div'),table=el('table'),head=el('thead'),body=el('tbody');
  wrapper.className='scroll';
  wrapper.append(table);
  table.append(head,body);
  const views=row.pairs?[row.map,row.lens,row.pairs]:[row.map];
  function line(label,values,header=false){
    const tr=el('tr');
    (header?head:body).append(tr);
    [label,...values].forEach((value,i)=>{
      const cell=el(header||!i?'th':'td',value);
      if(header||!i)cell.scope=header?'col':'row';
      tr.append(cell);
    });
  }
  line('Mått',row.pairs?['Karta','Närbild','Par']:['Karta'],true);
  let settings;
  try{settings=JSON.parse(row.settings);}catch{/* Äldre resultat kan sakna inställningar. */}
  function config(name,values){
    line(name,views.map((_,i)=>values[i]??'–'));
  }
  config('Profil',[presets[settings?.profile]?.label,presets[settings?.lens]?.label]);
  config('Bildstorlek (px)',row.dimensions??[]);
  config('Figurtrianglar',[n(row.triangles),n(row.lensTriangles)]);
  config('Solskuggans sida (px)',[n(row.sun),n(row.lensSun)]);
  if(row.pixels)config('Ändrade pixlar / totalt (3 prov)',row.pixels.map(p=>n(p.changed)+' / '+n(p.total)));
  for(const [name,key] of [
    ['Bilder eller par/s','fps'],['Inlämnade','frames'],['Kösvar','answers'],['Missade','missed'],
    ['Intervall P95 (ms)','p95'],['Intervall P99 (ms)','p99'],['Längsta intervall (ms)','max'],
    ['25–50 ms','short'],['Över 50 ms','over50']
  ])line(name,views.map(v=>n(v[key])));
  for(const [name,key] of [
    ['CPU','cpu'],['Ritstart till svar','response'],['Puls till svar','latency'],
    ['GPU','gpu'],['Solskugga','sun'],['Eldskugga','fire']
  ])line(name+' P95 (ms)',views.map(v=>{
    const metric=v[key];
    return metric?n(metric.p95)+' ('+n(metric.count)+')':'–';
  }));
  return wrapper;
}

function detail(row,index){
  const data=row.pairs??row.map;
  const title=(index+1)+'. '+row.stage+' · '+labels[row.key];
  const rate=n(data.fps)+(row.pairs?' par/s':' bilder/s');
  const node=el('details');
  node.append(el('summary',[title,rate,'P95 '+n(data.p95)+' ms',status(row)].join(' · ')));
  node.append(el('p',[n(row.elapsed/1000)+' s',row.hardware?'WebGPU på hårdvara':'Hårdvara ej bekräftad',
    'Planerade pulser '+n(row.planned),'Uteblivna pulser '+n(row.missedPulses),
    'Full kö '+n(row.blocked)].join(' · ')),table(row));
  return node;
}

function comparison(rows){
  const trial=compare(rows);
  if(!trial)return;
  const complete=rows.slice(1).every(r=>r.pixels?.length===(r.pairs?2:1)&&r.pixels.every(p=>p.total>0));
  const images=!complete?'Bildprov saknas':trial.images?'Identiska bildprov':'Bildproven skiljer sig';
  const drift='Skillnad mellan Bystrid-körningarna '+n(trial.drift*100)+' %';
  if(!trial.comparable||!complete)return el('p',['J · Ej jämförbart',images,drift,
    'Kontrollera hårdvara, tid, inställningar och kösvar. Högsta tillåtna avvikelse är 10 %.'].join(' · '));
  const rate=delta(trial.delta)+(rows[1].pairs?' par/s':' bilder/s');
  return el('p',['J · REBIRTH mot snittet av två Bystrid-körningar',rate,
    delta(trial.slow)+' intervall över 50 ms',drift,images].join(' · '));
}

export function report(root,rows){
  root.replaceChildren();
  if(!rows.length)return;
  const result=comparison(rows.slice(-3));
  if(result)root.append(result);
  for(const item of lightingChanges(rows)??[]){
    const change=item.drift?'För stor variation mellan kontrollproven.':
      delta(item.fps)+' bilder/s · GPU-median '+delta(item.gpu)+' ms jämfört med omgivande kontrollprov';
    root.append(el('p','F · '+labels[item.key]+' · '+change));
  }
  root.append(el('p','Takten mäter inlämnade bilder. Ett par kräver båda kamerorna på samma bildpuls. Kösvar visar när webbläsaren bekräftar att GPU-arbetet är klart. Skärmens visningstid mäts inte.'));
  root.append(...rows.map(detail));
  root.append(el('p','P95 och P99 anger tiden som 95 respektive 99 % av mätningarna ryms inom. Antal mätvärden står inom parentes. Streck betyder att värde saknas. För par räknas det sista svaret och summan av GPU-tiderna från samma puls.'));
}
