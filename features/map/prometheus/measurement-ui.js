import {battleVerdict} from './battle-cadence.js';
import {cameras} from './pixi-camera.js';
import {presets} from './quality.js';
import {stageNames} from './frame-gaps.js';

const number=(n,d=1)=>n.toLocaleString('sv-SE',{minimumFractionDigits:d,maximumFractionDigits:d});
const el=(tag,text,css)=>{
  const node=document.createElement(tag);
  node.textContent=text;
  if(css)node.style.cssText=css;
  return node;
};
const note=text=>el('p',text,'margin:.5rem 0;color:#d4d8db;font-size:.88rem');
const names={duel:'Duell',action:'Övrig rörelse',idle:'Gard och vila',stress:'Åttafigursprov'};
const models={astrid:'Astrid',evalin:'Evalin',lyra:'Lyra',guard:'Skelettvakt',grave:'Gravgast',fire:'Eldsalamander'};
const gold='color:#f3d9a1';

function table(entries){
  const node=el('table','','width:100%;margin:.5rem 0;font-size:.86rem;font-variant-numeric:tabular-nums;border-collapse:collapse');
  function row(cells,tag='td'){
    const tr=node.insertRow();
    cells.forEach((v,i)=>tr.append(el(tag,v,'padding:.14rem .2rem;text-align:'+(i?'right':'left'))));
  }
  row(['Tid i ms','Antal','Median','P95','Max'],'th');
  for(const [name,value] of entries){
    if(value)row([name,value.samples,...[value.median,value.p95,value.max].map(n=>number(n,2))]);
  }
  return node;
}

function section(panel,name){
  const card=el('section','','padding:.85rem 0;border-top:1px solid #6b604b;line-height:1.4');
  card.append(el('strong',name,gold));
  panel.append(card);
  return card;
}
function result(row){
  if(!row.interval)return 'För få bilder i följd för att mäta bildtakt.';
  return number(row.fps)+' bilder/s · P95 '+number(row.interval.p95)+' ms · '+
    (row.interval.p99!=null?'P99 '+number(row.interval.p99)+' ms · ':'')+
    row.over50+' av '+row.interval.count+' intervall över 50 ms'+
    (row.missed!=null?' · korta hack '+row.short+' · uppskattat bortfall '+row.missed+' bilder'+
      (row.interval.count>row.interval.samples?' · längsta intervall i hela gruppen '+number(row.longest)+' ms':''):'');
}

function showWalks(panel,rows){
  if(!rows?.length)return;
  const box=section(panel,'Förflyttning per figurmodell');
  const views={map:'Karta',camera:'Kamera 2',pair:'Bildpar'};
  for(const model of new Set(rows.map(row=>row.model))){
    const group=el('details');
    group.open=true;
    group.append(el('summary',models[model],'cursor:pointer;'+gold));
    for(const row of rows){
      if(row.model!==model)continue;
      const {view,goal,interval,fps,short,over50,longest}=row;
      const name=views[view]+' · mål '+goal+' · ';
      const line=note(name+(interval?
        number(fps,2)+(view==='pair'?' par/s':' bilder/s')+' · '+interval.count+' intervall · P95 '+
        number(interval.p95,2)+' ms · P99 '+number(interval.p99,2)+' ms · max '+number(longest,2)+
        ' ms · korta hack '+short+' · över 50 ms '+over50:
        'För få bilder i följd på samma sträcka.'));
      if(short||over50)line.style.color='#ffca83';
      group.append(line);
    }
    box.append(group);
  }
  box.append(note('Bara inlämnade bilder under samma förflyttning jämförs. Bildpar kräver samma figur och bildpuls i båda vyerna med fysisk WebGPU och mål 60/60. Mätningen visar bildtakt. Fotfäste och rörelsens utseende granskas separat.'));
}

const invokers={control:'klick, tryck eller tangent',pan:'pekarrörelse eller rullning',
  workerMessage:'svar från bakgrundstråd',message:'meddelande',loaded:'inläsning',change:'ändring av värde eller storlek',
  'event-listener':'händelsehanterare','user-callback':'återanrop','resolve-promise':'asynkront svar',
  'reject-promise':'asynkront fel','classic-script':'skript','module-script':'modul',unknown:'okänd funktion'};
// Evidence from the exact interval. The longest CPU, GPU and frame times
// in the aggregate tables can come from three different submissions.
function observation(gap){
  const marks=[];
  if(gap.round||gap.fromRound){
    const change=gap.round&&gap.fromRound&&gap.round!==gap.fromRound;
    marks.push('runda '+(change?gap.fromRound+' → '+gap.round:gap.round||gap.fromRound));
  }
  const before=models[gap.fromMovement],after=models[gap.movement];
  if(before&&before===after)marks.push(before+' i rörelse');
  else{
    if(before)marks.push(before+' i rörelse före avbrottet');
    if(after)marks.push(after+' i rörelse efter avbrottet');
  }
  if(gap.mainThreadMs>0)marks.push('lång uppgift på huvudtråden överlappade '+number(gap.mainThreadMs)+' ms');
  for(const [key,ms] of Object.entries(gap.stages||{}).sort((a,b)=>b[1]-a[1]).slice(0,3)){
    marks.push(stageNames[key]+' '+number(ms)+' ms');
  }
  if(gap.script)marks.push('skript · '+(invokers[gap.scriptName]||gap.scriptName)+' · '+number(gap.script)+' ms');
  const context={outer:'huvudsidan',local:'stridsvyn'};
  if(gap.input)marks.push('indata i '+context[gap.inputOwner]+' · '+gap.inputName+' · bearbetning under intervallet '+number(gap.input)+' ms');
  const taskOwner=gap.parentTask>gap.task?gap.parentTaskOwner:gap.taskOwner;
  if(taskOwner)marks.push('lång uppgift i '+context[taskOwner]);
  if(gap.scriptOwner)marks.push('skriptet kördes i '+context[gap.scriptOwner]);
  if(gap.parentScript)marks.push('skript '+(gap.parentScriptOwner?'i '+context[gap.parentScriptOwner]:'registrerat av huvudsidan')+' · '+(invokers[gap.parentScriptName]||gap.parentScriptName)+' · '+number(gap.parentScript)+' ms');
  if(gap.layout)marks.push('från layoutstart till bildslut · '+number(gap.layout)+' ms');
  if(gap.parentLayout)marks.push('huvudsidan från layoutstart till bildslut · '+number(gap.parentLayout)+' ms');
  if(gap.pausedScript)marks.push('överlappande skript med synkron paus');
  if(gap.forcedScript)marks.push('överlappande skript med framtvingad layout');
  if(gap.db)marks.push(gap.db+' databassvar');
  if(gap.poll)marks.push('bakgrundskontroll av spelarvyn');
  if(gap.refresh)marks.push('inläsning av stridsdata startade');
  if(gap.heapWindow>0)marks.push('JS-minne '+(gap.heapDelta>0?'+':'')+number(gap.heapDelta/1048576,2)+' MiB på '+number(gap.heapWindow)+' ms');
  if(gap.longestPulse)marks.push('högst '+number(gap.longestPulse)+' ms mellan bildpulser');
  if(gap.queue)marks.push('kartkön upptagen vid '+gap.queue+' ritförsök');
  if(gap.queueMs)marks.push('observerad kötid '+(gap.queueApproximate?'cirka ':'')+number(gap.queueMs)+' ms för kartan');
  if(gap.camera2Busy)marks.push('Kamera 2 saknade ledig plats vid '+gap.camera2Busy+' ritförsök');
  if(gap.independent)marks.push('Kamera 2 ritade '+gap.independent+(gap.independent===1?' bild':' bilder')+' medan kartkön var upptagen');
  if(gap.spirit)marks.push('Lyra förberedde en eldelementar');
  if(gap.arrival)marks.push('Eldelementaren framkallades');
  if(gap.assets)marks.push('modeller laddades vid '+gap.assets+' ritförsök');
  if(gap.empty)marks.push('scenen var tom');
  if(gap.busy)marks.push(gap.busy+' överhoppade ritförsök');
  if(gap.cancel)marks.push(gap.cancel+' avbokade bildpulser');
  if(gap.map)marks.push('kartlagret ersattes');
  if(gap.resize)marks.push('bildytan ändrade storlek');
  if(gap.changed)marks.push('antalet figurer ändrades');
  if(gap.restart)marks.push('scenen startades om');
  if(!marks.length)return 'Ingen kompletterande observation.';
  const words=marks.join(' · ');
  return words[0].toLocaleUpperCase('sv-SE')+words.slice(1)+'.';
}

function showGaps(panel,data){
  if(!data||(!data.peaks.length&&!data.brief?.length&&!data.pauses))return;
  const {count,transitions,peaks,brief=[],pauses,pausedMs}=data;
  const worst=peaks[0]||brief[0];
  const label=gap=>gap.transition?names[gap.from]+' → '+names[gap.phase]:names[gap.phase];
  const card=section(panel,worst?'Längsta bildintervall · '+number(worst.ms)+' ms · '+label(worst):'Mätavbrott');
  if(worst){
    if(peaks.length){
      const late=peaks.filter(g=>g.longestPulse>50).length;
      const queued=peaks.filter(g=>g.queueMs>0).length;
      const busy=peaks.filter(g=>g.mainThreadMs>0).length;
      card.append(note('Visade kartintervall över 50 ms · '+peaks.length+'. Mer än 50 ms mellan bildpulser · '+
        late+'. Observerad kötid för kartan · '+queued+'. '+
        (data.observed?'Överlapp med lång uppgift på huvudtråden · '+busy+'. ':'Mätning av långa uppgifter saknas. ')+
        'Samma intervall kan ingå i flera grupper.'));
    }
    if(data.missed!=null){
      card.append(note('Uppskattat bortfall inom grupperna · '+number(data.missed,0)+' bilder. '+
        'Av dessa låg '+data.withQueue+' i intervall med upptagen kartkö och '+data.withMap+' i intervall med kartbyte. '+
        'Samma bild kan ingå i båda. Vid gruppbyte med samma måltakt tillkom '+data.transitionMissed+'.'));
    }
    if(data.missed&&data.shortLoss!=null)card.append(note('Uppskattat bortfall vid korta hack · '+data.shortLoss+
      ' bilder. Vid intervall över 50 ms · '+data.longLoss+' bilder. Gruppbyten är undantagna.'));
    const major=peaks.filter(g=>g.ms>=1000&&!g.transition);
    if(major.length)card.append(note('Bland de längsta intervallen var '+major.length+
      ' minst en sekund inom samma rörelse. Uppskattat bortfall där · '+number(major.reduce((n,g)=>n+(g.missed||0),0),0)+' bilder.'));
    card.append(note(observation(worst)));
    if(peaks.some(g=>g.heapWindow))card.append(note('JS-minnet är ett grovt stickprov som kan delas med andra sidor. En minskning bevisar inte att minnesstädning orsakade stoppet.'));
    if(peaks.some(g=>g.parentTask||g.parentScript))card.append(note('Huvudsidan och stridsvyn kan rapportera samma arbete. Tiderna ska inte summeras.'));
  }
  function details(list,title,within,between){
    if(!list.length)return;
    const detail=el('details',''),total=within+between;
    detail.append(el('summary',title+' · '+number(total,0),'cursor:pointer;'+gold));
    const status=number(within,0)+' inom samma rörelse och '+number(between,0)+' vid byten.';
    detail.append(note(status+' Byten redovisas separat från gruppernas bildtakt.'+
      (total>list.length?' De '+list.length+' längsta intervallen visas.':'')));
    detail.append(note('Tiden räknas från första bilden. CPU och GPU gäller bilden precis före intervallet. Flera händelser kan sammanfalla. Orsaken behöver verifieras.'));
    if(!data.observed)detail.append(note('Mätning av långa uppgifter på huvudtråden var inte tillgänglig.'));
    if(!data.loaf)detail.append(note('Webbläsaren gav inga uppgifter om skript vid långa bildintervall.'));
    for(const gap of list){
      const stamp=Number.isFinite(gap.measured)?' · mätstart +'+number(gap.measured/1000,3)+' s':'';
      const labelTime=number(gap.at/1000,2)+' s · '+label(gap)+' · '+number(gap.ms)+' ms'+
        (gap.pulse?' · puls '+gap.pulse+stamp:'');
      detail.append(el('strong',labelTime,'display:block;margin-top:.7rem'));
      if(gap!==worst)detail.append(note(observation(gap)));
      const parts=['CPU '+number(gap.cpu,2)+' ms',gap.gpu==null?'GPU-prov saknas':'GPU '+number(gap.gpu,2)+' ms'];
      if(!gap.transition)parts.push(gap.steady?'efter uppvärmning':'inklusive uppvärmning');
      detail.append(note(parts.join(' · ')));
    }
    card.append(detail);
  }
  details(peaks,'Intervall över 50 ms',count,transitions);
  details(brief,'Korta hack upp till 50 ms',data.short,data.shortTransitions);
  if(pauses){
    const labels={hidden:'Dold flik',scene:'Stängd scen',pause:'Annan paus'};
    const counts=Object.entries(data.reasons).filter(([,n])=>n).map(([k,n])=>labels[k]+' × '+n);
    card.append(note('Separata avbrott · '+counts.join(' · ')+' · totalt '+number(pausedMs/1000,2)+
      ' s · längsta '+number(data.maxPause/1000,2)+' s'));
  }
}

function sceneTable(row){
  return table([['Bildintervall',row.interval],['CPU-arbete',row.cpu],['GPU-tid',row.gpu],
    ['GPU · solens skuggpass',row.sunPass],['GPU · eldens skuggpass',row.firePass],
    ['GPU · uppdatera skugga',row.gpuRefresh],['GPU · återanvänd skugga',row.gpuReuse]]);
}

function showPulses(box,t){
  const mode={serial:'ett par i taget',overlap:'överlapp',split:'överlapp på separata enheter',separate:'fristående',mixed:'blandat'}[t.mode];
  box.append(note('Köschema · '+(mode||'okänt')+' · påbörjade kartbilder med föregående närbild kvar i kön '+t.overlapped+
    ' · bildpar räddade på samma puls '+t.recovered+'.'));
  box.append(note('När kartan fick vänta under rörelse återstod svar för enbart kartan vid '+t.waitingMap+
    ' pulser, enbart Kamera 2 vid '+t.waitingLens+' och båda vid '+t.waitingBoth+
    '. Okänd fördelning '+t.waitingOther+'. Kamera 2 nekades plats vid '+t.missedLens+' pulser.'));
  box.append(note('Begränsningar i Kamera 2 · rörelse '+t.limitedMotion+' · vila '+t.limitedRest+
    '. Räknar aktiverat läge även när inga synliga detaljer påverkas.'));
  box.append(table([['Puls till start',t.starts],['Puls till inlämning av karta',t.mapSubmit],
    ['Puls till inlämning av Kamera 2',t.lensSubmit],['Puls till kartans svar i bildpar',t.mapDone],
    ['Puls till svar från Kamera 2 i bildpar',t.lensDone]]));
  box.append(note('Mellan bildpar · '+t.short+' intervall på 25–50 ms och '+t.long+' över 50 ms.'));
  const delay=v=>Number.isFinite(v)?number(v,2):'–';
  for(const [title,rows] of [['Längsta intervall från 25 ms',t.worst],['Längst väntan på båda svaren',t.receipts]]){
    if(!rows.length)continue;
    const detail=el('details','');
    detail.append(el('summary',title,'cursor:pointer;'+gold),note('Tid från mätstart och sedan ms från pulsen. '+
      'Vid ett långt intervall visas pulsen efter luckan. Varje vy visar inlämning / svar. Ett streck betyder att tidsstämpeln saknas.'));
    for(const f of rows)detail.append(note('Puls '+f.pulse+' vid '+number(f.at/1000,3)+' s · '+delay(f.ms)+
      ' ms · start '+delay(f.start)+' · karta '+delay(f.board)+' / '+delay(f.mapDone)+
      ' · Kamera 2 '+delay(f.lens)+' / '+delay(f.lensDone)+(f.retry?' · omförsök':'')));
    box.append(detail);
  }
}

function showModelPeak(card,row){
  if(!row.modelsAtPeak?.length)return;
  const parts=row.modelsAtPeak.map(({model,triangles,background})=>
    models[model]+(background?' i bakgrunden':'')+' '+number(triangles,0));
  card.append(note('Bilden med flest figurtrianglar ('+number(row.peakTriangles,0)+') · '+parts.join(' · ')));
}

function showGroup(panel,row,free,paired){
  const pixi=row.backend.startsWith('PixiJS');
  const label=pixi?row.backend:'Tidigare visning · '+row.backend;
  const card=section(panel,names[row.phase]+' · '+label);
  const size=row.width?row.width+(row.height?' × '+row.height:'')+' px':'';
  const config=[row.frames+' bilder',free&&pixi?(paired?'60 vid samtidiga aktiva vyer · annars fri bildtakt':'fri bildtakt'):row.goal?'mål '+row.goal+' bilder/s':'',
    size?'senaste bild '+size:'',row.actors?row.actors+(row.actors===1?' figur':' figurer'):''];
  if(row.camera){
    config.unshift(cameras[row.camera]);
    if(row.drawn!==row.actors)config.push(row.drawn+' i bild');
    if(row.triangles)config.push(number(row.triangles,0)+' figurtrianglar');
    if(row.adapterLabel)config.push(row.adapterLabel);
    if(row.board151)config.push('MAX optimerad på kartan');
  }
  if(row.software)card.append(note('Mjukvarurendering upptäckt. Detta prov mäter inte ett fysiskt grafikkort.'));
  card.append(note(config.filter(Boolean).join(' · ')));
  showModelPeak(card,row);
  if(row.sunSize)card.append(note('Solskugga · senast '+row.sunSize+' × '+row.sunSize+
    ' px · återanvändning begärd för '+row.sunReuse+' av '+row.frames+' bilder.'));
  if(row.culledFrames)card.append(note('Utanför bild · '+row.culledFrames+' av '+row.frames+
    ' bilder. Huvudkameran hoppade över i snitt '+number(row.totalCulledTriangles/row.frames,0)+
    ' ogenomskinliga figurtrianglar per bild.'));
  if(row.shadowSkippedFrames)card.append(note('Skuggor utanför bild · '+row.shadowSkippedFrames+' av '+row.frames+
    ' bilder. Solens skuggkarta hoppade över i snitt '+number(row.totalCulledShadowTriangles/row.frames,0)+
    ' figurtrianglar per bild.'));
  card.append(el('p',result(row),'margin:.35rem 0;font-weight:600'));
  card.append(sceneTable(row));
  if(row.gpuRefresh||row.gpuReuse)card.append(note('GPU-proven delas upp efter begärd uppdatering eller återanvändning av solskuggan. Tiden gäller hela Pixi-ritningen. Annat i scenen kan också variera.'));
  if(pixi){
    if(!row.method)card.append(note('GPU-tid saknas. Ingen kompatibel tidsmätare var tillgänglig.'));
    else card.append(note('GPU · '+row.method+' · '+(row.gpu?.count||0)+' av '+row.attempts+' prov giltiga.'));
    if(row.steady.interval){
      const detail=el('details','');
      detail.append(el('summary','Efter 2 s uppvärmning','cursor:pointer;'+gold),note(result(row.steady)));
      detail.append(sceneTable(row.steady));
      if(free)detail.append(note(paired?'Jämför samma rörelse, kameror och upplösning med båda vyerna aktiva.':'Jämför Astrid MAX och Film med fri bildtakt vid samma upplösning, kameravinkel och antal figurer.'));
      else if(row.steady.interval.count<60)detail.append(note('Färre än 60 intervall. Mät fler bilder före jämförelse med Labb 05.'));
      else if(row.phase==='stress'||row.software){
        detail.append(note('Jämförelsen med Labb 05 kräver ett fullföljt prov på fysisk GPU med samma kameravinkel, upplösning och antal figurer.'));
      }else if(row.goal===60){
        const {fps,interval,over50}=row.steady;
        const near=fps>=57&&interval.p95<=18.5&&over50<=.01*interval.count;
        detail.append(note('Gränser för bildflyt i Labb 05 · '+(near?'uppnådda':'ej uppnådda')+
          ' i den här gruppen. Minst 57 bilder/s, P95 högst 18,5 ms och högst 1 % över 50 ms.'));
      }
      card.append(detail);
    }else if(row.interval)card.append(note('För få sammanhängande bilder efter uppvärmning. Alla bilder ingår ovan.'));
  }
}

export function showReport(panel,report,stats){
  const groups=report.scene||[];
  const label=presets[stats?.mode]?.label;
  const free=stats?.mode==='max3d'||stats?.free;
  const title=label?'Bildflyt i DEV · '+label:'Bildflyt i DEV';
  panel.append(el('strong',title,'font-size:1.16rem'));
  if(report.parries?.length){
    const box=section(panel,'Pareringar · lokala slag under mätningen');
    for(const row of report.parries){
      box.append(note((row.enemy?'Fiender':'Övriga')+' · FV '+row.fv+' · '+row.ok+' av '+row.count+
        ' lyckade ('+Math.round(100*row.ok/row.count)+' %) · T20 1–20 i ordning · '+row.faces.join(' ')));
    }
  }
  const events=report.events;
  if(events&&(Object.values(events).some(Boolean)||groups.some(row=>row.backend?.startsWith('PixiJS')))){
    panel.append(note('3D under mätningen · starter '+events.start+' · stängningar '+events.stop+
      ' · flikpauser '+events.suspend+' · kartomritningar med bevarad 3D '+events.rebind+
      ' · omritningar där föregående 3D-bild släpptes '+(events.flat||0)+
      ' · försök med WebGL 2 '+events.retry+' · växlingar till reservvisning '+events.fallback+
      ' · påbörjade dueller '+events.duel));
  }
  if(events?.queue||report.camera2)panel.append(note('Kamera 1 · kartkön upptagen vid '+(events?.queue||0)+' ritförsök.'));
  const queue=report.queue;
  if(queue?.recovered)panel.append(note('Kartan hann lämna in '+queue.recovered+' försenade bilder före nästa bildpuls.'))
  if(queue?.count)panel.append(note('Observerad kötid för kartan · '+queue.count+' avslutade väntetider · totalt '+
    number(queue.total)+' ms · som längst '+number(queue.max)+' ms.'+
    (queue.approximate?' '+queue.approximate+' uppskattades vid nästa kontroll.':'')+
    ' Väntan kan omfatta arbete på huvudtråden.'));
  if(report.coverage){
    const {samples,held,rows}=report.coverage;
    const card=section(panel,'Figurer i mobilens kartvy');
    card.append(note(number(samples,0)+' GPU-bilder kontrollerade · föregående bild återanvänd '+held+' gånger.'));
    for(const [i,row] of rows.entries()){
      card.append(note((i+1)+'. '+models[row.model]+' · '+row.loss+' bortfall · '+
        row.empty+' tomma av '+row.samples+' prov.'));
    }
    card.append(note('Vi kontrollerar täckning nära figurernas mitt före visning. En figur utanför bilden eller nära kanten kan sakna prov. Bortfall betyder ett tomt prov där föregående visade bild hade täckning i samma stilla vy. Figurer kan överlappa. Skärmens slutbild mäts inte.'));
  }
  const reasons={room:'rum eller sikt',drop:'fallanimation',roster:'ändrad uppsättning',size:'bildstorlek',
    model:'modell eller skala',position:'position',equipment:'utrustning'};
  const changes=Object.entries(report.releases||{}).map(([k,n])=>reasons[k]+' × '+n);
  if(changes.length)panel.append(note('Släppta 3D-bilder · '+changes.join(' · ')));
  if(report.delivery){
    const d=report.delivery,box=section(panel,'PROMETHEUS 172 · rörelse i båda vyer');
    const verdict={within:'Inlämning och köer inom tidsmålen. Bildkvalitet granskas separat.',
      miss:'Ett tidsmål eller visningskrav missades. Kontrollera även fond, begränsningar, kamerabyten och pareringar.',
      pending:'Köbesked saknas vid mätstopp.',
      insufficient:'För ett jämförbart prov behövs minst 60 s rörelse, fysisk WebGPU och oförändrade vyer med mål 60.'};
    box.append(note(verdict[battleVerdict(report)]));
    box.append(note(number(d.duration/1000,1)+' s · '+d.both+' av '+d.planned+' planerade bildpar'+
      (d.fps!=null?' · '+number(d.fps,2)+' par/s':'')+' · enbart karta '+(d.board-d.both)+
      ' · enbart Kamera 2 '+(d.lens-d.both)+' · ingen '+d.neither+'.'));
    box.append(note('Omförsök '+d.retried+' · självständiga närbilder '+d.independent+
      ' · uppskattade tillfällen under köstopp '+d.inferred+' · ändrad konfiguration '+d.changes+'.'));
    if(d.config){
      const [,w,h,terrain,objects,retry]=d.config.split('/');
      box.append(note('Karta '+w+' × '+h+' · terräng '+terrain+' · objekt '+objects+
        ' · omförsök '+(retry==='true'?'på':'av')+'.'));
    }
    if(d.intervals)box.append(note('P99 mellan bildpar '+number(d.intervals.p99,2)+' ms · längsta intervall '+
      number(d.peak,2)+' ms · över 50 ms '+d.slow+'.'));
    if(d.intervals||d.raf||d.latency)box.append(table([['Webbläsarens puls',d.raf],
      ['Mellan inlämnade par',d.intervals],['Puls till båda svaren',d.latency]]));
    box.append(note('Kamera 2'+(d.cssWidth?' · fönster '+d.cssWidth+' × '+d.cssHeight+' CSS-px':'')+
      ' · lins i rörelse '+d.settling+' · begränsade bilder '+d.limited+
      ' · fond under arbete '+d.placeholder+' · reservfond '+d.fallback+' · frånkopplad rityta '+d.missingSurface+'.'));
    const names={active:'60 i rörelse',idle:'15 i vila',hardware:'hårdvara',profile:'profil',board:'kartans rytm',backend:'renderare',reduced:'minskad rörelse'};
    if(d.trace)showPulses(box,d.trace);
    const rates=Object.entries(d.reasons).map(([k,v])=>names[k]+' × '+v);
    if(rates.length)box.append(note('Vald takt och skäl till lägre takt · '+rates.join(' · ')));
    box.append(note('Avser schemalagda pulser vid rörelse i Kamera 2. Vid tidigt köstopp används föregående rörelsebeslut. Helt uteblivna webbläsarpulser syns i intervallen. Skärmens slutbild mäts inte.'));
  }
  showWalks(panel,report.walks);
  if(report.pairs){
    const {submitted,cost,long}=report.pairs;
    const box=section(panel,'Karta och Kamera 2 · samtidig rörelse i WebGPU');
    box.append(note(number(cost?.count||0,0)+' av '+number(submitted,0)+' bildpar besvarade vid mätstopp · '+long+' över 50 ms.'));
    if(cost){
      box.append(table([['Start till båda svaren',cost]]));
      box.append(note('Marginal vid P95 · '+number(1000/60-cost.p95,2)+' ms av 16,67 ms. Målet är minst 5,67 ms kvar.'));
    }
    box.append(note('Samma bildpuls med mål 60/60. Tiden inkluderar CPU, kö och återanrop. Närbilder med ett lyckat kartomförsök på samma puls ingår. Vilobilder, separata bildpulser och skärmens slutbild ingår inte.'));
  }
  if(report.camera2){
    const c=report.camera2,box=section(panel,'Kamera 2 · separat mätning');
    for(const row of c.profiles||[]){
      const profile=row.mode==='max3d'?'MAX':row.mode==='real3d'?'3D Realism':row.mode==='base3d'?'BAS':'Okänd profil';
      const details=[profile,row.backend,row.software?'mjukvarurendering':'',
        number(row.frames,0)+(row.frames===1?' bild':' bilder')];
      if(row.peakTriangles!=null)details.push('som mest '+number(row.peakTriangles,0)+' figurtrianglar'+
        (row.drawnAtPeak==null?'':' ('+row.drawnAtPeak+(row.drawnAtPeak===1?' figur)':' figurer)')));
      if(row.extrasAtPeak!=null)details.push('varav '+row.extrasAtPeak+(row.extrasAtPeak===1?' statist':' statister')+
        ' med '+number(row.backgroundTrianglesAtPeak,0)+' trianglar');
      if(row.backend==='WebGPU')details.push(row.paired?'samma WebGPU-enhet som kartan':'separat WebGPU-enhet');
      if(row.backend==='WebGL2')details.push('egen WebGL2-kontext');
      box.append(note(details.filter(Boolean).join(' · ')));
      showModelPeak(box,row);
    }
    if(c.profiles?.length>1)box.append(note('Totalt '+number(c.frames,0)+' bilder. Tider och bildtakt nedan gäller alla lägen tillsammans.'));
    box.append(note((c.width?'Senaste bild '+c.width+' × '+c.height+' px · ':'')+
      (report.delivery?.trace?.mode&&report.delivery.trace.mode!=='separate'?'Kamera 2 nekades plats vid ':'Egen kö upptagen vid ')+c.busy+' ritförsök · '+(c.independent||0)+(c.independent===1?' bild':' bilder')+
      ' medan kartkön var upptagen'+(c.yielded?' · avstod i reservläge '+c.yielded+(c.yielded===1?' gång':' gånger'):'')+'.'));
    if(c.motion)box.append(note('Under rörelse · '+number(c.motion.fps)+' bilder/s · '+
      c.motion.fast+' bilder med mål 60 bilder/s. Vila har mål 15 bilder/s.'));
    if(c.motion?.longest)box.append(note('Under hela rörelsemätningen · '+c.motion.over50+' av '+
      number(c.motion.interval.count,0)+' intervall över 50 ms · längsta '+number(c.motion.longest)+' ms.'+
      (c.motion.interval.p99!=null?' P99 '+number(c.motion.interval.p99,2)+' ms.':'')));
    if(c.frames)box.append(table([['Bildintervall i rörelse',c.motion?.interval],['CPU-arbete',c.cpu],['GPU-tid',c.gpu],
      ['GPU · solens skuggpass',c.sunPass],['GPU · eldens skuggpass',c.firePass]]));
    if(c.frames&&!c.gpu)box.append(note('GPU-prov för Kamera 2 saknas.'));
  }
  if(report.combat){
    const {map,camera,wounds,rolls}=report.combat;
    const box=section(panel,'Strid på den här datorn');
    box.append(note('3D-attacker på kartan '+map+' · i Kamera 2 '+camera+' · träffbilder '+wounds));
    for(const row of report.combat.parries||[]){
      const title=row.failed?'Misslyckade pareringsförsök':'Lyckade pareringar';
      for(const view of ['map','camera']){
        if(view==='camera'&&!camera&&!report.camera2?.frames)continue;
        const seen=row[view];
        box.append(note(title+' · '+(view==='map'?'Karta':'Kamera 2')+' · gard '+seen.raised+
          ' · kontakt '+seen.contact+' · båda momenten i ordning '+seen.complete+' av '+row.total+
          (seen.recovered?' · återhämtade efter väntan '+seen.recovered:'')));
      }
    }
    const audit=report.combat.audit;
    if(audit){
      box.append(note('Gard före kontakt i båda vyerna '+audit.both+' · utan återställning '+audit.natural+
        ' · även återgång '+audit.follow+' · kontakt utan föregående gard '+audit.reverse+'.'));
      box.append(note('Bekräftade synliga försvar i stridsloggen '+audit.expected+' · varken gard eller kontakt i någon vy '+audit.unseen+
        '. Även pågående försvar som först ses vid ritning ingår. En stängd eller dold kamera kan sakna bilder.'));
    }
    const labels={attack:'Attack',defence:'Försvar',body:'Träffområde',damage:'Skada',magic:'Magi'};
    for(const row of rolls)box.append(note(labels[row.phase]+' · '+row.frames+' av '+row.results+' resultat kvar i bild efter två bildpulser'));
    box.append(note('Lokalt under mätningen. Räknar unika attacker som lämnats till grafiken och synliga resultatfält. Skärmens slutliga bild mäts inte.'));
  }
  if(report.board){
    const card=section(panel,'Kartans och panelernas HTML');
    card.append(table([['Omritning',report.board]]));
    card.append(note('Tiden för att bygga och ersätta stridsvyn mäts separat från 3D-bilderna.'));
  }
  const visuals=['diceFocus','diceFire'];
  const waits=visuals.filter(k=>report.stages?.[k]).map(k=>[stageNames[k],report.stages[k]]);
  if(waits.length)section(panel,'Visuell respons').append(table(waits));
  const rowsFor=dice=>Object.entries(report.stages||{}).filter(([key])=>!visuals.includes(key)&&key.startsWith('dice')===dice)
    .map(([key,v])=>[stageNames[key],v]);
  const stages=rowsFor(false),rolls=rowsFor(true);
  if(report.textures?.length){
    const box=section(panel,'Långsammaste texturstarterna i WebGPU');
    for(const t of report.textures)box.append(note((t.lens?'Kamera 2':'Karta')+' · T'+t.id+
      ' · '+t.kind+' · '+t.width+'×'+t.height+' · '+t.format+
      (t.samples>1?' · MSAA ×'+t.samples:'')+(t.mips>1?' · '+t.mips+' mipnivåer':'')+
      (t.part?' · '+({...models,mist:'dis',vignette:'vinjett',sky:'himmel',floor:'golv',coin:'ARCANE-mynt'})[t.part]:'')+
      (t.resize?' · fondbyte':t.warm?' · förberedelse':' · ritning')+(t.pulse?' · puls '+t.pulse:'')+' · efter '+number(t.at/1000,3)+' s · '+number(t.ms,2)+' ms'));
    box.append(note('Upp till åtta starter från 1 ms. Tiden räknas från mätstart. Samma T-nummer avser samma källa under mätningen. Tiden på huvudtråden kan inkludera väntan på drivrutinen.'));
  }
  if(rolls.length){
    const detail=el('details');
    detail.append(el('summary','Tärningar · lokal tid','cursor:pointer;'+gold),table(rolls),
      el('p','RPC-start inkluderar kötid. Landning inkluderar väntan på tidigare tärningar. Tiderna överlappar.'));
    panel.append(detail);
  }
  if(stages.length){
    const detail=el('details','');
    detail.append(el('summary','Arbete på huvudtråden','cursor:pointer;'+gold),table(stages),
      note('Synkront arbete per steg. Stegen kan överlappa. Tider för nätverk och GPU ingår inte.'));
    panel.append(detail);
  }
  if(!groups.length&&!report.webglWorker){
    panel.append(note('Inga kartbilder registrerades. Starta mätningen när figurerna syns.'));
    return;
  }
  if(report.duel.last){
    panel.append(note('Duell · '+report.duel.gpu+' GPU-bilder och '+report.duel.cpu+' CPU-bilder. Varje renderare redovisas separat.'));
  }else if(events?.duel)panel.append(note('Duellen startade men ingen bildruta från den registrerades.'));
  else if(!groups.some(row=>row.phase==='stress'))panel.append(note('Ingen duell registrerades. Mät från före hugget tills rörelsen är klar.'));
  showGaps(panel,report.gaps);
  for(const phase of Object.keys(names)){
    for(const row of groups)if(row.phase===phase)showGroup(panel,row,free,report.pairs);
  }
  if(report.roundTrip||report.put){
    const card=section(panel,'Tidigare duellvisning · överföring');
    card.append(table([['Tur och retur',report.roundTrip],['Bildkopiering',report.put]]));
  }
  if(report.webglWorker){
    const card=section(panel,'Separat WebGL-lager · magi och andra rörelser');
    card.append(table([['Bildintervall',report.webglInterval],['Arbetstråd',report.webglWorker],
      ['Till kartan',report.webglTrip],['GPU-tid',report.gpu]]));
    if(report.webglInterval)card.append(note(report.webglLate+' av '+report.webglInterval.count+
      ' intervall tog över 1,5 gånger rörelsens målintervall.'));
    if(!report.gpu)card.append(note('Ingen giltig GPU-tid för detta lager.'));
  }
  const info=el('details','','margin:.35rem 0 1rem');
  info.append(el('summary','Så mäts bildflytet','cursor:pointer;'+gold));
  info.append(note('Bildtakt bygger på intervall mellan inlämnade bilder i samma rörelse. P95 är tiden som 95 % av proverna ryms inom. Värdena visar lokal rendering i webbläsaren.'));
  info.append(note('Bortfall uppskattas genom att avrunda varje intervall till närmaste antal bildperioder vid måltakten, 60 bilder/s för MAX. Korta hack är intervall upp till 50 ms där minst en bild beräknas saknas. Skärmens faktiska visning mäts inte.'));
  if(report.gaps?.peaks?.length||report.gaps?.brief?.length){
    info.append(note('En bildpuls är ett anrop från webbläsaren. Kötid mäts från första nekade ritförsök till observerad ledig plats. Den kan även omfatta väntan på huvudtråden.'));
    info.append(note('För varje avbrott visas de längsta uppmätta överlappningarna med ett steg, en huvudtrådsuppgift på minst 50 ms och ett skript när webbläsaren ger sådana data. Endast kända funktionsnamn visas.'));
  }
  if(report.raf){
    info.append(note('Bildpuls visar hur ofta webbläsaren anropade animationen under en duell. Färre bilder kan ha ritats.'));
    info.append(table([['Bildpuls',report.raf]]));
  }
  if(groups.some(row=>row.backend?.startsWith('PixiJS'))){
    info.append(note('PixiJS · CPU omfattar förberedelse och inlämning. GPU mäts för ungefär var sjätte bild när stödet finns. Mobilens efterföljande figurkontroll ingår inte i GPU-tiden. Ofärdiga och ogiltiga GPU-prov utelämnas. Tiderna överlappar och ska inte summeras.'));
    info.append(note('Översikten inkluderar uppvärmning. Mätningen efter uppvärmning börjar två sekunder efter den första bilden med respektive renderare.'));
  }
  info.append(note('Tabellerna visar upp till '+number(report.sceneLimit,0)+' senaste prover per rad i scenen och '+report.limit+
    ' för bildpuls och separata lager. Bildtakt och långa intervall avser hela mätperioden i respektive grupp.'));
  panel.append(info);
}

// Mounted only in the DEV parent toolbar. Nothing is persisted or uploaded.
// A view switch must also cancel a pending dialog while GPU queries drain.
export function measurementButton(toolbar,getEngine){
  const button=el('button','Mät flyt');
  button.type='button';button.className='btn';
  toolbar.append(button);
  let running,panel,serial=0;
  function close(){panel?.remove();panel=null;}
  function end(){
    ++serial;close();
    const report=running?.stop();
    running=null;button.textContent='Mät flyt';button.setAttribute('aria-pressed','false');
    button.title='Starta en lokal mätning av 3D i DEV';
    return report;
  }
  function show(report,stats){
    close();
    panel=el('dialog','','max-width:min(94vw,39rem);width:100%;box-sizing:border-box;max-height:86dvh;overflow:auto;background:#182529;color:#f1e7d0;border:1px solid #b39257;border-radius:10px;padding:1rem;font:15px/1.45 system-ui');
    panel.setAttribute('aria-label','Bildflyt i DEV');
    if(report)showReport(panel,report,stats);
    else panel.append(el('strong','Bildflyt i DEV'),note('Öppna en vanlig DEV-strid med 3D och rörelser påslagna för att mäta.'));
    const dismiss=el('button','Stäng');
    dismiss.type='button';dismiss.className='btn';dismiss.onclick=()=>panel.close();
    panel.addEventListener('close',event=>{if(panel===event.target)close();});
    panel.append(dismiss);document.body.append(panel);panel.showModal();
  }
  end();
  button.addEventListener('click',async()=>{
    const engine=getEngine?.();
    if(running){
      const capture=running,stats=engine?.stats();
      running=null;end();
      const ticket=serial;
      const report=capture.finish?await capture.finish():capture.stop();
      if(ticket===serial)show(report,stats);
      return;
    }
    if(!engine?.measurement||engine.stats().mode==='flat'||engine.stats().reason)return show(null);
    ++serial;
    running=engine.measurement;running.start();
    button.textContent='Stoppa och visa';button.title='Avsluta mätningen och visa tiderna';
    button.setAttribute('aria-pressed','true');
  });
  return end;
}
