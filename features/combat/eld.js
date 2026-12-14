import {eldPath,eldReader,eldSpell,firstBarrier} from './eld-path.js';

// Resolve only tokens actually painted on this map. The root already carries
// footprint centroids. Project the live pose through movement without
// converting through page pixels or assuming a particular zoom.
function anchor(svg,id) {
 const root=svg.querySelector('[data-token-id="'+CSS.escape(String(id))+'"]');
 if(!root)return;
 const {size,x,y}=root.dataset;
 const unit=Number(size)/100;
 if(!(unit>0))return;
 const inverse=svg.getCTM().inverse();
 function point(node,x,y){
   const p=new DOMPoint(x,y).matrixTransform(inverse.multiply(node.getCTM()));
   return [p.x/unit,p.y/unit];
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

function install(){
 let read=eldReader();
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let board=null,tracks=[],surface,loading,raf=0,expiry,lastFrame=-Infinity,failed=false;
 function idle(){
   tracks=[];cancelAnimationFrame(raf);raf=0;surface?.hide();
   clearTimeout(expiry);
   if(surface)expiry=setTimeout(()=>{surface?.destroy();surface=null;},30000);
 }
 function allowed(){
   return board?.active&&board.svg?.isConnected&&!document.hidden&&!reduce.matches&&
     !window.aleaAdventureTacticalReadability?.still&&!board.svg.closest('.hidden');
 }
 function fail(error){
   failed=true;idle();
   console.warn('Eldeffekten kunde inte ritas.',error);
 }
 function next(){
   if(!raf)raf=requestAnimationFrame(frame);
 }
 function frame(now){
   raf=0;
   try{
     if(!allowed())return idle();
     if(now-lastFrame<1000/45)return next();
     lastFrame=now;
     const live=tracks.filter(c=>now-c.start<c.path.end*1000);
     if(!live.length)return idle();
     if(live.length!==tracks.length)tracks=live;
     surface.draw(board.svg,tracks,now);
     next();
   }catch(error){fail(error);}
 }
 function launch(cue){
   if(failed||!allowed())return;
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
   tracks=[...tracks,{actor,target,path,unit:a.unit,start:performance.now()}];
   if(surface){next();return true;}
   if(!loading)loading=import('./eld-pixi.js').then(m=>m.makeFireSurface()).then(result=>{
     surface=result;
     if(!tracks.length||!allowed())return idle();
     const now=performance.now();
     for(const c of tracks)c.start=now;
     next();
   }).catch(fail).finally(()=>{loading=null;});
   return true;
 }
 function sync(body,fight,rows,log,gm){
   try{
     const svg=body.querySelector('.combat-board .combat-map-svg');
     const actors=new Map(rows.filter(c=>c.status!=='removed'&&!c.state?.in_reserve&&
       (gm||c.visible_to_players===true)).map(c=>[c.id,c]));
     if(board&&(fight.id!==board.id||gm!==board.gm||fight.map_id!==board.map))idle();
     board={id:fight.id,map:fight.map_id,active:fight.status==='active',svg,actors,gm};
     const permitted=allowed();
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
       return launch({actor:caster.id,target:target.id,kind,eg,checks})===true||reduce.matches||window.aleaAdventureTacticalReadability?.still===true;
   }catch(error){fail(error);}
   return false;
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden){idle();read=eldReader();}});
 window.addEventListener('pagehide',idle);
 reduce.addEventListener('change',()=>{if(reduce.matches)idle();});
 return {sync,play,clear(){idle();board=null;read=eldReader();}};
}

if(typeof window!=='undefined')
 window.aleaEld=install();
