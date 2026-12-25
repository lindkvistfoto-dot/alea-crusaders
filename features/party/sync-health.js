import {rehearsalPanel} from './rehearsal-report.js';

function diagnostics({local,delivery}){
  if(!local)return [];
  const labels={queue:'Kö för slag',roll:'Dela slag',damage:'Spara skada',dice:'Tärning',turn:'Turbyte',move:'Rörelse',loss:'KP-förlust'};
  const times=Object.entries(local).map(([key,row])=>
    labels[key]+' · max '+row.max+' ms · '+row.late+'/'+row.count+' över 300 ms');
  const frames=Object.entries(delivery).map(([key,row])=>
    labels[key]+' · '+row.complete+'/'+row.total+' kompletta'+
    (row.complete?' · max '+row.max+' ms · '+row.late+' över 300 ms':''));
  return [
    ...(times.length?['SL · senaste minuten\n'+times.join('\n')]:[]),
    ...(frames.length?['Server till sista bildruta · senaste minuten\n'+frames.join('\n')+
      '\nKomplett när alla nyligen aktiva spelare har kvitterat samma händelse med kalibrerad tid.']:[])
  ];
}

export function renderHealth(box,health,people){
  if(box.hidden!==!health)box.hidden=!health;
  const notes=health?diagnostics(health):[];
  const output=rehearsalPanel(box,health,people,notes.join('\n\n'));
  if(!health)return;
  const name=id=>people.find(p=>p.owner===id)?.name||'Spelare';
  const rows=health.players,active=rows.filter(p=>!p.stale);
  const worst=active.reduce((best,p)=>p.ms!=null&&(!best||p.ms>best.ms)?p:best,null);
  const ok=rows.filter(p=>!p.problem).length;
  const short=worst?worst.ms+' ms':'–';
  const summary=box.querySelector('summary');
  const heading=(health.connecting?'Ansluter':health.connected?'Synk':'Avbrott')+' '+ok+'/'+rows.length+' · '+short;
  if(summary.textContent!==heading)summary.textContent=heading;
  box.classList.toggle('warn',!health.connecting&&(!health.connected||ok<rows.length));
  const text=[
    health.connecting?'Ansluter till stridskartan':health.connected?'Stridskartan · ansluten':'SL saknar direktanslutning',
    worst?'Längst tid senast · '+name(worst.id)+' · '+short:'Väntar på mätbara kvittenser',
    'Uppskattad tid från server till bildruta. Antalet gäller klienter som rapporterat de senaste två minuterna.',
    ...notes,
    ...rows.map(p=>name(p.id)+' · '+(p.stale?'ingen färsk kontakt':p.problem?'kontrollera synk':'kontakt')+
      ' · '+(p.ms==null?'–':p.ms+' ms')+'\n'+p.requests+' registrerade stridsanrop/min · '+p.rejoins+
      ' återanslutningar\nSenaste minuten · '+p.missing+' utan kvitto · '+p.late+' över 300 ms')
  ].join('\n\n');
  const body=output||box.querySelector('div');
  if(body.textContent!==text)body.textContent=text;
}
