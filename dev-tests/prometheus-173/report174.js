import {gpuTime} from './max175.js';
import {stages174} from './plan174.js';

const decimal=new Intl.NumberFormat('sv-SE',{maximumFractionDigits:2});
const signed=new Intl.NumberFormat('sv-SE',{maximumFractionDigits:2,signDisplay:'exceptZero'});
const n=v=>Number.isFinite(v)?decimal.format(v):'–';
const delta=v=>Number.isFinite(v)?signed.format(v):'–';
function add(host,tag,value,cls){
  const node=document.createElement(tag);
  if(value!==undefined)node.textContent=value;
  if(cls)node.className=cls;
  host.append(node);return node;
}
function table(host,cols,values){
  const t=add(add(host,'div','','scroll'),'table');
  const top=add(add(t,'thead'),'tr');
  for(const name of cols)add(top,'th',name);
  const rows=add(t,'tbody');
  for(const list of values){
    const tr=add(rows,'tr');
    list.forEach((value,i)=>add(tr,i?'td':'th',value));
  }
}
function imageText(proof,camera){
  if(!proof?.valid)return 'Bildprov saknas';
  if(proof.baseId==null)return 'Referens sparad';
  const values=proof.samples.filter(p=>p.camera===camera).map(p=>p.delta);
  if(!values.length||!values.every(Boolean))return 'Ej jämförbar';
  const sum=k=>values.reduce((v,p)=>v+p[k],0);
  return sum('changed')?n(sum('changed'))+' ändrade px · medelfel '+n(sum('mae')/values.length):'Pixelidentisk';
}
export function details(host,r){
  const box=add(host,'details');
  const fps=r.pairs??r.map;
  const title=(r.id+1)+'. '+r.title+' · '+(r.dual?'K1 + K2':'K1');
  add(box,'summary',title+' · '+(r.error?'avbrutet':n(fps.fps)+(r.dual?' par/s':' fps')));
  if(r.error){add(box,'p',r.error);return;}
  add(box,'p',r.dimensions.join(' och ')+' px · '+n(r.elapsed/1000)+' s · '+n(r.planned)+
    ' planerade · '+n(r.blocked)+' köstopp · '+n(r.missedPulses)+' uteblivna pulser · '+r.queue);
  const warnings=[!r.hardware&&'mjukvara',r.invalid&&'ogiltiga tider',r.limited&&'begränsad vy',
    r.incomplete&&'ofullständiga bilder',fps.answers!==fps.frames&&'utestående kvitton'].filter(Boolean);
  if(warnings.length)add(box,'p',warnings.join(' · '),'warn174');
  table(box,['Vy','fps','Svar / bilder','P95','P99','>50 ms','CPU¹','GPU¹','GPU P95','Sol¹','Eld¹','Svar P95'],
    [r.map,r.lens,r.pairs].filter(Boolean).map((s,i)=>[['K1','K2','Par'][i],n(s.fps),
      s.answers+' / '+s.frames,n(s.p95),n(s.p99),s.over50,n(s.cpu?.median),n(s.gpu?.median),
      n(s.gpu?.p95),n(s.sun?.median),n(s.fire?.median),n(s.response?.p95)]));
  add(box,'p','Figurtrianglar i sista bilden · '+[r.triangles,r.lensTriangles].slice(0,r.dual?2:1).map(n).join(' / '));
  if(r.study==='maxPair'||r.study==='hybrid176'||r.study==='lens177'||r.study==='hero178'){
    if((r.study==='lens177'||r.study==='hero178')&&r.proof)
      for(const camera of [1,2])add(box,'p','K'+camera+' · '+imageText(r.proof,camera));
    if(r.study==='hybrid176'){
      add(box,'p',r.queue==='independent'?'Separata kögränser':'Gemensam kögräns');
      if(r.part!=='G')for(const camera of [1,2])add(box,'p','K'+camera+' · '+imageText(r.proof,camera));
      if(r.warmTurn)add(box,'p','Förberedelse av vändningen · '+n(r.warmTurn.ms)+' ms · Lyra i bild vid '+n(r.warmTurn.firstLyra)+' ms');
      if(r.experiment)add(box,'p',n(r.experiment.sharedContacts)+' delade markkontakter under mätminuten');
    }
    const {peakMap,peakLens,peakPair}=r.trace??{};
    add(box,'p','Flest figurtrianglar · K1 '+n(peakMap)+' · K2 '+n(peakLens)+' · samma bildpar '+n(peakPair));
    for(const [label,run] of [['Första varvet',r.first],['Mätning',r]]){
      if(!run?.pairs)continue;
      const s=run.pairs;
      add(box,'p',label+' · '+n(s.fps)+' par/s · maxintervall '+n(s.max)+' ms · '+s.missed+' missade par · '+s.over50+' intervall över 50 ms');
      if(run.trace?.gaps.length)table(box,['Från (s)','Till (s)','Längd (ms)','Köstopp','Före','Efter'],
        run.trace.gaps.map(g=>[n(g.from/1000),n(g.to/1000),n(g.ms),g.blocked,g.before??'Start',g.after??'Slut']));
    }
    return;
  }
  if(r.proof)for(const camera of r.dual?[1,2]:[1])add(box,'p','K'+camera+' · '+imageText(r.proof,camera));
  const e=r.experiment;
  if(e?.layers)add(box,'p','GAIA · mark '+n(e.layers.ground)+' · växter '+n(e.layers.plants)+' · objekt '+n(e.layers.objects));
  if(e?.visualCandidate)add(box,'p',n(e.staticCasters)+' statiska skuggkastare · bakning '+n(e.bakeMs)+' ms');
  if(e?.mapContacts!=null)add(box,'p','Delade markkontakter · '+n(e.sharedContacts)+' av '+n(e.lensContacts));
}
export function report174(host,data){
  if(data.study==='maxPair')return report175(host,data);
  if(data.study==='splitPlants')return splitReport(host,data);
  const {verified,complete,options,rows,changes,bottlenecks,endurance}=data;
  host.replaceChildren();
  const heading=options.short?'Funktionstest · ingen prestandabedömning':
    !complete?'Delresultat · '+rows.length+' av '+data.expected+' prov insamlade':
    verified?'J · 60/60 inom mätgränserna med identiska bildprov':'J · 60/60 med bibehållen bildkvalitet är inte verifierat';
  add(host,'h3',heading);
  const last=rows.find(r=>r.part==='J'&&r.key==='candidate');
  if(last?.pairs){
    add(host,'p','Kandidat · '+n(last.pairs.fps)+' par/s · P95 '+n(last.pairs.p95)+' ms · '+n(last.pairs.missed)+' saknade par');
    const j=changes.find(d=>d.part==='J');
    add(host,'p',j?.reason??(j?.images===true?'Båda kamerornas tre bildprov och kontrollen är pixelidentiska.':
      j?.images===false?'Minst ett bildprov avviker i kandidaten eller kontrollen.':'Bildkontroll saknas.'));
  }
  if(!options.short){
    const solo=rows.find(r=>r.key==='solo');
    if(solo?.map)add(host,'p','Kartan ensam · '+n(solo.map.fps)+' fps · GPU-median '+n(solo.map.gpu?.median)+' ms · målet är 16,67 ms per bildpar.');
    if(endurance)add(host,'p','Första till sista minuten · '+delta(endurance.percent)+' % par/s · GPU '+delta(endurance.gpu)+' ms · P95 '+delta(endurance.p95)+' ms.');
    add(host,'h3','Störst uppmätt minskning av GPU-tid');
    if(bottlenecks.length){
      const list=add(host,'ol');
      for(const row of bottlenecks.slice(0,4))
        add(list,'li',row.part+' · '+row.title+' · '+delta(row.gpu)+' ms · '+delta(row.fps)+' fps');
    }else add(host,'p','Ingen säker rangordning från C–E.');
    add(host,'p','Varje variant jämförs med medelvärdet av omgivande referenser. Effekterna överlappar och kan inte adderas. E använder Film och F använder Realism.');
  }
  add(host,'p','Tider i ms. ¹ Median. Streck betyder att värde saknas. Varje bildpar kräver båda vyer under samma puls. Mätningen avser inlämning och kökvitton, inte skärmens slutbild.');
  for(const [part,title] of Object.entries(stages174)){
    const group=rows.filter(r=>r.part===part);
    if(!group.length)continue;
    add(host,'h3',part+' · '+title+' · '+group[0].config.profile);
    if(part==='B')add(host,'p','K1 jämförs vid 1014 px med låst detaljnivå och skuggbudget.');
    if(part==='F')add(host,'p','Bakningen påverkar även fyllnadsljuset. Statiska skuggor på figurer och rörligt gräs kan saknas.');
    const deltas=changes.filter(d=>d.part===part);
    if(deltas.length&&!options.short)table(host,['Variant','Δ fps','Δ GPU¹','Δ P95','Kontroll'],
      deltas.map(d=>[d.title,delta(d.fps),delta(d.gpu),delta(d.p95),d.reason??
        (d.images===true?'Identiska bildprov':d.images===false?'Bildskillnad':'BFGHJ'.includes(part)?'Bildprov saknas':'Tidsjämförelse')]));
    for(const r of group)details(host,r);
  }
}

function splitReport(host,data){
  host.replaceChildren();
  const {rows,reason,referenceFps,delta:diff}=data;
  const b=rows[1];
  add(host,'h3','Två WebGPU-enheter · växtlighet');
  if(reason)add(host,'p',reason,'warn174');
  else{
    add(host,'p','Utan växtlighet · '+n(b.pairs.fps)+' par/s mot '+n(referenceFps)+
      ' med växtlighet i snitt. Skillnad '+delta(diff.fps)+' par/s · GPU-median '+delta(diff.gpu)+
      ' ms · P95 '+delta(diff.p95)+' ms · latens P95 '+delta(diff.latency)+' ms.');
    add(host,'p',data.withinTarget?'60/60 inom tidsgränserna i provet utan växtlighet.':'60/60 uppnåddes inte utan växtlighet.');
  }
  if(data.split)add(host,'p','Två separata WebGPU-enheter med egna kögränser i alla tre prov.');
  if(data.masked)add(host,'p','Dolda växtmeshar före siktsortering · K1 '+b.experiment.hidden+
    ' · K2 '+b.lensExperiment.hidden+'. Växtlagren var dolda vid alla ritningar i mittenprovet ('+
    b.experiment.measuredFrames+' i K1 och '+b.lensExperiment.measuredFrames+' i K2).');
  const valid=rows.filter(r=>!r.error&&r.pairs);
  if(valid.length)table(host,['Prov','Par/s','P95','GPU¹','Latens P95','Köstopp','>50 ms','Max'],
    valid.map(r=>[r.title,n(r.pairs.fps),n(r.pairs.p95),n(r.pairs.gpu?.median),n(r.pairs.latency?.p95),
      r.blocked,r.pairs.over50,n(r.pairs.max)]));
  add(host,'p','Tider i ms. ¹ Median. Bildpar räknas vid inlämning under samma puls. Latens mäts fram till kökvitto. Bildskillnader förväntas när växtlagren döljs.');
  for(const r of rows)details(host,r);
}

function report175(host,data){
  const {rows,results,reason,options,drift}=data;
  host.replaceChildren();
  const valid=rows.filter(r=>!r.error&&r.pairs);
  const passed=results.filter(s=>s.withinTarget).length;
  add(host,'h3',options.short?'Kort funktionstest':reason?'MAX + MAX · '+rows.length+' av '+data.expected+' prov':
    'MAX + MAX · '+passed+' av '+data.expected+' prov klarade 60/60');
  if(reason)add(host,'p',reason,'warn174');
  if(drift)add(host,'p','Förändring mellan första och sista provet · '+delta(drift.fps)+' % par/s'+
    (drift.gpu===null?' · GPU-tid saknas':' · '+delta(drift.gpu)+' % GPU-tid'));
  if(valid.length){
    add(host,'p',valid[0].adapter+' · K1 och K2 i MAX · upplösning i pixlar · tider i ms');
    table(host,['Prov','Karta','Närbild','K1 fps','K2 fps','Par/s','GPU¹','P99','Max','Missade par','60/60'],
      valid.map(r=>[r.id+1,...r.dimensions,n(r.map.fps),n(r.lens.fps),n(r.pairs.fps),n(gpuTime(r.pairs)),
        n(r.pairs.p99),n(r.pairs.max),r.pairs.missed,results[r.id].withinTarget===null?'–':results[r.id].withinTarget?'Ja':'Nej']));
    add(host,'p','¹ Median av uppmätt GPU-tid för samma bildpar. P99 och max gäller tid mellan bildpar. Ett streck betyder att underlag saknas.');
    for(const s of results)if(s.reason&&!options.short&&!rows[s.id]?.error)
      add(host,'p','Prov '+(s.id+1)+' · '+s.reason,'warn174');
    if(!options.short){
      add(host,'h3','Första varvet och följande minut');
      table(host,['Prov','Första 20 s · par/s','Max','Ofullständiga¹','Följande 60 s · par/s','Max','>50 ms²','Svar P95²','Köstopp²'],
        valid.map(r=>[r.id+1,n(r.first?.pairs?.fps),n(r.first?.pairs?.max),n(r.first?.incomplete),n(r.pairs.fps),n(r.pairs.max),
          r.pairs.over50,n(r.pairs.response?.p95),r.blocked]));
      add(host,'p','¹ Antal ritförsök där båda vyerna inte blev klara under första varvet. ² Gäller följande minut. Gränsen för svarstid P95 är 11 ms. Ett enda missat bildpar räcker för att missa 60/60.');
    }
    add(host,'p','Mätningen räknar inlämnade bildpar och kökvitton. Öppna ett prov för att se de längsta avbrotten och vad som hände i striden.');
  }
  for(const r of rows)details(host,r);
}

export {add,table,n,delta};
