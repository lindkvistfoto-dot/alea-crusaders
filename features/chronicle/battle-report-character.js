const scopes=['Striden','Spelmötet','Karriär'];
const statusLabels={dead:'Död',defeated:'Utslagen',unconscious:'Medvetslös'};
const poses={
  astrid:[.61,.903,1200/1311],
  lyra:[.563,.961,1086/1448],
  evalin:[.477,.925,1086/1448]
};
const baseKey='arcane-bronze-ivory-pointed-hex-high-angle';

function node(tag,name='',text=''){
  const e=document.createElement(tag);
  if(name)e.className='br-'+name;
  e.textContent=text;
  return e;
}
function control(text,label,action){
  const button=node('button','',text);
  button.type='button';
  button.setAttribute('aria-label',label);
  button.addEventListener('click',action);
  return button;
}
function measures(items){
  const dl=node('dl','measures');
  for(const [label,value] of items){
    const row=node('div');
    row.append(node('dt','',label),node('dd','',String(value??'–')));
    dl.append(row);
  }
  return dl;
}
function rankList(title,entries){
  const box=node('div','rank');
  box.append(node('h4','',title));
  if(!entries?.length)box.append(node('p','muted','Inget registrerat.'));
  else {
    const list=node('ol');
    for(const entry of entries.slice(0,3))list.append(node('li','',entry.name+' · '+entry.uses));
    box.append(list);
  }
  return box;
}
function info(person,scope){
  const body=node('div','scope-body'), s=person?.stats;
  if(scope===2){
    body.classList.add('br-career');
    const records=node('div','records');
    records.append(node('h4','','Personliga rekord'),measures([
      ['Hårdaste träff',s?.maxHit!=null?s.maxHit+' KP':null],
      ['Mest skada i en strid',s?.maxBattleDamage!=null?s.maxBattleDamage+' KP':null],
      ['Flest nedkämpade i en strid',s?.maxBattleDefeats],
      ['Gångna hexsteg',s?.steps??'Inte registrerat']
    ]));
    const rankings=node('div','rankings');
    rankings.append(node('h4','','Mest använda i karriären'),rankList('Vapen',s?.weapons),rankList('Besvärjelser',s?.spellsUsed));
    body.append(records,rankings);
  } else {
    body.append(measures([
      ['Träffar / attacker',s?.evidence?s.hits+' / '+s.attacks:null],
      ['Pareringar',s?.evidence?s.parries:null],['Nedkämpade',s?.evidence?s.defeats:null],
      ['Steg',s?.steps??'Inte registrerat'],['Besvärjelser',s?.evidence?s.spells:null],
      ['Skada given (KP)',s?.evidence?s.damageGiven:null],['Skada mottagen (KP)',s?.evidence?s.damageTaken:null]
    ]));
    if(scope===1){
      const awards=node('p','meeting-awards',s?.awards?.length?'Kvällens utmärkelser: '+
        s.awards.map(a=>[a.title,({bronze:'Brons',silver:'Silver',gold:'Guld'})[a.tier]].filter(Boolean).join(' · ')).join(', '):
        'Inga registrerade utmärkelser för rollpersonen.');
      body.append(awards);
    }
  }
  body.append(node('p','muted','Steg räknas från när loggningen infördes.'));
  body.append(node('p','muted',!s?.evidence?'Ingen verifierad stridsstatistik för den här perioden.':
    scope===2?'Avslutade, synliga strider i den här kampanjen. Skada avser förlorade KP.':
    scope===1?'Baserat på avslutade, synliga strider i spelmötet.':
    'Baserat på stridens delade logg.'));
  return body;
}

export function characterCards(legacyHeroes,request){
  const section=node('section','character-card');
  section.className='br-panel br-character-card';
  section.setAttribute('aria-label','Rollpersoner och statistik');
  const art=node('div','hero-art'), content=node('div','hero-content'),
    header=node('div','hero-header'), label=node('h3','hero-name'), position=node('span','hero-position'),
    tabs=node('div','scope-tabs'), slot=node('div','hero-statistics');
  label.setAttribute('aria-live','polite');
  section.append(art,content);
  let index=0, scope=0, generation=0, artKey='', known=null;
  const cache=new Map();
  const previous=control('‹','Föregående rollperson',()=>change(-1));
  const next=control('›','Nästa rollperson',()=>change(1));
  header.append(previous,label,next,position);
  content.append(header,tabs,slot);
  const scopeControls=scopes.map((label,i)=>{
    const b=control(label,label,()=>{scope=i;void show();});
    b.setAttribute('aria-pressed','false');
    tabs.append(b);return b;
  });
  const heroes=()=>known?.length?known:legacyHeroes;
  function change(delta){
    const n=heroes().length;
    if(n>1){index=(index+delta+n)%n;void show();}
  }
  function displayArt(person){
    const key=Object.hasOwn(poses,person?.hero)?person.hero:'';
    if(key===artKey&&art.firstChild)return;
    artKey=key;
    const fallback=node('div','hero-fallback','♜');
    fallback.setAttribute('aria-hidden','true');
    art.replaceChildren(fallback);
    if(!key)return;
    const stamp=fallback;
    Promise.resolve().then(()=>window.ArcaneAwardRenderer.trophyImageUrls([baseKey,'arcane-hero-class-'+key])).then(urls=>{
      if(!stamp.isConnected||art.firstChild!==stamp) return;
      const base=urls.get(baseKey),hero=urls.get('arcane-hero-class-'+key);
      if(!base||!hero)return;
      const [x,y,aspect]=poses[key];
      const platform=node('img','hero-base'),figure=node('img','hero-cutout');
      platform.alt='';figure.alt='Hero Class-standardpose';
      const fallbackArt=()=>{if(art.contains(figure))art.replaceChildren(stamp);};
      platform.onerror=figure.onerror=fallbackArt;
      figure.style.setProperty('--hero-x',-100*x+'%');
      figure.style.setProperty('--hero-y',-100*y+'%');
      figure.style.setProperty('--hero-aspect',String(aspect));
      art.replaceChildren(platform,figure);
      platform.src=base;figure.src=hero;
    }).catch(()=>{});
  }
  function showHeader(){
    const roster=heroes(), p=roster[index];
    label.textContent=p?[p.name,statusLabels[p.status]].filter(Boolean).join(' · '):'Rollpersoner';
    position.textContent=p?(index+1)+' av '+roster.length+' · '+(p.kp??'–')+'/'+(p.max??'–')+' KP':'';
    previous.disabled=next.disabled=roster.length<2;
    displayArt(p);
  }
  async function show(){
    const token=++generation, requested=scope;
    scopeControls.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===scope)));
    showHeader();
    if(!cache.has(requested)){
      slot.replaceChildren(node('p','muted','Läser statistik…'));
      cache.set(requested,Promise.resolve().then(()=>request('character_cards',requested)).then(value=>{
        if(!Array.isArray(value))throw Error('Statistik saknas');
        return value;
      }).catch(error=>{cache.delete(requested);throw error;}));
    }
    try{
      const data=await cache.get(requested);
      if(token!==generation||!section.isConnected)return;
      if(data.length){known=data;index=Math.min(index,data.length-1);}
      showHeader();
      slot.replaceChildren(info(data[index],scope));
    }catch{
      if(token!==generation||!section.isConnected)return;
      slot.replaceChildren(node('p','muted','Kunde inte läsa statistik.'),
        control('Försök igen','Försök läsa statistiken igen',()=>void show()));
    }
  }
  queueMicrotask(()=>{if(section.isConnected)void show();});
  return section;
}
