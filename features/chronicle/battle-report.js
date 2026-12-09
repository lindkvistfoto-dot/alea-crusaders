import './battle-report.css';

const parts = 'window ruins panel button honours next close line ornament laurel star shield-swords shield-flame shield-tree'.split(' ');
const statuses = {dead:'Död',defeated:'Utslagen',unconscious:'Medvetslös'};
export function tierLabel(a) {
  return ({gold:'Guld',silver:'Silver',bronze:'Brons'})[a.tier] || '';
}
function el(tag,cls='',text='') {
  const node=document.createElement(tag);
  if (cls) node.className='br-'+cls;
  if (text) node.textContent=text;
  return node;
}
function button(label,fn,cls) {
  const b=el('button',cls,label);
  b.type='button';
  b.addEventListener('click',fn);
  return b;
}
async function decorate(root) {
  const urls=await window.ArcaneAwardRenderer.trophyImageUrls(parts.map(p=>'arcane-report-'+p));
  for (const p of parts) {
    const url=urls.get('arcane-report-'+p);
    if (!url) continue;
    root.style.setProperty('--br-'+p,'url("'+url+'")');
    root.classList.add('has-'+p);
  }
}

// One page per motif and level. Each recipient keeps their own reason.
export function groupAwards(awards) {
  const groups=new Map();
  for (const a of awards) {
    const key=[a.definition||a.title,a.tier,a.stars].join('/');
    if (!groups.has(key)) groups.set(key,{...a,recipients:[]});
    groups.get(key).recipients.push(a);
  }
  return [...groups.values()];
}
async function mountArt(group,slot) {
  const renderer=window.ArcaneAwardRenderer;
  const [d]=await dbJson('arcane_trophy_public_definitions?select=id,name,category,image_asset_id,badge_frame_assets,published_variant_id&id=eq.'+encodeURIComponent(group.definition));
  if (!d) return;
  const object=el('div','object');
  if (d.category==='badge') {
    const badge=window.aleaTrophyBadge;
    const [variant]=d.published_variant_id ? await dbJson('arcane_trophy_public_variants?select=id,image_asset_id,allow_overhang&honor_id=eq.'+
      encodeURIComponent(d.id)+'&id=eq.'+encodeURIComponent(d.published_variant_id)) : [];
    const urls=await renderer.trophyImageUrls([variant?.image_asset_id||d.image_asset_id,badge.badgeFrame(d,group.tier),badge.starKey]);
    badge.mountBadge(object,d,variant,group.tier,group.stars,urls);
  } else {
    const [mount]=await renderer.prepareAwards([{definition:d,tier:group.tier}]);
    mount(object);
  }
  if (object.querySelector('.trophy-room-badge-relief,.arcane-award-motif')) slot.replaceChildren(object);
}
function honours(awards,dialog) {
  const box=el('section','honours');
  const pages=groupAwards(awards);
  if (!pages.length) {
    box.append(el('h3','ribbon','Stridens utmärkelser'),el('p','','Inga utdelningar.'));
    return box;
  }
  const heading=el('h3','ribbon');
  const body=el('div','award');
  body.setAttribute('aria-live','polite');
  body.setAttribute('aria-atomic','true');
  let i=0;
  const prev=button('‹',()=>go(i-1),'prev'), next=button('›',()=>go(i+1),'next');
  prev.setAttribute('aria-label','Föregående utmärkelse');
  next.setAttribute('aria-label','Nästa utmärkelse');
  const slides=pages.map(a=>{
    const slide=el('div','slide'),art=el('div','art','Motiv saknas'),copy=el('div','copy');
    const stars=a.category==='badge' && a.stars ? a.stars+(a.stars===1?' stjärna':' stjärnor') : '';
    copy.append(el('strong','award-name',a.title),el('span','level',[tierLabel(a),stars].filter(Boolean).join(' · ')));
    const names=el('ul','names');
    for (const winner of a.recipients) {
      const item=el('li','',winner.recipient);
      const m=winner.merit;
      if (m?.gross!=null) item.append(el('small','',m.gross+' skada före rustning'+(m.round?' · Rond '+m.round:'')));
      names.append(item);
    }
    copy.append(names); slide.append(art,copy);
    return {slide,art};
  });
  function go(index) {
    if (index<0 || index>=pages.length) return;
    i=index;
    heading.textContent='Stridens utmärkelser'+(pages.length>1?' · '+(i+1)+' av '+pages.length:'');
    const {slide,art}=slides[i];
    body.replaceChildren(slide);
    if (!art.firstElementChild) mountArt(pages[i],art).catch(()=>{});
    const focused=document.activeElement;
    prev.disabled=i===0; next.disabled=i===pages.length-1;
    if (focused===next && next.disabled) prev.focus({preventScroll:true});
    if (focused===prev && prev.disabled) next.focus({preventScroll:true});
  }
  box.append(heading);
  if (pages.length>1) {
    box.append(prev,body,next);
    dialog.onkeydown=event=>{
      if (event.altKey||event.metaKey||event.ctrlKey||!['ArrowLeft','ArrowRight'].includes(event.key)) return;
      event.preventDefault(); go(i+(event.key==='ArrowRight'?1:-1));
    };
    let start;
    box.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null;},{passive:true});
    box.addEventListener('touchend',e=>{
      if (!start) return;
      const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
      if (Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)*1.5) go(i-Math.sign(dx));
      start=null;
    });
  } else box.append(body);
  go(0);
  return box;
}
function eventText(e) {
  const prefix=e.round?'Rond '+e.round+' · ':'';
  const verb=({'combat.attack_resolved':'anföll','combat.parry_resolved':'parerade mot',
    'combat.defeat':'fällde','combat.spell_resolved':'kastade '+(e.spell||'en besvärjelse'),
    'combat.spell_target':'påverkade'})[e.kind];
  const target=e.target && e.kind==='combat.spell_resolved'?'mot '+e.target:e.target;
  const amount=e.damage?' · −'+e.damage+' KP':e.gross?' · '+e.gross+' före rustning':'';
  return prefix+[e.actor,verb,target].filter(Boolean).join(' ')+amount+(e.healing?' · +'+e.healing+' KP':'');
}
function gmSummary(result) {
  const box=el('div','private');
  box.append(el('h4','',result.name));
  for (const group of result.summary?.groups||[]) {
    box.append(el('strong','',group.label));
    for (const p of group.participants) box.append(el('p','',[p.name,p.statusLabel,
      (p.kp??'–')+'/'+(p.maxKp??'–')+' KP',(p.psy??'–')+'/'+(p.maxPsy??'–')+' PSY',
      p.damage+' skada',p.spells+' besvärjelser'].join(' · ')));
  }
  const t=result.summary?.totals;
  if (t) box.append(el('p','',t.recovered+' av '+t.projectiles+' projektiler återfunna'));
  return box;
}
function logPanel(request,gm=false) {
  const panel=el('details','log'),list=el('ol');
  const more=button('Visa fler',load);
  panel.append(el('summary','',gm?'Spelledarens detaljer och fullständiga logg':'Visa stridsloggen'),list,more);
  let offset=0,loaded=false;
  async function load() {
    if (more.disabled) return;
    more.disabled=true; more.textContent='Hämtar…';
    try {
      const result=await request(gm?'details':'log',offset);
      const rows=gm?result.log:result;
      if (!Array.isArray(rows)) throw Error('Loggen saknas');
      if (gm && !offset) list.before(gmSummary(result));
      for (const e of rows.slice(0,50)) list.append(el('li','',gm?'Rond '+e.round+' · '+e.message:eventText(e)));
      if (!offset && !rows.length) list.before(el('p','','Inga registrerade händelser.'));
      offset+=Math.min(rows.length,50); loaded=true;
      more.textContent='Visa fler';
      if (rows.length<=50) more.remove();
    } catch { more.textContent='Kunde inte läsa loggen. Försök igen'; }
    finally { more.disabled=false; }
  }
  panel.addEventListener('toggle',()=>{if (panel.open && !loaded) load();});
  return panel;
}
export function renderBattle(dialog,row,close,history,request,gm) {
  dialog.classList.add('battle-report');
  const title=dialog.querySelector('h2');
  const r=row.report||{},e=row.events||{};
  const win=row.reason==='enemies_defeated',fled=row.reason==='party_fled';
  const result=win?'Hjältarna segrade':fled?'Hjältarna flydde':r.enemyVictory?'Fienderna segrade':row.reason==='interrupted'?'Striden avbröts':'Striden avslutades';
  const reason=win?'Fienderna nedkämpade':fled?'Gruppen drog sig ur striden':'';
  const frame=el('div','frame'),scroll=el('div','scroll'),head=el('div','head');
  const x=button('×',close,'close');
  x.setAttribute('aria-label','Stäng stridsrapporten');
  title.className='br-ribbon';
  head.append(title,el('div','place',r.title||new Date(row.closed).toLocaleString('sv-SE',{dateStyle:'medium',timeStyle:'short'})),
    el('div','result',result),el('div','reason',reason));
  const stats=el('dl','stats');
  for (const [label,value] of [['Ronder',row.rounds],['Kombattanter',r.participants],['Nedkämpade',r.defeated],['Anfall',e.attacks],
    ['Besvärjelser',e.spells],['Skada (KP)',e.damage],['Läkning (KP)',e.healing]]) {
    const cell=el('div','panel');
    cell.append(el('dt','',label),el('dd','',String(value??'–'))); stats.append(cell);
  }
  const columns=el('div','columns'),roster=el('div','panel'),events=el('div','panel');
  roster.append(el('h3','','Deltagare och slutstatus'));
  for (const [index,p] of (r.heroes||[]).entries()) {
    const person=el('div','person');
    person.style.setProperty('--shield','var(--br-shield-'+['swords','flame','tree'][index%3]+')');
    person.append(el('strong','',[p.name,statuses[p.status]].filter(Boolean).join(' · ')),el('span','',(p.kp??'–')+'/'+(p.max??'–')+' KP'));
    roster.append(person);
  }
  if (!r.heroes?.length) roster.append(el('p','','Inga synliga hjältar.'));
  if (r.defeated) roster.append(el('p','fallen',r.defeated+(r.defeated===1?' fiende nedkämpad':' fiender nedkämpade')));
  events.append(el('h3','','Viktiga händelser'));
  for (const h of row.highlights) events.append(el('div','event',eventText(h)));
  if (!row.highlights.length) events.append(el('p','','Inga registrerade händelser.'));
  events.append(logPanel(request));
  columns.append(roster,events);
  scroll.append(head,honours(row.awards,dialog),stats,columns);
  if (gm) scroll.append(logPanel(request,true));
  const foot=el('div','foot');
  foot.append(button('Alla avslut',history),button('Stäng',close,'done'));
  frame.append(scroll,x,foot); dialog.replaceChildren(frame);
  title.focus({preventScroll:true});
  decorate(frame).catch(()=>{}); // The report remains readable if the art service is offline.
}
