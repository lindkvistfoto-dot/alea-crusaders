import {add,table,n,delta,details} from './report174.js';
import {profileName,stepName} from './plan176.js';
import {gpuTime} from './max175.js';

export function setup176(){
  const el=sel=>document.querySelector(sel);
  document.body.classList.add('max175','hybrid176');
  document.title='Realism + MAX · PROMETHEUS 176 · ALEA';
  el('header small').textContent='ALEA / PROMETHEUS 176';
  el('h1').textContent='Realism + MAX';
  el('.setup').innerHTML=`
    <div class="row"><h2>Två kameror i Skelettbyn</h2><a class="labLink" href="?plan=175">MAX + MAX · 175</a></div>
    <p>En WebGPU-enhet. Varje kamera har egen kögräns utom i kontrollprov B.</p>
    <fieldset id="settings"><label>Serie<select id="duration">
      <option value="full">Hela A–J · 13 prov</option>
      <option value="short">Kort funktionstest · 26 s plus laddning</option>
    </select></label></fieldset>
    <div class="actions"><button id="all" class="gold">Starta 176 A–J</button>
    <button id="stop" disabled>Stoppa</button></div><p id="hint"></p>`;
  el('#guide').innerHTML=`<small>Mål / 60 bildpar per sekund</small>
    <h2>Hur jämnt flyter striden?</h2>
    <p>D, F, H och J upprepar huvudprovet med full bildkvalitet. Vi jämför också tre stillbilder per kamera med A.</p>
    <p>Vid 8,45 s vänder Astrid och Lyra syns i bakgrunden. Från D förbereder vi den övergången före tidtagningen.</p>
    <p>G jämför fyra profilpar med samma bildstorlek. Bara I halverar skuggans sidlängd i MAX. Det provet kan aldrig godkännas som huvudresultat.</p>
    <p>Första varvet på 20 s redovisas separat. Följande 60 s avgör resultatet. Välj Spara JSON efter körningen.</p>`;
  const cover=el('#cover');
  cover.innerHTML=`<span>GAIA 144 · åtta figurer</span><strong>Provschema</strong>`;
  table(cover,['Steg','Prov','Karta','Närbild'],[
    ['A–C','Kögränser','Realism','MAX'],
    ['D–F','Lyra och fotfäste','Realism','MAX'],
    ['G1–4','Fyra profilpar','Båda','Båda'],
    ['H–I','Solskugga i K2','Realism','MAX'],
    ['J','Slutkontroll','Realism','MAX']
  ]);
  add(cover,'p','Karta 1014 × 1014 · Närbild 883 × 660 (706 × 528 i G)');
  // Read only the same coarse WebGPU label the renderer reports. Do not
  // create a spare device or let this preliminary label replace a live one.
  const label=el('#hardware');
  const original=label.textContent;
  navigator.gpu?.requestAdapter({powerPreference:'high-performance'}).then(adapter=>{
    const info=adapter?.info;
    const name=[info?.vendor,info?.architecture].filter(Boolean).join(' ');
    if(name&&label.textContent===original)label.textContent='WebGPU · '+name;
  }).catch(()=>{});
}

const descriptions={ABC:'Separata kögränser jämfört med B',DEF:'Delat fotfäste i E',HIJ:'Mindre solskugga i I'};
export function report176(host,data){
  const {rows,results,options,target,verified,reason}=data;
  host.replaceChildren();
  add(host,'h3',options.short?'Kort funktionstest':verified?'Realism + MAX · 60/60 verifierat i fyra mätminuter':
    'Realism + MAX · 60/60 är inte verifierat');
  if(reason)add(host,'p',reason,'warn174');
  if(target)add(host,'p','D, F, H och J · '+n(target.min)+'–'+n(target.max)+' bildpar/s · '+
    n(target.frames)+' av '+n(target.planned)+' planerade par. Tre bildprov per kamera stämde med A.');
  if(data.drift)add(host,'p','Förändring från D till J · '+delta(data.drift.fps)+' % bildpar/s · '+
    (data.drift.gpu==null?'GPU-tid saknas':delta(data.drift.gpu)+' % GPU-tid'));
  const valid=rows.filter(r=>!r.error&&r.pairs);
  if(valid.length){
    add(host,'p',(valid[0].adapter||'WebGPU')+' · Tider i ms. GPU-kolumnerna visar medianer. P95 och max avser bildintervall.');
    table(host,['Steg','Karta','Närbild','K1 fps','K2 fps','Par/s','P95','Max','GPU K1','GPU K2','GPU par','Bortfall','60/60'],
      valid.map(r=>{
        const pass=results[r.id].withinTarget;
        return [stepName(r),profileName(r.config.profile),profileName(r.config.lens),
          n(r.map.fps),n(r.lens.fps),n(r.pairs.fps),n(r.pairs.p95),n(r.pairs.max),
          n(gpuTime(r.map)),n(gpuTime(r.lens)),n(gpuTime(r.pairs)),n(r.pairs.missed),
          r.part==='I'?'Skuggprov':pass==null?'–':pass?'Ja':'Nej'];
      }));
    add(host,'p','G använder samma upplösning för alla fyra profilpar. I testar en mindre skugga. Ett streck betyder att måttet eller underlaget saknas.');
  }
  for(const [i,r] of rows.entries()){
    if(r.attempts>1)add(host,'p',stepName(r)+' · Nytt laddningsförsök efter '+r.failures[0].error);
    if(!options.short&&results[i].reason)add(host,'p',stepName(r)+' · '+results[i].reason,'warn174');
  }
  if(valid.length&&!options.short){
    add(host,'h3','Förändring mot omgivande kontrollprov');
    for(const c of data.changes){
      add(host,'p',descriptions[c.parts]+' · '+(c.reason??(delta(c.fps)+' par/s · GPU '+delta(c.gpu)+
        ' ms · P95 '+delta(c.p95)+' ms · köstopp '+delta(c.blocked))));
    }
    add(host,'h3','När Astrid vänder vid 8,45 s');
    add(host,'p','Längsta bildintervall omkring vändningen (±100 ms) i varje varv. Första varvet ingår inte i mätminuten.');
    table(host,['Steg','Förberedd','Första 20 s','Ofullständiga par¹','Varv 1','Varv 2','Varv 3','K2 solskugga²','GPU sol K2'],
      valid.map(r=>[stepName(r),r.prewarm?(r.warmTurn?.lyraReady?'Ja':'Okänd'):'Nej',
        n(r.first?.trace?.turns?.[0]?.ms),n(r.first?.incomplete),...[0,1,2].map(i=>n(r.trace?.turns?.[i]?.ms)),
        n(r.lensSun),n(r.lens.sun?.median)]));
    add(host,'p','¹ Första 20 s. ² Sidlängd i pixlar i sista bilden. Huvudprovet kräver 4096 px genom hela mätminuten.');
    add(host,'p','60/60 kräver bland annat att varje planerat par skickas in utan köstopp, med svar P95 högst 11 ms. Mätningen slutar vid kökvittot. Stillbilderna täcker tre ögonblick per kamera.');
  }
  for(const r of rows)details(host,r);
}
