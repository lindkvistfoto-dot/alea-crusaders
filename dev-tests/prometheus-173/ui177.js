import {add,table,n,delta,details} from './report174.js';
import {plan177} from './plan177.js';
import {gpuTime} from './max175.js';

const names={shadow:'E · skuggkastare',reuse:'F · ledtransformer',frustum:'H · synfält'};
export function setup177(){
  const el=sel=>document.querySelector(sel);
  document.body.classList.add('max175','hybrid176','lens177');
  document.title='Kamera 2 i MAX · PROMETHEUS 177 · ALEA';
  el('header small').textContent='ALEA / PROMETHEUS 177';
  el('h1').textContent='Kamera 2 i MAX';
  el('.setup').innerHTML=`
    <div class="row"><h2>Realism + MAX i Skelettbyn</h2><a class="labLink" href="?plan=176">Till 176</a></div>
    <p>En WebGPU-enhet, separata kögränser. Båda kamerorna följer samma strid. Målet är 60 bildpar per sekund.</p>
    <fieldset id="settings"><label>Serie<select id="duration">
      <option value="full">Hela A–J · ${plan177().length} prov</option>
      <option value="short">Kort funktionstest · ${plan177({short:true}).length} s plus laddning</option>
    </select></label></fieldset>
    <div class="actions"><button id="all" class="gold">Starta 177 A–J</button>
    <button id="stop" disabled>Stoppa</button></div><p id="hint"></p>`;
  el('#guide').innerHTML=`<small>Bildkvalitet först</small>
    <h2>Hur mycket tid tar närbilden?</h2>
    <p>I A–D döljs en figur eller del i taget mellan två kontrollprov. Ett skydd täcker närbilden under dessa mätningar. Kartan fortsätter som vanligt.</p>
    <p>Från E visas hela striden. Vi testar att hoppa över onödiga ritjobb och förbereder tre övergångar där spelet tidigare hackat.</p>
    <p>I och J kräver oförändrade pixlar i åtta bildprov per kamera. Det långa provet tar tre minuter. Slutprovet körs mellan två minuter med oförändrad MAX.</p>
    <p>Håll fliken synlig och välj <strong>Spara JSON</strong> när körningen är klar.</p>`;
  const cover=el('#cover');
  cover.innerHTML='<span>GAIA 144 · åtta figurer</span><strong>Provschema</strong>';
  table(cover,['Steg','Kamera 2','Jämförelse'],[
    ['A','Åtta MAX-närbilder','En figur i taget'],['B','Lyra','Hår, kropp och kläder'],
    ['C','Astrid','Rustning, svärd och sköld'],['D','Bakgrund','Figurer bakom huvudmotivet'],
    ['E','Solskugga','Vilka objekt kan bidra?'],['F','Animerad geometri','Återanvändning av ledtransformer'],
    ['G','Övergångar','Första varvet med och utan extra förberedelse'],
    ['H','Synfält','Geometri utanför bild'],['I','Långprov','Nio varv i följd'],['J','Slutkontroll','Före, under och efter']
  ]);
  add(cover,'p','Karta 1014 × 1014 · Närbild 883 × 660 · Solskugga i MAX 4096 × 4096');
  const label=el('#hardware'),original=label.textContent;
  navigator.gpu?.requestAdapter({powerPreference:'high-performance'}).then(adapter=>{
    const info=adapter?.info,name=[info?.vendor,info?.architecture].filter(Boolean).join(' ');
    if(name&&label.textContent===original)label.textContent='WebGPU · '+name;
  }).catch(()=>{});
}
function gap(run,key){
  return n(run?.trace?.turns.find(t=>t.transition===key)?.ms);
}
export function report177(host,data){
  const {options,rows,results,verified,complete,target,change,selection}=data;
  host.replaceChildren();
  add(host,'h3',options.short?'Kort funktionstest':!complete?'Delresultat · '+rows.length+' av '+data.expected:
    verified?'60/60 med oförändrade bildprov i I och J':'Realism + MAX · 60/60 är inte verifierat');
  if(data.reason)add(host,'p',data.reason,'warn174');
  const measured=rows.filter(r=>!r.error&&r.pairs);
  if(target)add(host,'p','I och J · '+n(target.fps)+' bildpar/s · '+n(target.frames)+' av '+n(target.planned)+
    ' planerade par. Åtta bildprov per kamera stämde med E.');
  if(change&&!change.reason)add(host,'p','J mot omgivande kontrollprov · '+delta(change.fps)+' par/s · '+
    delta(-change.savedMs)+' ms GPU-tid i K2.');
  if(measured.length){
    add(host,'p',(measured[0].adapter||'WebGPU')+' · Tider i ms. GPU-kolumnerna visar medianer. Streck betyder att underlag saknas.');
    const quality=measured.filter(r=>!r.diagnosis);
    if(quality.length)table(host,['Steg','Prov','K1 fps','K2 fps','Par/s','P95','Max','GPU K1','GPU K2','Sol K2','Bortfall','Bildprov','60/60'],
      quality.map(r=>{
        const pass=results[r.id].withinTarget;
        return [r.part,r.title,n(r.map.fps),n(r.lens.fps),n(r.pairs.fps),n(r.pairs.p95),n(r.pairs.max),
          n(gpuTime(r.map)),n(gpuTime(r.lens)),n(r.lens.sun?.median),n(r.pairs.missed),
          !r.proof?'–':!r.proof.valid?'Saknas':r.key==='reference'?'Referens':r.proof.identical?'Lika':'Avviker',
          pass==null?'–':pass?'Ja':'Nej'];
      }));
    if(!options.short&&quality.length){
      add(host,'h3','Val inför långprovet');
      add(host,'p','Extra förberedelse av övergångar ingår. Positiv besparing betyder kortare GPU-tid i K2.');
      table(host,['Ändring','Sparad tid','Par/s, ändring','Vald','Anmärkning'],
        selection.tests.map(c=>[names[c.key],n(c.savedMs),delta(c.fps),c.enabled?'Ja':'Nej',c.reason||'']));
      const transitions=quality.filter(r=>r.first);
      if(transitions.length){
        add(host,'h3','Längsta bildintervall i första varvet');
        table(host,['Prov','Förberedelse','Evalin 2,59 s','Vändning 8,45 s','Lyra 13,48 s','Ofullständiga par'],
          transitions.map(r=>[r.title,n(r.warmTurn?.ms),gap(r.first,'evalin'),gap(r.first,'turn'),
            gap(r.first,'lyra'),n(r.first.incomplete)]));
      }
    }
    if(data.costs?.length){
      add(host,'h3','Vad kostar figurerna i K2?');
      add(host,'p','Uppskattad skillnad i GPU-tid mellan full bild och utelämnad geometri. Mätningarna överlappar och ska inte summeras.');
      table(host,['Steg','Utelämnad geometri','Berörda bilder','GPU-tid i ms','Anmärkning'],
        data.costs.map(c=>[c.part,c.title,n(rows[c.id].diagnostic?.affectedFrames),n(c.savedMs),c.reason||'']));
    }
    add(host,'p','60/60 gäller kompletta bildpar och kökvitton i I och J. Mätningen slutar innan bilden visas på skärmen.');
  }
  for(const [i,r] of rows.entries()){
    if(results[i]?.reason)add(host,'p',r.part+' · '+r.title+' · '+results[i].reason,'warn174');
    if(r.failures?.length&&!r.error)add(host,'p',r.part+' · Laddningen lyckades vid andra försöket.');
  }
  for(const r of rows)details(host,r);
}
