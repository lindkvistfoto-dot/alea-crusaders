import {add,table,n,delta,details} from './report174.js';
import {plan178} from './plan178.js';
import {corner178,active178} from './analysis178.js';
import {gpuTime} from './max175.js';

export function setup178(){
  const el=sel=>document.querySelector(sel);
  document.body.classList.add('max175','hybrid176','lens177','hero178');
  document.title='Hjältar i MAX · PROMETHEUS 178 · ALEA';
  el('header small').textContent='ALEA / PROMETHEUS 178';
  el('h1').textContent='Hjältar i MAX';
  el('.setup').innerHTML=`
    <div class="row"><h2>Evalin, Lyra och Astrid i Skelettbyn</h2><a class="labLink" href="?plan=177">Till 177</a></div>
    <p>Realism på kartan och MAX i kamera 2. Båda kamerorna använder samma WebGPU-enhet med separata kögränser.</p>
    <fieldset id="settings"><label>Serie<select id="duration">
      <option value="full">Hela A–J · ${plan178().length} prov</option>
      <option value="short">Kort funktionstest · ${plan178({short:true}).length} s plus förberedelser</option>
    </select></label></fieldset>
    <div class="actions"><button id="all" class="gold">Starta 178 A–J</button>
    <button id="stop" disabled>Stoppa</button></div><p id="hint"></p>`;
  el('#guide').innerHTML=`<small>Bildkvalitet först</small>
    <h2>Målet är 60 bildpar per sekund</h2>
    <p>I A–B och G täcks närbilden medan utvalda delar döljs för mätning. Alla figurer visas som vanligt i slutproven.</p>
    <p>Vi jämför 13 bilder från varje kamera med referensen. En enda ändrad pixel utesluter en optimering från slutproven.</p>
    <p>Vid 3,7 s dyker eldsalamandern upp bakom Evalin. I steg I mäts hacket på första varvet med och utan extra förberedelse.</p>
    <p>I J får de valda ändringarna klara tre minuter i sträck och ett nytt enminutsprov. Håll fliken synlig och välj <strong>Spara JSON</strong> när serien är klar.</p>`;
  const cover=el('#cover');
  cover.innerHTML='<span>GAIA 144 · åtta figurer</span><strong>Provschema</strong>';
  table(cover,['Steg','Motiv','Vad jämförs?'],[
    ['A–B','Evalin','Fjädrar, kropp, kläder, utrustning och skuggor'],
    ['C','Evalins skugga','Beräkna bara leder som påverkar formen'],
    ['D–E','Lyra','Hår och kläder var för sig'],
    ['F','Astrid','Hur rustningens geometri läses'],
    ['G','Bål under kläder','Vilka provbilder påverkas?'],
    ['H','Evalins rörelse','Samma pose för färg och skugga'],
    ['I','Första varvet','Bytet i bakgrunden vid 3,7 s'],
    ['J','Realism + MAX','Kontroll, långprov, upprepning och efterkontroll']
  ]);
  add(cover,'p','Karta 1014 × 1014 · Närbild 883 × 660 · Solskugga i MAX 4096 × 4096');
  const label=el('#hardware'),original=label.textContent;
  navigator.gpu?.requestAdapter({powerPreference:'high-performance'}).then(adapter=>{
    const info=adapter?.info,name=[info?.vendor,info?.architecture].filter(Boolean).join(' ');
    if(name&&label.textContent===original)label.textContent='WebGPU · '+name;
  }).catch(()=>{});
}

const sections={feathers:'Fjädrar',body:'Näbb, ögon, fjäll och hand',clothes:'Kläder och läder',equipment:'Mässing och spjut',unclassified:'Övrigt'};
function imageLabel(r){
  return !r.proof?'–':!r.proof.valid?'Saknas':r.key==='reference'?'Referens':r.proof.identical?'Lika':'Avviker';
}
export function report178(host,data){
  const {options,complete,results,verified,rows,selection,target,change}=data;
  host.replaceChildren();
  add(host,'h3',options.short?'Kort funktionstest':!complete?'Delresultat · '+rows.length+' av '+data.expected:
    verified?'60/60 med oförändrade bildprov i J':'Realism + MAX · 60/60 är inte verifierat');
  if(data.reason)add(host,'p',data.reason,'warn174');
  if(target)add(host,'p','J · '+n(target.fps)+' bildpar/s · '+n(target.frames)+' av '+n(target.planned)+
    ' planerade par. Båda körningarna matchade 13 bildprov per kamera.');
  if(change&&!change.reason)add(host,'p','Upprepningen jämfört med omgivande kontrollprov · '+delta(change.fps)+
    ' par/s · '+delta(-change.savedMs)+' ms GPU-tid i K2.');
  const measured=rows.filter(r=>!r.error&&r.pairs);
  if(measured.length){
    add(host,'p',(measured[0].adapter||'WebGPU')+' · Tider i ms. GPU-kolumnerna visar medianer. Streck betyder att underlag saknas.');
    const quality=measured.filter(r=>!r.diagnosis);
    if(options.short){
      table(host,['Steg','Prov','Aktiv vid förberedelse','Bildprov'],measured.map(r=>{
        const active=active178(r);
        return [r.part,r.title,active==null?'–':active?'Ja':'Ej bekräftad',imageLabel(r)];
      }));
    }else if(quality.length)table(host,['Steg','Prov','K1 fps','K2 fps','Par/s','P95','Max','GPU K1','GPU K2','Sol K2','Bortfall','Bildprov','60/60'],
      quality.map(r=>{
        const pass=results[r.id].withinTarget;
        return [r.part,r.title,n(r.map.fps),n(r.lens.fps),n(r.pairs.fps),n(r.pairs.p95),n(r.pairs.max),
          n(gpuTime(r.map)),n(gpuTime(r.lens)),n(r.lens.sun?.median),n(r.pairs.missed),imageLabel(r),
          pass==null?'–':pass?'Ja':'Nej'];
      }));
    const first=measured.find(r=>r.part==='A')?.diagnostic;
    if(first){
      add(host,'h3','Evalins MAX-modell');
      add(host,'p',n(first.surfaces.length)+' ritade ytor · högst '+n(first.peakTriangles)+' trianglar i en bild.');
      table(host,['Del','Trianglar som mest','I skuggpasset'],Object.entries(first.groups)
        .filter(([,g])=>g.peakTriangles>0).map(([k,g])=>[sections[k],n(g.peakTriangles),n(g.peakShadow)]));
    }
    if(data.costs?.length){
      add(host,'p','Skillnad när en del utelämnas. Tiderna överlappar och ska inte summeras.');
      table(host,['Del','GPU K2','Sol K2','Ändring par/s','Anmärkning'],
        data.costs.map(c=>[c.title,n(c.savedMs),n(c.sunMs),delta(c.fps),c.reason||'']));
    }
    if(quality.length&&!options.short){
      add(host,'h3','Val inför slutproven');
      add(host,'p','Positiva tider betyder kortare GPU-tid i K2. Närbild avser de bilder där hjälten är huvudmotiv.');
      table(host,['Ändring','Sparat i närbild','Hela striden','Ändring par/s','Vald','Anmärkning'],
        selection.tests.map(c=>[c.title,n(c.savedMs),n(c.all.savedMs),delta(c.all.fps),c.enabled?'Ja':'Nej',c.reason||c.all.reason||'']));
      const transitions=quality.filter(r=>r.first&&(r.part==='I'||r.part==='J'));
      if(transitions.length){
        add(host,'h3','Bytet bakom Evalin vid 3,7 s');
        add(host,'p','Längsta intervall inom ±100 ms från bytet. Första varvet ingår inte i övrig tidtagning.');
        table(host,['Prov','Förberedelse','Första varvet','Nästa varv','Max hela första varvet','Ofullständiga par'],
          transitions.map(r=>[r.title,n(r.warmTurn?.ms),n(corner178(r.first)),n(corner178(r)),
            n(r.first.pairs.max),n(r.first.incomplete)]));
      }
    }
    const audit=measured.filter(r=>r.part==='G');
    if(audit.length){
      add(host,'h3','Bål under kläder och rustning');
      add(host,'p','Endast diagnostik. Även osynliga ytor kan kasta synliga skuggor.');
      table(host,['Motiv','Utelämnade trianglar som mest','Ändrade pixlar i K2'],
        audit.map(r=>{
          const shots=r.proof?.samples.filter(s=>s.camera===2);
          const changed=r.proof?.valid&&shots.every(s=>s.delta)?shots.reduce((a,s)=>a+s.delta.changed,0):null;
          return [r.title,n(r.diagnostic?.peakRemoved),n(changed)];
        }));
    }
    add(host,'p','60/60 gäller kompletta bildpar och kökvitton i båda slutproven. Mätningen slutar innan bilden visas på skärmen.');
  }
  for(const [i,r] of rows.entries()){
    if(results[i]?.reason)add(host,'p',r.part+' · '+r.title+' · '+results[i].reason,'warn174');
    if(r.failures?.length&&!r.error)add(host,'p',r.part+' · Laddningen lyckades vid andra försöket.');
  }
  for(const r of rows)details(host,r);
}
