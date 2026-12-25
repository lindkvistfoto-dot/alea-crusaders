// All three T10 films follow the same camera path. A CDN can deliver the
// entire MP4 with zero seekable ranges. Use one local blob for the selected
// stone so even a paused film can be replaced at exactly the same angle.
export function rotationPlayer(film){
  let source,objectURL,pending,playing=false,time=0;
  const play=()=>void film.play().catch(()=>{});

  function pause(){
    pending?.abort();
    pending=null;
    film.pause();
    playing=false;
  }
  function dispose(){
    pause();
    if(objectURL)URL.revokeObjectURL(objectURL);
    objectURL=source=null;
    film.onloadedmetadata=null;
    film.removeAttribute('src');
    film.load();
  }
  async function show(url,resume,compare){
    playing=resume??(pending?playing:!film.paused);
    pending?.abort();
    pending=null;
    if(source===url){
      if(playing)play();
      return;
    }
    if(film.readyState>0)time=film.currentTime;
    film.pause();
    let next;
    if(compare){
      const request=pending=new AbortController();
      try{
        const response=await fetch(url,{signal:request.signal});
        if(!response.ok)throw Error('Film unavailable');
        const blob=await response.blob();
        if(request.signal.aborted)return;
        next=URL.createObjectURL(blob);
      }catch{
        // Retain ordinary native playback if fetching a blob is unsupported.
        if(request.signal.aborted)return;
      }
      pending=null;
    }
    if(objectURL)URL.revokeObjectURL(objectURL);
    objectURL=next;
    source=url;
    film.onloadedmetadata=()=>{
      if(time>0 && time<film.duration)film.currentTime=time;
    };
    film.preload='auto';
    film.src=objectURL||url;
    if(playing)play();
  }
  return {show,pause,dispose};
}
