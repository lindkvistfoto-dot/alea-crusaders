import template from './studio.html?raw';

export function studio({sides,version,cover,movie,loadModel}){
  document.body.insertAdjacentHTML('afterbegin',template);
  const byId=id=>document.getElementById(id);
  const host=byId('host'),photo=byId('photo'),zoom=byId('zoom'),full=byId('full');
  const still=byId('still'),live=byId('live'),controls=byId('controls');
  const side=byId('side'),status=byId('status'),credit=byId('credit');
  const spin=byId('spin'),film=byId('film');
  const description=status.textContent;
  credit.textContent='Blender · DEV '+version;
  document.querySelector('[data-die="'+sides+'"]').setAttribute('aria-current','page');
  document.querySelector('h1').setAttribute('aria-label','Smaragd T'+sides);
  photo.alt=(sides===10?'Tiosidig':'Tjugosidig')+' tärning i polerad smaragd med infällda siffror i sidenmatt guld.';
  let viewer,attempt=0;

  photo.src=zoom.href=full.href=cover;
  side.add(new Option('–',''));
  side.options[0].disabled=true;
  for(let n=1;n<=sides;n++)side.add(new Option(n,n));

  function show3D(active,moving=false){
    if(!moving)film.pause();
    film.hidden=!moving;
    spin.setAttribute('aria-pressed',String(moving));
    live.setAttribute('aria-pressed',String(active));
    still.setAttribute('aria-pressed',String(!active&&!moving));
    host.classList.toggle('ready',active);
    zoom.hidden=active||moving;
    full.hidden=active;
    full.href=moving?movie:cover;
    controls.hidden=!active;
    credit.textContent=(moving?'Studiorotation':active?'PixiJS 3D':'Blender')+' · DEV '+version;
  }

  function close(message=description){
    attempt++;
    show3D(false);
    status.textContent=message;
    viewer?.dispose();
    viewer=null;
  }

  function rotation(message='Ett varv på åtta sekunder. Pausa för att granska en sida.'){
    close(message);
    show3D(false,true);
    if(!film.src)film.src=movie;
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)void film.play().catch(()=>{});
  }
  function unavailable(){
    rotation('Fri vridning kräver WebGL 2. Här kan du se den inspelade rotationen.');
  }
  spin.onclick=()=>rotation();
  film.onerror=()=>close('Filmen kunde inte spelas upp. Du kan fortfarande öppna närbilden.');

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
      });
      if(id!==attempt){instance.dispose();return}
      viewer=instance;
      side.value=String(sides);
      show3D(true);
      status.textContent='Dra i tärningen för att vrida den.';
    }catch(error){
      if(id===attempt){
        console.warn('Smaragd T'+sides,error);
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
