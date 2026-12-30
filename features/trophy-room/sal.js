import {createHall} from './hall-camera.js';
import {loadCollection} from './room-collection.js';
import {metal,names,orders,rank,selection,single,validPins} from './exhibition.js';
import './sal.css';

const paths={
  settings:'M9 3h6l1 3 3 1 2 5-2 2 1 3-4 4-3-1-3 1-5-3v-3l-2-2 1-6 3-1ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  exit:'M5 5l14 14M19 5 5 19',back:'M21 12H3m8-8-8 8 8 8',
  full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  overview:'M2 9l10-7 10 7H2ZM5 11v8m4-8v8m6-8v8m4-8v8M2 22h20',
  award:'M7 3h10v5c0 5-2 8-5 8S7 13 7 8ZM7 5H2c0 5 1 7 6 7m9-7h5c0 5-1 7-6 7m-4 4v5m-5 0h10',
  adventure:'m4 2 5 9m11-9-5 9M9 2l3 5 3-5M18 16a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM12 13v6m-3-3h6',
  badge:'m12 2 8 3v7c0 4-4 8-8 10-4-2-8-6-8-10V5ZM12 7l3 4-3 4-3-4Z',
  book:'M12 6C9 3 5 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2Zm0 0v15',
  pin:'m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  flip:'M8 5a8 8 0 1 1-4 7m0-4 4-3-3-4M12 9v6',
  reset:'M20 6v5h-5m5 0a8 8 0 1 0-1 6',play:'M7 3v18l13-9Z',
  more:'M5 9l7 7 7-7',next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14',
};
const icon=k=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
const btn=(key,label,glyph=key,show=false)=>'<button type="button" data-do="'+key+'" title="'+label+'" aria-label="'+label+'">'+icon(glyph)+(show?'<span>'+label+'</span>':'')+'</button>';
const elements=entries=>Object.entries(entries).map(([key,title])=>'<option value="'+key+'">'+title+'</option>').join('');
const dateFormat = new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'long',year:'numeric'});
const heroName=c=>c?.identity?.namn||c?.name||'';
function tag(type,text,cls) {
  const element=document.createElement(type);
  if(cls)element.className=cls;
  element.textContent=text;
  return element;
}
function saved(key){
  try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}
}
function save(key,data){
  try{localStorage.setItem(key,JSON.stringify(data));return true}catch{return false}
}

export function mountGallery(root,{
  characters,selected,onSelect,onClassic,onExit,read,collection=loadCollection,demo=false,
}){
  const events=new AbortController();
  const listen=(el,name,fn,opts)=>el.addEventListener(name,fn,{...opts,signal:events.signal});
  const $=q=>root.querySelector(q);
  const control=name=>$('[data-do="'+name+'"]');
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const prefs=saved('alea:sal:display');
  let quality=['max','balanced','basic'].includes(prefs.quality)?prefs.quality:'max';
  let still=media.matches||prefs.still===true;
  let character=characters.find(c=>String(c.id)===String(selected))||characters[0];
  let items=[],pins=[],order='level',wall='overview',active=null,grant=0,fromBook=false;
  let key='',revision=0,failed=false,focusReturn;
  const targets=new Map();
  root.className='tr3';
  root.innerHTML=`
    <canvas class="tr3-view" aria-label="Troférummet i 3D"></canvas>
    <div class="tr3-hits"></div>
    <div class="tr3-shadow"></div>
    <header>
      <div class="tr3-title"><small>Alea Crusaders ${demo?' · Visningsprov':''}</small><h1>Troférummet</h1></div>
      <div class="tr3-buttons">
        <label class="tr3-picker"><select aria-label="Rollperson"></select>${icon('more')}</label>
        ${btn('settings','Visning')}${onExit?btn('exit','Lämna salen'):''}
      </div>
    </header>
    <aside class="tr3-settings" hidden>
      <label>Grafik<select aria-label="Grafikkvalitet"><option value="max">MAX</option><option value="balanced">Balanserad</option><option value="basic">Bas</option></select></label>
      <label><input type="checkbox" name="still"> Minskad rörelse</label>
      <label><input type="checkbox" name="figure" checked> Visa rollpersonen</label>
      <label><input type="checkbox" name="face"> Vänd 3D-figuren mot mig</label>
      <div class="tr3-flex">${btn('minus','Zooma ut')}${btn('reset','Centrera')}${btn('plus','Zooma in')}${document.fullscreenEnabled?btn('full','Helskärm'):''}</div>
      ${onClassic?'<button data-do="classic">Klassisk vy</button>':''}
    </aside>
    <output class="tr3-status" aria-live="polite"></output>
    <div class="tr3-loading"><b>✧</b><span>Salen öppnas</span></div>
    <nav aria-label="Väggar och arkiv">
      ${Object.entries(names).map(([id,label])=>btn(id,label,id,true)).join('')}
      ${btn('book','Arkiv','book',true)}
    </nav>
    <section class="tr3-book" hidden aria-label="Arkiv">
      <div class="tr3-row"><h2>Arkiv</h2>${btn('closeBook','Stäng arkivet','exit')}</div>
      <div class="tr3-filters">
        <input type="search" placeholder="Sök i samlingen" aria-label="Sök i samlingen">
        <select aria-label="Kategori">${elements({...names,overview:'Alla föremål'})}</select>
        <select aria-label="Urval på väggarna">${elements(orders)}</select>
      </div>
      <p class="tr3-legend">Markera med stjärnan för att ge upp till nio favoriter per vägg förtur. Urvalet sparas på enheten.</p>
      <div class="tr3-list"></div>
    </section>
    <section class="tr3-inspect" aria-label="Granska trofé" hidden>
      <div class="tr3-piece" aria-label="Dra för att rotera" tabindex="0">
        ${btn('back','Tillbaka','back',true)}
        <div class="tr3-model"></div>
        <div class="tr3-tools">${btn('less','Förminska','minus')}${btn('flip','Vänd','flip',true)}${btn('more','Förstora','plus')}${btn('replay','Visa igen','play')}${btn('home','Återställ','reset')}</div>
      </div>
      <article>
        <div class="tr3-row"><small class="tr3-kind"></small>${btn('pin','Favorit')}</div>
        <h2 tabindex="-1"></h2>
        <p class="tr3-description"></p>
        <div class="tr3-progress"></div>
        <div class="tr3-line"></div>
        <div class="tr3-row"><h3></h3><div class="tr3-flex tr3-history">${btn('prev','Föregående tilldelning')}<span></span>${btn('next','Nästa tilldelning')}</div></div>
        <div class="tr3-story" aria-live="polite"></div>
      </article>
    </section>
  `;
  const book=$('.tr3-book'),inspect=$('.tr3-inspect'),options=$('.tr3-settings');
  const picker=$('.tr3-picker select'),qselect=$('.tr3-settings select');
  const search=$('input[type=search]'),category=$('.tr3-filters select'),sort=$('.tr3-filters select:last-child');
  const figure=$('[name=figure]'),motion=$('[name=still]'),msg=$('.tr3-status');
  const nav=$('nav'),hits=$('.tr3-hits');
  const info=$('article'),slot=$('.tr3-model');
  const htmlDoc=root.ownerDocument;
  let warnings=[],loading=true;

  function status(){
    let note=warnings.join(' ');
    if(!note&&!loading&&!items.some(x=>x.kind===wall||wall==='overview')) {
      note=!character?'Ingen rollperson är tillgänglig.':wall==='overview'?
        'Här får '+heroName(character)+' sina första troféer.':'Inga föremål på den här väggen ännu.';
    }
    msg.textContent=note||(loading?'Hämtar samlingen…':'');
  }
  function frame(item,x,y,d,visible){
    const target=targets.get(item.id);
    if(!target)return;
    target.hidden=!visible;
    if(!visible)return;
    target.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)';
    target.style.width=target.style.height=Math.max(32,d)+'px';
  }
  function fallback() {
    if(failed)return;
    failed=true;
    if(onClassic){onClassic();return}
    root.classList.add('tr3-fallback','tr3-ready');
    warnings=['3D-visningen behöver WebGL. Du kan läsa samlingen i arkivet.'];
    status();showBook();
  }
  let hall;
  try { hall=createHall($('.tr3-view'),{onLost:fallback,onFrame:frame,read}) }
  catch(error) {console.warn('Troférummet i 3D är inte tillgängligt.',error);if(onClassic)throw error}

  function saveExhibit() {
    if(!save(key,{pins,order})){
      msg.textContent='Urvalet gäller tills du lämnar salen. Det gick inte att spara på enheten.';
    }
  }
  function hang() {
    const chosen=selection(items,order,pins);
    targets.clear();hits.replaceChildren();
    for(const entry of chosen) {
      const t=tag('button','','tr3-target');
      t.type='button';t.hidden=true;
      t.setAttribute('aria-label','Granska '+entry.name);
      t.append(tag('span',entry.name+(entry.count>1?' ×'+entry.count:'')));
      if(entry.count>1)t.append(tag('b','×'+entry.count));
      t.onfocus=t.onpointerenter=()=>hall?.hover(entry.id);
      t.onblur=t.onpointerleave=()=>hall?.hover(null);
      t.onclick=()=>openItem(entry);
      hits.append(t);targets.set(entry.id,t);
    }
    hall?.place(chosen);
    status();
  }
  function togglePin(entry) {
    if(pins.includes(entry.id))pins=pins.filter(id=>id!==entry.id);
    else {
      const same=items.filter(x=>x.kind===entry.kind&&pins.includes(x.id));
      if(same.length===9){
        const text='Nio favoriter är redan valda. Avmarkera en på samma vägg först.';
        if(active)$('.tr3-story').prepend(tag('p',text,'tr3-note'));
        else $('.tr3-legend').textContent=text;
        return;
      }
      pins.push(entry.id);
    }
    saveExhibit();hang();
    if(active)control('pin').setAttribute('aria-pressed',String(pins.includes(active.id)));
    if(!book.hidden)list();
  }
  function list() {
    const q=search.value.toLocaleLowerCase('sv').trim();
    const filtered=rank(items.filter(x=>(category.value==='overview'||category.value===x.kind)
      && x.name.toLocaleLowerCase('sv').includes(q)),order,pins);
    const list=$('.tr3-list');
    list.replaceChildren();
    if(!filtered.length)list.append(tag('p',loading?'Hämtar samlingen…':'Inga föremål att visa.'));
    for(const entry of filtered) {
      const row=tag('div','','tr3-entry');
      const badge=tag('button','');
      badge.type='button';
      const text=tag('div','');
      text.append(tag('strong',entry.name),tag('small',[single[entry.kind],metal[entry.tier],'★'.repeat(entry.stars),entry.count>1?'×'+entry.count:''].filter(Boolean).join(' · ')));
      badge.innerHTML=icon(entry.kind);
      badge.append(text);
      badge.onclick=()=>openItem(entry);
      row.append(badge);
      const pin=tag('button','');
      pin.type='button';pin.innerHTML=icon('pin');
      pin.setAttribute('aria-label','Favorit · '+entry.name);
      pin.setAttribute('aria-pressed',String(pins.includes(entry.id)));
      pin.onclick=()=>togglePin(entry);
      row.append(pin);list.append(row);
    }
  }
  function showBook() {
    options.hidden=true;book.hidden=false;
    category.value=wall;search.value='';
    hits.inert=nav.inert=$('header').inert=true;
    hall?.pause(true);
    list();control('closeBook').focus({preventScroll:true});
  }
  function hideBook() {
    book.hidden=true;hits.inert=nav.inert=$('header').inert=false;
    hall?.pause(false);
    control('book').focus({preventScroll:true});
  }
  function describe() {
    const entry=active;
    const event=entry.events[grant];
    const title=$('article h2');
    title.textContent=entry.name;
    $('.tr3-kind').textContent=[single[entry.kind],metal[entry.tier],'★'.repeat(entry.stars)].filter(Boolean).join(' · ');
    $('.tr3-description').textContent=entry.description;
    const bar=$('.tr3-progress');
    bar.replaceChildren();
    if(entry.progress){
      const {value,target}=entry.progress;
      const progress=document.createElement('progress');
      progress.max=target;progress.value=value;
      progress.setAttribute('aria-label','Nästa nivå');
      bar.append(tag('span','Nästa nivå · '+value+' av '+target),progress);
    }
    control('pin').setAttribute('aria-pressed',String(pins.includes(entry.id)));
    $('.tr3-history').hidden=entry.events.length<=1;
    $('.tr3-history span').textContent=(grant+1)+' / '+entry.events.length;
    $('article h3').textContent=entry.kind==='adventure'?'Krönika':'Tilldelning';
    const story=$('.tr3-story');
    story.replaceChildren();
    if(event){
      const title=[event.adventure,event.title].filter(s=>s&&s!==entry.name);
      if(title.length)story.append(tag('strong',[...new Set(title)].join(' · ')));
      story.append(tag('small',[heroName(character),event.date&&dateFormat.format(new Date(event.date)),metal[event.tier]].filter(Boolean).join(' · ')));
      for(const line of new Set([event.description,event.summary]))if(line&&line!==entry.description)story.append(tag('p',line));
      if(event.participants?.length)story.append(tag('p','I sällskapet · '+event.participants.join(', ')));
    }
    hall?.inspect(entry,heroName(character),event,slot);
    info.scrollTop=0;
  }
  function openItem(entry) {
    fromBook=!book.hidden;
    focusReturn=htmlDoc.activeElement;
    if(fromBook)hideBook();
    active=entry;grant=0;
    options.hidden=true;inspect.hidden=false;
    root.classList.add('tr3-detail');
    describe();
    control('back').focus({preventScroll:true});
  }
  function closeItem() {
    if(!active)return;
    active=null;inspect.hidden=true;root.classList.remove('tr3-detail');
    hall?.inspect(null);
    if(fromBook){book.hidden=false;list();hall?.pause(true);hits.inert=nav.inert=$('header').inert=true;control('closeBook').focus()}
    else (focusReturn?.isConnected&&!focusReturn.hidden?focusReturn:control(wall)).focus({preventScroll:true});
  }
  function focus(kind){
    if(active)closeItem();
    if(!book.hidden)hideBook();
    options.hidden=true;
    wall=kind;
    for(const id of Object.keys(names))control(id).setAttribute('aria-pressed',String(wall===id));
    hall?.focus(kind);status();
  }
  async function refresh() {
    const seq=++revision;
    focus('overview');
    loading=true;warnings=[];items=[];pins=[];hang();
    const user=demo?'prov':window.activeUser?.()?.id||'';
    key='alea:sal:3:'+user+':'+(character?._dbId||character?.id||'');
    const config=saved(key);
    order=Object.hasOwn(orders,config.order)?config.order:'level';
    sort.value=order;
    const model=hall?.setHero(figure.checked?character:null);
    const data=await Promise.resolve().then(()=>collection(character)).catch(()=>({items:[],errors:['Samlingen kunde inte hämtas.']}));
    if(seq!==revision)return;
    items=data.items;warnings=data.errors;loading=false;
    pins=validPins(config.pins,items);
    hang();
    if(!book.hidden)list();
    // A large hero skin can continue loading after the walls are interactive.
    root.classList.add('tr3-ready');
    await model;
    if(seq!==revision)return;
    if(!hall)fallback();
  }

  for(const c of characters)picker.add(new Option(heroName(c)||'Namnlös',String(c.id)));
  if(character)picker.value=String(character.id);
  if(!characters.length)picker.add(new Option('Ingen rollperson',''));
  picker.disabled=characters.length<2;
  listen(picker,'change',()=>{
    character=characters.find(c=>String(c.id)===picker.value);
    onSelect?.(character);void refresh();
  });
  listen(search,'input',list);listen(category,'change',list);
  listen(sort,'change',()=>{order=sort.value;saveExhibit();list();hang()});
  motion.checked=still;qselect.value=quality;
  function showMotion(){
    control('replay').hidden=still;
    hall?.setStill(still);
  }
  listen(motion,'change',()=>{still=motion.checked;showMotion();save('alea:sal:display',{quality,still})});
  listen(media,'change',e=>{motion.checked=still=e.matches;showMotion()});
  listen($('[name=face]'),'change',e=>hall?.face(e.target.checked));
  listen(figure,'change',()=>{void hall?.setHero(figure.checked?character:null)});
  listen(qselect,'change',()=>{
    quality=qselect.value;
    hall?.setQuality(quality);save('alea:sal:display',{quality,still});
    if(figure.checked)void hall?.setHero(character);
  });
  function previous(n) {
    grant=(grant+active.events.length+n)%active.events.length;
    describe();
  }
  function back(){
    if(active)closeItem();
    else if(!options.hidden)options.hidden=true;
    else if(!book.hidden)hideBook();
    else if(wall!=='overview')focus('overview');
    else onExit?.();
  }
  const actions={
    book:showBook,closeBook:hideBook,back,exit:onExit,classic:onClassic,
    settings(){options.hidden=!options.hidden},
    full(){if(document.fullscreenElement)void document.exitFullscreen();else void root.requestFullscreen().catch(()=>{msg.textContent='Helskärm är inte tillgängligt.'})},
    pin(){togglePin(active)},prev(){previous(-1)},next(){previous(1)},
    more(){hall?.magnify(1.18)},less(){hall?.magnify(1/1.18)},
    reset(){hall?.reset()},home(){hall?.reset()},replay(){hall?.replay()},flip(){hall?.flip()},
  };
  actions.plus=actions.more;actions.minus=actions.less;
  listen(root,'click',e=>{
    const action=e.target.closest('[data-do]')?.dataset.do;
    if(!options.hidden&&!options.contains(e.target)&&action!=='settings')options.hidden=true;
    if(Object.hasOwn(names,action))focus(action);
    else actions[action]?.();
  });

  listen(htmlDoc,'keydown',e=>{
    if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.key==='Escape'){e.preventDefault();back();return}
    if(e.target.matches('input,select,textarea')||!book.hidden||!options.hidden)return;
    const n=['0','1','2','3'].indexOf(e.key);
    if(n>=0&&!active)focus(['overview','award','adventure','badge'][n]);
    else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      const d=e.key==='ArrowLeft'?-1:1;
      if(active)hall?.drag(d*25,0);
      else {
        const ids=['award','adventure','badge'];
        focus(ids[clampIndex(Math.max(0,ids.indexOf(wall))+(wall==='overview'?d+1:d))]);
      }
    }else if(e.key==='+'||e.key==='=')actions.more();
    else if(e.key==='-')actions.less();
    else return;
    e.preventDefault();
  });
  const points=new Map();
  let dragged=false;
  function gestureArea(e){
    return !e.target.closest('button:not(.tr3-target),header,aside,nav,article,.tr3-book')&&book.hidden;
  }
  listen(root,'pointerdown',e=>{
    if(!gestureArea(e)||e.button!==0)return;
    if(!points.size)dragged=false;
    points.set(e.pointerId,[e.clientX,e.clientY]);
    e.target.setPointerCapture?.(e.pointerId);
  });
  listen(root,'pointermove',e=>{
    const old=points.get(e.pointerId);
    if(!old)return;
    const x=e.clientX,y=e.clientY, dx=x-old[0],dy=y-old[1];
    if(!dragged&&Math.hypot(dx,dy)<4)return;
    dragged=true;
    const other=[...points].find(([id])=>id!==e.pointerId)?.[1];
    if(other) {
      const before=Math.hypot(old[0]-other[0],old[1]-other[1]);
      if(before>4)hall?.magnify(Math.hypot(x-other[0],y-other[1])/before);
    }else hall?.drag(dx,dy);
    points.set(e.pointerId,[x,y]);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(root,name,e=>points.delete(e.pointerId));
  listen(root,'click',e=>{
    if(dragged&&e.detail&&gestureArea(e)){e.stopImmediatePropagation();dragged=false}
  },{capture:true});
  listen(root,'wheel',e=>{
    if(!gestureArea(e))return;
    e.preventDefault();hall?.magnify(Math.exp(-Math.sign(e.deltaY)*.11));
  },{passive:false});

  showMotion();hall?.setQuality(quality);
  void refresh().catch(error=>{console.warn(error);fallback()});
  return {
    refresh,
    dispose(){
      revision++;events.abort();hall?.dispose();
      root.replaceChildren();
      root.className='';
    }
  };
}

function clampIndex(i){return Math.min(2,Math.max(0,i))}
