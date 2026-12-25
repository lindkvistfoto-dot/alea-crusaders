import template from './studio.html?raw';

export function studio({sides,version,cover,movie,stones,loadModel}){
  document.body.insertAdjacentHTML('afterbegin',template);
  const byId=id=>document.getElementById(id);
  const host=byId('host'),photo=byId('photo'),zoom=byId('zoom'),full=byId('full');
  const still=byId('still'),live=byId('live'),controls=byId('controls');
  const side=byId('side'),status=byId('status'),credit=byId('credit');
  const spin=byId('spin'),film=byId('film');
  const activeDie=document.querySelector('[data-die="'+sides+'"]');
  const title=document.querySelector('h1');
  let stone,media,description,viewer,attempt=0;
  credit.textContent='Blender · DEV '+version;
  activeDie.setAttribute('aria-current','page');

  side.add(new Option('–',''));
  side.options[0].disabled=true;
  for(let n=1;n<=sides;n++)side.add(new Option(n,n));

  function showPhoto(){
    if(photo.getAttribute('src')!==media.cover)photo.src=media.cover;
    zoom.href=full.href=media.cover;
  }

  function show3D(active,moving=false){
    if(!moving)film.pause();
    film.hidden=!moving;
    spin.setAttribute('aria-pressed',String(moving));
    live.setAttribute('aria-pressed',String(active));
    still.setAttribute('aria-pressed',String(!active&&!moving));
    host.classList.toggle('ready',active);
    zoom.hidden=active||moving;
    full.hidden=active;
    if(!active&&!moving)showPhoto();
    controls.hidden=!active;
    credit.textContent=(moving?'Studiorotation':active?'PixiJS 3D':'Blender')+' · DEV '+version;
  }

  function close(message=description,moving=false){
    attempt++;
    show3D(false,moving);
    status.textContent=message;
    viewer?.dispose();
    viewer=null;
  }

  // The three T10 turntables share a camera path and duration. Keep the
  // angle for side-by-side inspection, even if a paused film is swapped.
  let movieTime=0;
  function showMovie(play){
    full.href=media.movie;
    if(film.getAttribute('src')!==media.movie){
      if(stones)film.poster=media.cover;
      if(film.readyState>0)movieTime=film.currentTime;
      film.onloadedmetadata=()=>{
        if(movieTime>0 && movieTime<film.duration)film.currentTime=movieTime;
      };
      film.preload='auto';
      film.src=media.movie;
    }
    if(play)void film.play().catch(()=>{});
  }
  function rotation(message='Ett varv på åtta sekunder. Pausa för att granska en sida.'){
    close(message,true);
    showMovie(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function unavailable(){
    rotation('Fri vridning kräver WebGL 2. Här kan du se den inspelade rotationen.');
  }
  spin.onclick=()=>rotation();
  film.onerror=()=>{
    if(!film.hidden)close('Filmen kunde inte spelas upp. Du kan fortfarande öppna närbilden.');
  };

  function selectStone(next){
    if(stone===next)return;
    stone=next;
    media=stones?.[stone]??{name:'Smaragd',cover,movie};
    const gem=media.name.toLowerCase();
    title.textContent=media.name;
    title.setAttribute('aria-label',media.name+' T'+sides);
    document.title=media.name+' · T'+sides+' · ALEA Crusaders';
    description='Polerad '+gem+' med infällt, lätt patinerat guld.';
    photo.alt=(sides===10?'Tiosidig':'Tjugosidig')+' tärning i polerad '+gem+' med infällda siffror i sidenmatt guld.';
    film.setAttribute('aria-label',media.name+' T'+sides+' roterar ett varv på åtta sekunder');
    if(viewer){
      try{viewer.setStone(stone)}catch{unavailable()}
    }else if(!film.hidden){
      showMovie(!film.paused);
    }else{
      showPhoto();
      if(!live.disabled)status.textContent=description;
    }
  }

  if(stones){
    const choices=byId('stones');
    function fromLocation(){
      const requested=new URL(location.href).searchParams.get('stone');
      const selected=Object.hasOwn(stones,requested)?requested:'emerald';
      for(const link of choices.children){
        if(link.dataset.stone===selected)link.setAttribute('aria-current','true');
        else link.removeAttribute('aria-current');
      }
      document.body.dataset.stone=selected;
      activeDie.href=location.href;
      selectStone(selected);
    }
    for(const [key,{name,role}] of Object.entries(stones)){
      const link=document.createElement('a'),caption=document.createElement('small');
      const url=new URL(location.href);
      if(key==='emerald')url.searchParams.delete('stone');
      else url.searchParams.set('stone',key);
      link.href=url.href;
      link.dataset.stone=key;
      link.textContent=name;
      link.setAttribute('aria-label',name+' · '+role);
      caption.textContent=role;
      link.append(caption);
      link.onclick=event=>{
        if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        if(stone===key)return;
        history.pushState(null,'',link.href);
        fromLocation();
      };
      choices.append(link);
    }
    choices.hidden=false;
    window.addEventListener('popstate',fromLocation);
    fromLocation();
  }else selectStone('emerald');

  async function start(){
    if(viewer||live.disabled)return;
    const id=++attempt;
    live.disabled=true;
    status.textContent='Förbereder 3D-modellen …';
    try{
      // Keep the photo available even if the 3D module or WebGL 2 is unavailable.
      const [{emerald},[{default:url},{default:faces}]]=await Promise.all([import('./view.js'),loadModel()]);
      if(id!==attempt)return;
      const instance=await emerald(host,url,faces,value=>{
        if(id!==attempt)return;
        side.value=String(value);
        status.textContent='T'+sides+' visar '+value+'. Dra för att vrida.';
      },stone);
      if(id!==attempt){instance.dispose();return}
      viewer=instance;
      // The selected swatch may have changed while Pixi loaded the common GLB.
      viewer.setStone(stone);
      side.value=String(sides);
      show3D(true);
      status.textContent='Dra i tärningen för att vrida den.';
    }catch(error){
      if(id===attempt){
        console.warn(media.name+' T'+sides,error);
        unavailable();
      }
    }finally{live.disabled=false}
  }

  function roll(n){
    if(!viewer)return;
    side.value='';
    status.textContent='Tärningen rullar …';
    try{viewer.roll(n)}catch{unavailable()}
  }

  live.onclick=start;
  still.onclick=()=>close();
  byId('roll').onclick=()=>roll(Math.floor(Math.random()*sides)+1);
  side.onchange=()=>roll(Number(side.value));
  host.addEventListener('webglcontextlost',unavailable,true);
  window.addEventListener('pagehide',()=>close());
}
