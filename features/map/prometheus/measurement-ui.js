// Mounted only in the DEV parent toolbar. No polling, persistence or uploads.
export function measurementButton(toolbar,getEngine){
  const el=(tag,text)=>{
    const node=document.createElement(tag);node.textContent=text;return node;
  };
  const button=el('button','Mät flyt');
  button.type='button';button.className='btn';
  button.title='Starta en lokal mätning av 3D i DEV';
  toolbar.append(button);
  let running,panel;
  function close(){panel?.remove();panel=null;}
  function end(){
    close();
    const report=running?.stop();
    running=null;button.textContent='Mät flyt';button.setAttribute('aria-pressed','false');
    button.title='Starta en lokal mätning av 3D i DEV';
    return report;
  }
  function show(report,summary,stats){
    close();
    panel=el('dialog','');
    panel.setAttribute('aria-label','Bildflyt i DEV');
    panel.style.cssText='max-width:min(94vw,34rem);width:100%;box-sizing:border-box;max-height:86dvh;overflow:auto;background:#182529;color:#f1e7d0;border:1px solid #b39257;border-radius:10px;padding:1rem;font:15px/1.45 system-ui';
    panel.append(el('strong','Bildflyt i DEV'),el('p',summary));
    if(report){
      if(stats){
        const stage=stats.scene;
        if(stage?.backend)panel.append(el('p','PixiJS 3D · '+stage.backend+' · '+stage.actors+' figurer · '+stage.width+' px. Måltakt vid hugg är '+stage.fps+' bilder/s.'));
        const detail=stats.fps?'Måltakt för duellen · '+stats.fps+' bilder/s':'Duellen är i 2D-läge';
        const magic=stats.magic;
        const level=magic?.failed||magic?.level<0?'2D':['Låg','Mellan','Hög'][magic?.level];
        if(report.cpu){
          panel.append(el('p',stage?.backend?'CPU-tiden för PixiJS omfattar arbetet fram till att bilden skickats till grafikkortet.':detail+' vid stopp.'));
          const duel=report.duel;
          if(duel?.last)panel.append(el('p','Duell · '+duel.gpu+' GPU-bilder · '+duel.cpu+' CPU-bilder. Senaste bild · '+duel.last+' · '+duel.width+' px.'));
        }
        const why={
          low:'Sparläge använder CPU.',
          loading:'3D-modellen laddas fortfarande.',
          timeout:'Modellen hann inte laddas.',
          'gpu-load':'Modellen eller WebGL2 kunde inte laddas.',
          'gpu-slow':'Grafiktestet tog för lång tid. Duellen använder CPU.',
          'gpu-frame':'Ett grafikfel avbröt GPU-renderingen.'
        };
        if(!stage?.backend&&why[stats.gpuReason])panel.append(el('p','Astrid 77 · '+why[stats.gpuReason]));
        if(magic&&(report.webglWorker||magic.failed)){
          panel.append(el('p','WebGL för magi och övriga figurer vid stopp · '+level+' · '+magic.changes+' nivåbyten sedan start eller omstart.'));
        }
      }
      const table=el('table','');
      table.style.cssText='width:100%;font-size:13px;font-variant-numeric:tabular-nums';
      function row(cells,tag='td'){
        const tr=table.insertRow();
        cells.forEach((v,i)=>{
          const cell=el(tag,v);cell.style.textAlign=i?'right':'left';tr.append(cell);
        });
      }
      row(['Tid i ms','Antal','Median','P95','Max'],'th');
      for(const [key,label] of Object.entries({
        raf:'Duell · bildpuls',interval:'Duell · bildintervall',cpu:'Duell · CPU-arbete',
        roundTrip:'Duell · tur och retur',put:'Duell · bildkopiering',
        webglInterval:'WebGL · andra rörelser',webglWorker:'WebGL · arbetstråd',webglTrip:'WebGL · till kartan',gpu:'WebGL · GPU utanför duell'
      })){
        const sample=report[key];
        if(sample)row([label,sample.samples,...[sample.median,sample.p95,sample.max].map(n=>n.toFixed(1).replace('.',','))]);
      }
      if(report.cpu||report.webglWorker){
        panel.append(table);
        if(report.interval)panel.append(el('p','Långa intervall i duellen under hela provet · '+report.late+' av '+report.interval.count+' över 1,5 gånger målintervallet.'));
        if(report.webglInterval)panel.append(el('p','WebGL · '+report.webglLate+' av '+report.webglInterval.count+' intervall låg över 1,5 gånger målet för figurens rörelse.'));
        panel.append(el('p','P95 är tiden som 95 % av proverna ryms inom. Tabellen visar upp till '+report.limit+' senaste värden per rad. Tiderna överlappar och ska inte summeras.'));
      }
      const notes={
        none:'GPU-tid kräver en aktiv WebGL-rörelse med Lyra, Evalin eller Eldsalamandern. Astrids duell ingår i duelltiderna, även när WebGL2 används.',
        unavailable:'Webbläsaren saknar stöd för GPU-tid i denna vy.',
        pending:'Ingen giltig GPU-tid hann bli klar. Prova en längre WebGL-rörelse.'
      };
      if(report.webglWorker&&notes[report.gpuStatus])panel.append(el('p',notes[report.gpuStatus]));
    }
    const dismiss=el('button','Stäng');
    dismiss.type='button';dismiss.className='btn';dismiss.onclick=()=>panel.close();
    panel.addEventListener('close',event=>{if(panel===event.target)close();});
    panel.append(dismiss);document.body.append(panel);panel.showModal();
  }
  button.setAttribute('aria-pressed','false');
  button.addEventListener('click',()=>{
    const engine=getEngine?.();
    if(running){
      const report=end();
      show(report,report.cpu||report.webglWorker?
        'Lokala tider för aktiva rörelser. Bildintervall mäts vid uppdatering av kartlagret.':'Inga aktiva 3D-rörelser registrerades.',engine?.stats());
      return;
    }
    if(!engine?.measurement||engine.stats().mode==='flat'||engine.stats().reason)
      return show(null,'Öppna en vanlig DEV-strid med 3D och rörelser påslagna för att mäta.');
    running=engine.measurement;running.start();
    button.textContent='Stoppa och visa';button.title='Avsluta mätningen och visa tiderna';
    button.setAttribute('aria-pressed','true');
  });
  return end;
}
