import {astrid,foe,grave,solo,weak,direction,cells} from './events.js';
import {layer,tokens} from './layer.js';
import {idleBudget} from './idle-budget.js';

// A pose is never a targeting decision. Only show an unambiguous,
// neighbouring pair with both ordinary ground tokens available.
export function idlePair(s){
  if(!s?.enabled||!s.motion)return;
  const hero=s.actors.filter(astrid);
  const a=hero[0],active=s.fight.active_actor_id;
  const nearby=hero.length===1?s.actors.filter(b=>foe(b)&&b.status==='active'&&direction(a,b)!==null):[];
  if(nearby.length===1&&[a.id,nearby[0].id].includes(active)){
    const b=nearby[0];
    return {a,b,angle:direction(a,b),cells:cells(a,b)};
  }
  const visible=s.actors.filter(b=>grave(b)&&b.status==='active');
  const b=visible.find(b=>b.id===active)||(visible.length===1&&visible[0]);
  if(b)return solo(b);
}

// One timer for the pair, no animation frame loop. Intersection is observed
// on the two original tokens, not the much larger overlay bounding box.
export function standby({view,loadout,send,canDraw,attach,watchdog,safe}){
  let budget=idleBudget();
  let current,timer,observer,recent,seq=0;
  function detach(p){
    clearTimeout(timer);
    p.layer?.remove();p.layer=null;
  }
  function stop(remember=false){
    if(remember&&current?.layer&&current.last){
      const {cells,kit,fight,viewer,last}=current;
      recent={cells,kit,fight,viewer,last,when:performance.now()};
    }else if(!remember)recent=null;
    observer?.disconnect();observer=null;
    if(current)detach(current);
    current=null;
  }
  const draw=safe(()=>{
    const p=current;
    if(!p||p.visible.size!==(p.nodes.solo?1:2))return;
    const s=view();
    if(idlePair(s)?.cells!==p.cells||s.fight.id!==p.fight||s.viewer!==p.viewer||
       !p.nodes.from.isConnected||!p.nodes.to.isConnected)return stop();
    const now=performance.now();
    if(!canDraw()){
      if(p.sent&&now-p.sent>600)return watchdog();
    }else{
      p.sent=now;
      const life={time:(now-p.start)/1000,after:p.recovery==null?null:(now-p.recovery)/1000};
      send({idle:true,kind:'miss',t:0,kit:p.kit,angle:p.angle,id:p.id,distance:p.nodes.distance,weak:weak(p.b),width:budget.width,life});
    }
    timer=setTimeout(draw,1000/budget.rate);
  });
  function sync(s,hand,carry){
    const pair=idlePair(s);
    if(!pair||!hand||typeof IntersectionObserver!=='function')return stop(!!s?.enabled);
    const {a,b}=pair,nodes=tokens(s.root,a,b);
    if(!nodes)return stop();
    const kit=loadout(a,b);
    if(!kit||!hand[kit])return stop();
    const prev=current;
    const same=prev&&prev.cells===pair.cells&&prev.fight===s.fight.id&&prev.viewer===s.viewer&&prev.kit===kit;
    if(same&&prev.nodes.from===nodes.from&&prev.nodes.to===nodes.to){prev.b=b;return;}
    // A redraw can replace the whole SVG immediately before confirmed().
    // Hand the existing canvas across synchronously to avoid a token flash.
    const reuse=same&&prev.layer;
    stop();
    const p=current={...pair,kit,nodes,id:++seq,fight:s.fight.id,viewer:s.viewer,visible:new Set(),
      start:same?prev.start:carry?.start??performance.now(),recovery:same?prev.recovery:carry?.recovery};
    if(reuse||carry?.canvas){
      p.last=reuse?prev.last:carry.last;
      p.layer=layer(nodes,reuse?prev.canvas:carry.canvas,'idle');
      p.canvas=reuse?prev.canvas:carry.canvas;
      p.layer.position(0);
    }
    observer=new IntersectionObserver(safe(entries=>{
      if(current!==p)return;
      const visible=p.visible.size===(p.nodes.solo?1:2);
      for(const entry of entries){
        if(entry.isIntersecting&&entry.intersectionRatio>0)p.visible.add(entry.target);
        else p.visible.delete(entry.target);
      }
      if(p.visible.size!==(p.nodes.solo?1:2))detach(p);
      else if(!visible)draw();
    }));
    observer.observe(nodes.from);observer.observe(nodes.to);
  }
  function accept(data){
    const p=current;
    if(!p||data.id!==p.id||p.visible.size!==(p.nodes.solo?1:2))return;
    const s=view();
    if(idlePair(s)?.cells!==p.cells||s.viewer!==p.viewer||s.fight.id!==p.fight||
       !p.nodes.from.isConnected||!p.nodes.to.isConnected)return stop();
    const elapsed=performance.now()-p.sent;
    budget.sample(data.render,elapsed);
    p.sent=0;
    if(budget.overloaded)return watchdog();
    if(elapsed>450)return;
    const canvas=p.canvas=attach(data.buffer);
    p.layer??=layer(p.nodes,canvas,'idle');
    p.layer.position(0);
    p.last=data.life;
  }
  function take(cue,kit){
    const source=current?.layer?current:recent&&performance.now()-recent.when<180?recent:null;
    const pose=source&&source.cells===cue.cells&&source.kit===kit&&
      source.viewer===cue.viewer&&source.fight===cue.row.combat_id?source.last:null;
    stop();
    return pose;
  }
  function stats(){
    return {idleFrames:budget.frames,idleRate:current&&current.visible.size===(current.nodes.solo?1:2)?budget.rate:0,idleWidth:budget.width};
  }
  return {stop,take,sync,accept,stats,reset(){stop();budget=idleBudget();}};
}
