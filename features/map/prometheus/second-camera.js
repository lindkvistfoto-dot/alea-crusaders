import {framing} from './pixi-camera.js';
import {presets} from './quality.js';

// Use the board's already filtered poses and clock. No second encounter
// subscription, action replay, animation loop or copy of the MAX hair rig.
const profile={...presets.real3d.pixi,limit:768};
const open=options=>import('./pixi-scene.js').then(m=>m.createScene(options));

export function cameraSubjects(items,s,cue){
  const actor=cue?.row?.combatant_id||s.fight.active_actor_id;
  const target=cue?.row?.target_combatant_id||cue?.victim||s.focus;
  const find=id=>items.find(p=>p.id===id&&p.shown&&s.cameraVisible(p));
  const a=find(actor),b=find(target);
  if(!a)return [];
  return b&&b!==a?[a,b]:[a];
}

export function secondCamera(create=open,meter){
  let pending,scene,failed=false,due=0,last,host;
  function clear(){
    scene?.canvas.remove();
    if(host)host.closest?.('#combatArtViewer')?.resetCameraLabel?.();
    last=null;host=null;due=0;
  }
  function stop(){
    clear();
    pending?.abort();pending=null;
    const old=scene;scene=null;failed=false;
    try{old?.destroy();}catch{}
  }
  function fail(){stop();failed=true;}
  function start(backend){
    const op=pending=new AbortController();
    function lost(){
      if(pending!==op)return;
      stop();
      if(backend==='webgpu')start('webgl');
      else failed=true;
    }
    create({profile,backend,signal:op.signal,waitForAll:true,lost}).then(value=>{
      if(pending!==op){value.destroy();return;}
      scene=value;
      scene.canvas.setAttribute('role','img');
    }).catch(lost);
  }
  // A busy map can skip the next draw. A revoked view must not wait for it.
  function recheck(s,items){
    if(!host)return;
    try{
      for(const id of last.split('/')){
        const item=items.find(p=>p.id===id);
        if(!item||!s.cameraVisible(item)){clear();return;}
      }
    }catch{clear();}
  }
  function update(s,items,cue,now,recovering=false){
    if(failed)return;
    try{
      const section=s.root?.querySelector?.('#combatArtViewer');
      if(section?.dataset?.view!=='camera'||
         section.dataset.battleId!==String(s.fight.id)){
        if(host)clear();
        return;
      }
      const feed=section.querySelector('.combat-camera-feed');
      const subjects=cameraSubjects(items,s,cue);
      if(!subjects.length||!feed){clear();return;}
      const key=subjects.length===1?String(subjects[0].id):subjects[0].id+'/'+subjects[1].id;
      if(last!==key||host!==feed){
        clear();last=key;host=feed;
        const names=subjects.map(p=>s.actors.find(a=>a.id===p.id)?.name_snapshot||'Kombatant');
        section.querySelector('.combat-camera-label').textContent=names.join(' · ');
      }
      if(now<due)return;
      // Give the map the first free submission after a stall. Keep the
      // already authorised close-up and never queue a catch-up burst.
      if(recovering&&scene?.canvas.parentNode===feed){meter?.secondYield?.();return;}
      due=now+1000/(cue||subjects.some(p=>p.moving)?30:15)-1;
      const w=feed.clientWidth,h=feed.clientHeight;
      if(!w||!h){stop();return;}
      if(!pending)start('webgpu');
      if(!scene)return;
      if(scene.canDraw&&!scene.canDraw()){meter?.secondBusy?.();return;}
      const sample=meter?.secondSample?.();
      // The secondary renderer writes contact/marker data only to its copies.
      const actors=subjects.map(p=>({...p}));
      const [a,b]=actors;
      const viewport={clientWidth:w,clientHeight:h,viewBox:{baseVal:{x:0,y:0,width:w,height:h}}};
      const rect=framing(viewport,actors,profile,b?'duel':'portrait',a.id,b?.id,0,{limit:scene.limit});
      rect.timeOfDay=s.timeOfDay;
      const ready=scene.draw(actors,rect,sample);
      if(ready?.length!==actors.length)return;
      if(sample){
        meter.secondFrame(sample,rect.w,rect.h);
        meter.stage('camera2',sample.start);
      }
      if(scene.canvas.parentNode!==feed){
        scene.canvas.setAttribute('aria-label','Kamera 2 · '+section.querySelector('.combat-camera-label').textContent);
        feed.append(scene.canvas);
      }
    }catch{fail();}
  }
  return {update,clear,recheck,stop};
}
