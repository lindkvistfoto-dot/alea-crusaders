import {eldPosition,eldPath,eldReader,eldSpell,firstBarrier} from './eld-path.js';

// Resolve only tokens actually painted on this map. The root already carries
// footprint centroids. Project the live pose through ICARUS and travel without
// converting through page pixels or assuming a particular zoom.
export function anchor(svg,id) {
 const root=svg.querySelector('[data-token-id="'+CSS.escape(String(id))+'"] [data-icarus]');
 if(!root)return;
 const {size,x,y}=root.dataset;
 const unit=Number(size)/100;
 if(!(unit>0))return;
 const inverse=svg.getCTM().inverse();
 function point(node,x,y){
   const p=new DOMPoint(x,y).matrixTransform(inverse.multiply(node.getCTM()));
   return [p.x/unit,p.y/unit];
 }
 const model=root.querySelector('[data-prometheus-magic]');
 if(model){
   const at=(u,v)=>point(model.parentNode,model.x.baseVal.value+u*model.width.baseVal.value,
     model.y.baseVal.value+v*model.height.baseVal.value);
   const center=at(.5,.46),u=Number(model.dataset.palmX),v=Number(model.dataset.palmY);
   const posed=model.dataset.prometheusMagic==='lyra'&&Number.isFinite(u)&&Number.isFinite(v);
   return {unit,center,posed,hand:()=>posed?at(u,v):center};
 }
 const figure=root.querySelector('[data-face] image:not([data-rim]),.combat-paper-doll-universal image:not([data-rim])');
 if(figure){
   const at=(u,v)=>point(figure,figure.x.baseVal.value+u*figure.width.baseVal.value,figure.y.baseVal.value+v*figure.height.baseVal.value);
   const lyra=figure.closest('[data-hero-class="lyra"]');
   return {unit,center:at(.5,.43),hand:right=>lyra?at(right?.86:.14,.505):at(right?.71:.29,.5)};
 }
 const center=point(root,+x,+y);
 return {unit,center,hand:()=>center};
}

// A cold shader or an expensive camera cut must not consume the flight.
export function advanceFlight(track,now){
 const lag=Math.max(0,now-track.last-50);
 track.start+=lag;
 track.last=Math.max(now,track.last);
}

// Preserve charge, interception and rebound when a second WebGL context
// cannot be allocated. Stay on the same clipped, transformed map.
function reserveSurface(){
 const ns='http://www.w3.org/2000/svg',host=document.createElementNS(ns,'g');
 host.setAttribute('pointer-events','none');host.setAttribute('aria-hidden','true');
 return {hide:()=>host.remove(),destroy:()=>host.remove(),draw(svg,tracks,now){
   if(host.parentNode!==svg)svg.appendChild(host);
   host.replaceChildren();
   for(const {path,start,unit} of tracks){
     const t=(now-start)*.001,dt=t-path.impact;
     if(path.kind==='fail'&&t>path.release)continue;
     const {px,py}=t<path.release?{px:path.from[0],py:path.from[1]}:eldPosition(path,Math.min(t,path.impact));
     for(const [color,r,alpha] of [['#ff4200',36,.42],['#ff9b14',19,.94],['#fff9b1',10,1]]){
       const dot=document.createElementNS(ns,'circle');
       for(const [k,v] of Object.entries({cx:px*unit,cy:py*unit,r:r*unit*path.scale*(1+Math.max(0,dt)*3),
         fill:color,opacity:alpha*Math.max(0,1-Math.max(0,dt)*1.6)}))dot.setAttribute(k,v);
       host.appendChild(dot);
     }
   }
 }};
}

function install(){
 let read=eldReader();
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let board=null,tracks=[],surface,loading,raf=0,expiry,lastFrame=-Infinity,reserve=false;
 function idle(){
   tracks=[];cancelAnimationFrame(raf);raf=0;surface?.hide();
   clearTimeout(expiry);
   if(surface)expiry=setTimeout(()=>{surface?.destroy();surface=null;reserve=false;},30000);
 }
 function allowed(){
   return board?.active&&board.svg?.isConnected&&!document.hidden&&!reduce.matches&&
     !window.aleaAdventureTacticalReadability?.still&&!board.svg.closest('.hidden');
 }
 function fail(error){
   idle();
   console.warn('Eldeffekten kunde inte ritas.',error);
 }
 function next(){
   if(!raf)raf=requestAnimationFrame(frame);
 }
 function begin(c,now){
   c.start=c.last=now;
   window.aleaPrometheus?.eld?.(c.actor,c.target,c.actionId,c.path.kind,now,c.path.release,c);
 }
 function frame(now){
   raf=0;
   try{
     if(!allowed())return idle();
     if(now-lastFrame<1000/45)return next();
     lastFrame=now;
     for(const c of tracks)advanceFlight(c,now);
     const live=tracks.filter(c=>now-c.start<c.path.end*1000);
     if(!live.length)return idle();
     if(live.length!==tracks.length)tracks=live;
     // Follow the displayed hand during charge, then freeze the trajectory
     // at release. Reuse the same Pixi buffer even while the joint moves.
     for(const c of tracks){
       if(!c.follow)continue;
       const a=anchor(board.svg,c.actor),b=anchor(board.svg,c.target);
       if(a?.posed&&b){
         c.to=b.center;
         c.path=eldPath({from:a.hand(),origin:a.center,to:b.center,kind:c.path.kind,
           eg:c.eg,barrier:c.barrier})||c.path;
       }
       if(now-c.start>=c.path.release*1000)c.follow=false;
     }
     try{surface.draw(board.svg,tracks,now);}
     catch(error){
       if(reserve)throw error;
       surface.hide();surface.destroy();surface=reserveSurface();reserve=true;
       surface.draw(board.svg,tracks,now);
     }
     for(const c of tracks)if(!c.drawn){
       c.drawn=true;
       window.aleaPrometheus?.measurement?.stage?.('diceFire',c.at);
     }
     next();
   }catch(error){fail(error);}
 }
 function launch(cue){
   if(!allowed())return false;
   const {actor,target,kind,eg,checks}=cue;
   const {svg,actors}=board;
   if(!actors.has(actor)||!actors.has(target))return;
   const a=anchor(svg,actor),b=anchor(svg,target);
   if(!a||!b)return;
   const from=a.hand(b.center[0]>=a.center[0]);
   const barrier=kind==='block'?firstBarrier(combatHexLine(actors.get(actor),actors.get(target)),
     combatAreaEffects,checks,combatBeskyddareContains):undefined;
   const path=eldPath({from,origin:a.center,to:b.center,kind,eg,barrier});
   if(!path)return;
   clearTimeout(expiry);
   const track={actor,target,at:performance.now(),actionId:cue.actionId,path,to:b.center,eg,barrier,unit:a.unit,follow:a.posed};
   tracks=[...tracks,track];
   if(surface){begin(track,performance.now());next();}
   else preload();
   return true;
 }
 function preload(){
   if(surface||loading)return;
   loading=import('./eld-pixi.js').then(m=>m.makeFireSurface()).catch(()=>{
     reserve=true;return reserveSurface();
   }).then(result=>{
     surface=result;
     if(!tracks.length||!allowed())return idle();
     const now=performance.now();
     for(const c of tracks)begin(c,now);
     next();
   }).catch(fail).finally(()=>{loading=null;});
 }
 function sync(body,fight,rows,log,gm){
   try{
     const svg=body.querySelector('.combat-board .combat-map-svg');
     const actors=new Map(rows.filter(c=>c.status!=='removed'&&!c.state?.in_reserve&&
       (gm||c.visible_to_players===true)).map(c=>[c.id,c]));
     if(board&&(fight.id!==board.id||gm!==board.gm||fight.map_id!==board.map))idle();
     board={id:fight.id,map:fight.map_id,active:fight.status==='active',svg,actors,gm};
     const permitted=allowed();
     if(permitted&&svg.querySelector('[data-icarus][data-preparing="1"]'))preload();
     if(!permitted&&tracks.length)idle();
     // A redraw can revoke discovery in the middle of a cast.
     if(tracks.length){
       tracks=tracks.filter(c=>actors.has(c.actor)&&actors.has(c.target)&&anchor(svg,c.actor)&&anchor(svg,c.target));
       if(!tracks.length)idle();
     }
     if(!gm&&!document.hidden)for(const cue of read(fight.id,log,permitted))launch(cue);
   }catch(error){fail(error);}
 }
 // GM starts the visual after defense resolution, concurrently with damage
 // rolls. Other clients consume only their existing filtered combat result.
 function play(action,caster,target,kind,eg,checks){
   if(!eldSpell(action?.source_data))return false;
   try{
     if(board?.gm&&(!action.combat_id||action.combat_id===board.id))
       return !!launch({actionId:action.id,actor:caster.id,target:target.id,kind,eg,checks});
   }catch(error){fail(error);}
   return false;
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden){idle();read=eldReader();}});
 window.addEventListener('pagehide',idle);
 reduce.addEventListener('change',()=>{if(reduce.matches)idle();});
 return {sync,play,clear(){idle();board=null;read=eldReader();}};
}

if(typeof window!=='undefined'&&window.ALEA_SUPABASE_CONFIG?.name==='development')
 window.aleaEld=install();
