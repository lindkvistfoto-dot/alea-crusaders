// Use in two authenticated Playwright frames on one host. The helper is
// observational. It never clicks, writes game state or stores tokens.
export async function armStep(frame,actor){
  return frame.evaluate(id=>{
    if(window.ALEA_SUPABASE_CONFIG?.name!=='development'||
       window.sessionStorage.getItem('alea:kandra-step')!==activeCombat?.id||
       document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches)
      throw Error('Öppna provstriden i en synlig DEV-vy med rörelse aktiverad.');
    const now=()=>performance.timeOrigin+performance.now();
    const center=()=>{
      const rect=document.querySelector('[data-token-id="'+CSS.escape(id)+'"]')?.getBoundingClientRect();
      if(rect?.width>3&&rect.height>3)return [rect.x+rect.width/2,rect.y+rect.height/2];
    };
    const start=center();
    if(!start)throw Error('Figuren saknas.');
    window.stepProbe?.stop();
    const result={click:null,first:null};
    const click=e=>{if(e.isTrusted&&e.target.closest('.combat-row-move'))result.click??=now();};
    const stop=()=>{document.removeEventListener('click',click,true);cancelAnimationFrame(handle);};
    document.addEventListener('click',click,true);
    let handle;
    const deadline=now()+8000;
    function next(){
      const point=center(),time=now();
      if(point&&Math.abs(point[0]-start[0])>3&&Math.abs(point[1]-start[1])<2)result.first=time;
      if(result.first||time>=deadline||document.hidden)stop();
      else handle=requestAnimationFrame(next);
    }
    handle=requestAnimationFrame(next);
    window.stepProbe={result,stop};
    return start;
  },actor);
}

export async function readStep(player,gm){
  const [a,b]=await Promise.all([player,gm].map(f=>f.evaluate(()=>window.stepProbe.result)));
  if(!a.click||!(a.first>a.click&&b.first>a.click))throw Error('Ofullständig mätning.');
  const p=a.first-a.click,g=b.first-a.click;
  return {playerMs:p,gmMs:g,skewMs:Math.abs(p-g),pass:Math.max(p,g)<=300};
}
