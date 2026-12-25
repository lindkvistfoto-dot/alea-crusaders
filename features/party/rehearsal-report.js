// The export is built from a whitelist. Names, account keys, fight keys and
// future fields in the health envelope must never reach the downloaded file.
const fields=['seconds','frames','fps','p95','longest','gaps','busy','cameraFrames','cameraFps',
  'attacks','closeups','wounds','rolls','moves','requests','errors','rpcMax','receiveMax',
  'serverMax','late','measured','longTasks','taskMax'];
const value=n=>Number.isFinite(n)&&n>=0?n:null;
const pick=(data,keys)=>Object.fromEntries(keys.map(k=>[k,value(data?.[k])]));
function timing(rows,keys,fields){
  return Object.fromEntries(keys.filter(k=>rows?.[k]).map(k=>[k,pick(rows[k],fields)]));
}

export function reportSnapshot({rehearsal,players,delivery,local,connected}){
  const aliases=new Map(),tabs=new Map();
  function alias(id){
    if(!aliases.has(id))aliases.set(id,'Spelare '+(aliases.size+1));
    return aliases.get(id);
  }
  const devices=rehearsal.devices.map(({id,gm,age,stale,data})=>{
    const account=gm?'SL':alias(id);
    const view=1+(tabs.get(account)||0);
    tabs.set(account,view);
    return {account,view,age:value(age),stale:!!stale,hidden:data?.hidden===true,
      ...pick(data,fields)};
  });
  return {version:116,round:value(rehearsal.round),connected:!!connected,devices,
    lastMinute:{
      players:players.map(p=>({account:alias(p.id),stale:!!p.stale,problem:!!p.problem,
        ...pick(p,['ms','missing','late','requests','rejoins'])})),
      delivery:timing(delivery,['dice','move','turn','loss'],['total','complete','max','late']),
      local:timing(local,['queue','roll','damage'],['count','max','late'])
    }};
}

function download(report){
  const a=document.createElement('a');
  const json=JSON.stringify({...report,exportedAt:new Date().toISOString()},null,2);
  a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  a.download='Alea-116-runda-'+(report.round??'okänd')+'.json';
  try{a.click();}finally{setTimeout(()=>URL.revokeObjectURL(a.href),30000);}
}

const format=new Intl.NumberFormat('sv-SE',{maximumFractionDigits:1});
const n=v=>v==null?'–':format.format(v);
const ms=v=>v==null?'–':n(v)+' ms';
function duration(seconds){
  if(seconds==null)return '–';
  return Math.floor(seconds/60)+' min '+Math.floor(seconds%60)+' s';
}
function el(parent,tag,text){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  parent.append(node);
  return node;
}
function set(node,text){
  if(node.textContent!==text)node.textContent=text;
}

// Update numbers in place, keeping keyboard focus and horizontal scroll.
function grid(parent,title,labels){
  const wrapper=el(parent,'section');
  wrapper.tabIndex=0;
  wrapper.setAttribute('aria-label',title);
  const table=el(wrapper,'table');
  el(table,'caption',title);
  const row=el(el(table,'thead'),'tr');
  for(const label of labels)el(row,'th',label).scope='col';
  const body=el(table,'tbody');
  return (rows,values)=>{
    wrapper.hidden=!rows.length;
    while(body.rows.length>rows.length)body.deleteRow(-1);
    rows.forEach((item,i)=>{
      const tr=body.rows[i]||body.insertRow();
      const cells=values(item,i);
      if(!tr.cells.length){
        el(tr,'th').scope='row';
        for(let j=1;j<labels.length;j++)tr.insertCell();
      }
      cells.forEach((v,j)=>{
        const cell=tr.cells[j];
        const warning=Array.isArray(v);
        cell.classList.toggle('warn',warning);
        set(cell,warning?v[0]:v);
      });
    });
  };
}

function openReport(panel){
  const dialog=el(panel.host,'dialog');
  dialog.className='rehearsal';
  dialog.setAttribute('aria-label','Bildflyt och synk');
  const top=el(dialog,'header');
  const title=el(top,'div');
  const round=el(title,'small');
  el(title,'h2','Bildflyt och synk');
  const close=el(top,'button','Stäng');
  close.type='button';
  close.onclick=()=>dialog.close();
  const content=el(dialog,'article');
  el(content,'p','Svep tabellerna i sidled för fler mätvärden.').className='swipe-hint';
  const pending=el(content,'p');
  const views=grid(content,'Sedan stridsvyn öppnades',
    ['Vy','Kontakt','Synlig tid','Karta · fps','Kamera 2 · fps','P95','Över 50 ms','Längsta intervall']);
  el(content,'p','Bildtakt avser inlämnade bilder. Kamera 2 mäts under rörelse. P95 uppskattar hur lång tid 95 % av bildintervallen på kartan ryms inom. Streck betyder att mätvärde saknas.');
  const events=grid(content,'Visade händelser',
    ['Vy','Kartbilder','Kamera 2-bilder','Anfall på kartan','Anfall i kamera 2','Kroppsträffar i kamera 2','Slag','Förflyttningar']);
  const latency=grid(content,'Tärningar och serveranrop',
    ['Vy','Mottagning till bild · max','Server till bild · max','Över 300 ms av mätta slag','Anrop','RPC-fel','RPC · max']);
  el(content,'p','Tiderna gäller starten av ett kast. Följdslag som väntar på ett tidigare kast räknas bara i antalet slag och i synkkvittenserna. Server till bild uppskattas med kalibrerad klocka vid första bildtillfället.');
  const stalls=grid(content,'Belastning',
    ['Vy','Upptagen grafikkö','Huvudtråd ≥ 50 ms','Längsta uppgift']);
  const recent=grid(content,'Synk per spelare',
    ['Spelare','Senaste tid','Utan kvitto/min','Över 300 ms/min','Anrop/min','Återanslutningar']);
  const notes=el(content,'p');
  const foot=el(dialog,'footer');
  el(foot,'span','Under strid i DEV delas sammanställda mätvärden automatiskt med SL. Exporten saknar namn och kontouppgifter.');
  const save=el(foot,'button','Spara JSON');
  save.type='button';
  save.onclick=()=>download(reportSnapshot(panel.health));
  function update(){
    const report=reportSnapshot(panel.health);
    const {devices,connected}=report;
    const fresh=new Set(panel.health.rehearsal.devices.filter(d=>!d.stale).map(d=>d.id));
    const waiting=panel.health.players.filter(p=>!p.stale&&!fresh.has(p.id));
    pending.hidden=!waiting.length;
    set(pending,waiting.length?'Färska mätvärden saknas för '+waiting.map(p=>panel.name(p.id)||'en spelare').join(', ')+'.':'');
    const multiple=new Set(devices.filter(d=>d.view>1).map(d=>d.account));
    const label=(d,i)=>{
      const name=d.account==='SL'?'SL':panel.name(panel.health.rehearsal.devices[i].id)||d.account;
      return multiple.has(d.account)?name+' · vy '+d.view:name;
    };
    const caution=(text,bad)=>bad?[text]:text;
    set(round,['DEV',report.round==null?'Strid':'Runda '+n(report.round),
      devices.length===1?'1 vy':devices.length+' vyer',connected?'Ansluten':'Utan direktkontakt'].join(' · '));
    views(devices,(d,i)=>[label(d,i),caution(d.stale?'Inaktuell':d.hidden?'Dold flik':d.age==null?'–':n(d.age)+' s sedan',d.stale),
      duration(d.seconds),n(d.fps),n(d.cameraFps),d.p95>=1000?'≥ 1 000 ms':ms(d.p95),n(d.gaps),
      caution(ms(d.longest),d.longest>50)]);
    events(devices,(d,i)=>[label(d,i),n(d.frames),n(d.cameraFrames),n(d.attacks),n(d.closeups),n(d.wounds),n(d.rolls),n(d.moves)]);
    latency(devices,(d,i)=>[label(d,i),ms(d.receiveMax),caution(ms(d.serverMax),d.serverMax>300),
      caution(d.measured?n(d.late)+' / '+n(d.measured):'–',d.late>0),n(d.requests),caution(n(d.errors),d.errors>0),ms(d.rpcMax)]);
    stalls(devices,(d,i)=>[label(d,i),n(d.busy),n(d.longTasks),ms(d.taskMax)]);
    recent(report.lastMinute.players,(p,i)=>[panel.name(panel.health.players[i].id)||p.account,
      caution(p.stale?'Inaktuell':ms(p.ms),p.problem),caution(n(p.missing),p.missing>0),n(p.late),n(p.requests),n(p.rejoins)]);
    set(notes,devices.length?panel.notes:'Väntar på mätvärden från stridsvyn.');
  }
  panel.dialog=dialog;
  panel.update=update;
  dialog.onclose=()=>{
    if(panel.dialog===dialog)panel.dialog=panel.update=null;
    dialog.remove();
  };
  update();
  dialog.showModal();
}

const panels=new WeakMap();
export function rehearsalPanel(box,health,people,notes){
  let panel=panels.get(box);
  const enabled=Array.isArray(health?.rehearsal?.devices);
  if(panel&&(!enabled||panel.health.user!==health.user||panel.health.campaign!==health.campaign||
    panel.health.rehearsal.fight!==health.rehearsal.fight)){
    panel.dialog?.close();
    panel.body.replaceChildren();
    panels.delete(box);
    panel=null;
  }
  if(!enabled)return;
  if(!panel){
    const body=box.querySelector('div');
    body.replaceChildren();
    const button=el(body,'button','Bildflyt och synk');
    button.className='rehearsal-open';
    button.type='button';
    button.setAttribute('aria-haspopup','dialog');
    panel={body,host:box.parentNode,text:el(body,'span')};
    button.onclick=()=>openReport(panel);
    panels.set(box,panel);
  }
  panel.name=id=>people.find(p=>p.owner===id)?.name;
  panel.health=health;
  panel.notes=notes;
  if(panel.dialog?.open)panel.update();
  return panel.text;
}
