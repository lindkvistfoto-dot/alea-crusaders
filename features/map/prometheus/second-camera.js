import {framing} from './pixi-camera.js';
import {presets} from './quality.js';

// Use the board's already filtered poses and clock. No second encounter
// subscription, action replay, animation loop or copy of the MAX hair rig.
const profile={...presets.real3d.pixi,limit:768};
const open=options=>import('./pixi-scene.js').then(m=>m.createScene(options));

export function cameraSubjects(items,s,cue){
  const actor=cue?.row?.combatant_id||s.fight.active_actor_id;
  const target=cue?.row?.target_combatant_id||cue?.victim||items.find(p=>p.id===actor)?.cue?.target||s.focus;
  const find=id=>items.find(p=>p.id===id&&p.shown&&s.cameraVisible(p));
  const a=find(actor),b=find(target);
  if(!a)return [];
  return b&&b!==a?[a,b]:[a];
}

export function secondCamera(create=open,meter){
  let pending,scene,retryAt=0,due=0,last,host,lastView,action,caption;
  let previous,quietUntil=0,period=0;
  // The feed has no border or padding. Let the browser supply its size
  // after layout instead of forcing it after each map/marker write.
  let resize,width,height;
  function observe(feed){
    if(!globalThis.ResizeObserver)return;
    resize??=new ResizeObserver(entries=>{
      for(const entry of entries)if(entry.target===host){
        width=Math.round(entry.contentRect.width);
        height=Math.round(entry.contentRect.height);
      }
    });
    resize.observe(feed);
  }
  function clear(separate=true){
    resize?.disconnect();width=height=undefined;
    scene?.canvas.remove();
    if(host)host.closest?.('#combatArtViewer')?.resetCameraLabel?.();
    last=null;host=null;due=period=0;
    if(separate)meter?.secondBreak?.();
  }
  function stop(){
    clear();action=previous=undefined;quietUntil=0;
    pending?.abort();pending=null;
    const old=scene;scene=null;retryAt=0;
    try{old?.destroy();}catch{}
  }
  function fail(now){stop();retryAt=now+3000;}
  function start(backend){
    const op=pending=new AbortController();
    function lost(){
      if(pending!==op)return;
      stop();
      if(backend==='webgpu')start('webgl');
      else retryAt=performance.now()+3000;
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
  function update(s,items,cue,now,recovering=false,fast=false){
    if(now<retryAt)return;
    try{
      // Only spend spare desktop MAX headroom on a moving close-up. The
      // board owns the clock and the first free submission after a stall.
      const late=recovering||now-previous>22;
      if(late)quietUntil=now+750;
      previous=now;
      const section=s.root?.querySelector?.('#combatArtViewer');
      if(!section?.dataset?.view||section.dataset.battleId!==String(s.fight.id)){
        if(host)clear();
        return;
      }
      // A fresh attack takes precedence once. A manual tab click later in
      // the same animation must still work.
      const current=cue?.row?.id||items.find(p=>p.id===s.fight.active_actor_id)?.cue?.rowId;
      if(current&&current!==action)section.selectView?.('camera');
      action=current;
      const view=section.dataset.view;
      const inspect=view==='hit'&&section.dataset.zone&&section.dataset.victim;
      if(view!=='camera'&&!inspect){
        if(host)clear();
        return;
      }
      const feed=section.querySelector('.combat-camera-feed');
      const subjects=inspect?items.filter(p=>p.id===inspect&&p.shown&&s.cameraVisible(p)):
        cameraSubjects(items,s,cue);
      if(!subjects.length||!feed){clear();return;}
      const key=subjects.length===1?String(subjects[0].id):subjects[0].id+'/'+subjects[1].id;
      if(last!==key||host!==feed||lastView!==view){
        clear(last!==key||lastView!==view);
        last=key;host=feed;lastView=view;
        observe(feed);
        const names=subjects.map(p=>s.actors.find(a=>a.id===p.id)?.name_snapshot||'Kombatant');
        caption=names.join(' · ');
      }
      const motion=!!(inspect||cue||subjects.some(p=>p.moving||p.active||p.cue));
      const rate=!motion?15:fast&&now>=quietUntil&&scene?.name==='WebGPU'&&!scene.software?60:30;
      const interval=1000/rate;
      // A new motion must not inherit the rest pose's remaining delay.
      if(interval>=period&&now+1<due)return;
      if(recovering&&scene?.canvas.parentNode===feed){meter?.secondYield?.();return;}
      // On a 75 Hz display the next pulse can be 10 ms after a 60 Hz
      // deadline. Keep that phase unless the board stalled or we lost
      // a whole period. Never submit twice on the same board pulse.
      due=(!late&&interval===period&&now-due<interval?due:now)+interval;
      period=interval;
      const w=width??feed.clientWidth,h=height??feed.clientHeight;
      if(!w||!h){stop();return;}
      if(!pending)start('webgpu');
      if(!scene)return;
      if(scene.canDraw&&!scene.canDraw()){quietUntil=now+750;meter?.secondBusy?.();return;}
      const sample=meter?.secondSample?.(now,motion,rate);
      // The secondary renderer writes contact/marker data only to its copies.
      const actors=subjects.map(p=>({...p}));
      const [a,b]=actors;
      // Preserve route, facing and arrival time. Only retime the local stride.
      if(a.model==='evalin'&&a.data?.walk){
        const [phase,weight]=a.data.walk;
        a.data={...a.data,walk:[phase*.62,weight*.62]};
      }
      for(const p of actors){
        if(inspect){
          p.cameraZone=section.dataset.zone;
          p.cameraGlow=.35+.13*Math.cos(now*.006);
        }else if(p.target&&p.hitZone&&p.t>=p.beat&&p.t-p.beat<1.15){
          p.cameraZone=p.hitZone;
          p.cameraGlow=.52*(1-(p.t-p.beat)/1.15);
        }
      }
      const viewport={clientWidth:w,clientHeight:h,viewBox:{baseVal:{x:0,y:0,width:w,height:h}}};
      const rect=framing(viewport,actors,profile,b?'duel':'portrait',a.id,b?.id,0,{limit:scene.limit,fullBody:!!inspect});
      rect.timeOfDay=s.timeOfDay;
      const ready=scene.draw(actors,rect,sample);
      if(ready?.length!==actors.length)return;
      if(sample){
        meter.secondFrame(sample,rect.w,rect.h);
        meter.stage('camera2',sample.start);
      }
      if(scene.canvas.parentNode!==feed){
        if(!inspect)section.querySelector('.combat-camera-label').textContent=caption;
        scene.canvas.setAttribute('aria-label','Kamera 2 · '+section.querySelector('.combat-camera-label').textContent);
        feed.append(scene.canvas);
      }
    }catch{fail(now);}
  }
  return {update,clear,recheck,stop};
}
