import {arcaneMenu} from './arcane-menu.js';
import {moveGround} from './shared-ground.js';

const presets=['map','fight','low','duel','portrait'];
const controls='input,textarea,select,button,a,[contenteditable],[role="textbox"],[role="slider"],[role="button"]';
const modal='dialog[open],[aria-modal="true"]:not([hidden],.hidden)';
const moving=['KeyW','KeyA','KeyS','KeyD','KeyR','KeyF','KeyQ','KeyE'];
const point=e=>({x:e.clientX,y:e.clientY});
function consume(e){e.preventDefault();e.stopImmediatePropagation();}

// One installation per map lifetime. Both the embedded battle and the
// adventure send screen coordinates to their own ground projection.
export function desktopCamera(host,{surface,active,menu,context,focus,reset,move,projection,actions}){
  const doc=host.ownerDocument,win=doc.defaultView;
  const abort=new AbortController(),options={capture:true,signal:abort.signal};
  const held=new Map(),wheel=arcaneMenu(doc);
  let over=false,drag,frame,last,previousMiddle,fast=false,blockMenu=false;
  // Before the first click the top document still owns keyboard focus.
  // Never steal focus from a form, or leave listeners on a discarded frame.
  const parent=win.frameElement?win.parent:null;
  const blocked=root=>[...root.querySelectorAll(modal)].some(el=>el.getClientRects().length);
  const available=()=>active()&&!doc.hidden&&host.isConnected&&host.getClientRects().length&&
    !blocked(doc)&&(!parent||!blocked(parent.document));
  function navigate(a,b,factor=1){
    const map=surface();
    if(!map)return;
    if(move)return move(map,a,b,factor);
    if(moveGround(context,projection?projection():map.prometheusProjection,a,b,factor))return;
    if(factor!==1)context.zoom(factor,a.x,a.y);
    if(a.x!==b.x||a.y!==b.y)context.pan(b.x-a.x,b.y-a.y);
  }
  function centre(){
    const rect=surface().getBoundingClientRect();
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
  }
  function home(){if(!menu.home())reset();}
  function release(){
    const id=drag?.id;
    drag=null;
    if(id!=null&&host.hasPointerCapture(id))host.releasePointerCapture(id);
  }
  function clear(){
    held.clear();win.cancelAnimationFrame(frame);frame=last=previousMiddle=null;
    fast=blockMenu=false;release();
  }
  const on=(node,type,fn)=>node.addEventListener(type,fn,options);
  const inside=e=>surface()?.contains(e.target)&&!e.target.closest('input,textarea,select,button,a,[contenteditable]');
  on(host,'pointerover',e=>{over=inside(e);});
  on(host,'pointerdown',e=>{
    if(e.pointerType!=='mouse'||(e.buttons&1)||!available()||!inside(e))return;
    blockMenu=false;
    if(e.button!==1&&e.button!==2)return;
    if(e.button===2&&!actions&&!menu.canOrbit())return;
    consume(e);
    drag={id:e.pointerId,button:e.button,at:point(e),moved:false,start:e};
    host.setPointerCapture(e.pointerId);
  });
  on(host,'pointermove',e=>{
    if(!drag)over=inside(e);
    if(!drag||drag.id!==e.pointerId)return;
    if(!available())return clear();
    consume(e);
    const p=point(e),dx=p.x-drag.at.x,dy=p.y-drag.at.y;
    if(!drag.moved&&Math.hypot(dx,dy)<=5)return;
    drag.moved=true;
    if(drag.button===1)navigate(drag.at,p);
    else {blockMenu=true;menu.orbit(dx*.35,-dy*.25);}
    drag.at=p;
  });
  on(host,'pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    consume(e);
    const tap=drag.button===1&&!drag.moved&&available();
    const start=drag.start;
    const open=actions&&drag.button===2&&!drag.moved&&available()&&
      Math.hypot(start.clientX-e.clientX,start.clientY-e.clientY)<=5;
    release();
    if(open){
      clear();blockMenu=true;
      const build=actions(start);
      if(build)wheel.open(point(start),build);
      return;
    }
    if(tap&&previousMiddle&&e.timeStamp-previousMiddle.time<350&&
       Math.hypot(e.clientX-previousMiddle.x,e.clientY-previousMiddle.y)<6){
      previousMiddle=null;home();
    }else previousMiddle=tap?{...point(e),time:e.timeStamp}:null;
  });
  on(host,'contextmenu',e=>{
    if(e.button===2&&(blockMenu||drag?.button===2||inside(e)&&available()&&(actions||menu.canOrbit())))consume(e);
  });
  on(host,'auxclick',e=>{if(e.button===1&&available()&&(inside(e)||e.target===host))consume(e);});
  for(const type of ['pointercancel','lostpointercapture'])on(host,type,e=>{
    if(drag?.id===e.pointerId)release();
  });
  function tick(now){
    frame=null;
    if(!over||!available()||!surface()||doc.activeElement?.closest(controls))return clear();
    const dt=Math.max(0,Math.min(50,now-last))/1000;
    last=now;
    const axis=(a,b)=>Number(held.has(a))-Number(held.has(b));
    const dx=axis('KeyA','KeyD'),dy=axis('KeyW','KeyS');
    const speed=dt*(fast?2:1);
    if(dx||dy){
      const p=centre(),step=540*speed/Math.hypot(dx,dy);
      navigate(p,{x:p.x+step*dx,y:p.y+step*dy});
    }
    const long=key=>held.has(key)&&now-held.get(key)>=220;
    const turn=Number(long('KeyE'))-Number(long('KeyQ')),tilt=axis('KeyR','KeyF');
    if(turn||tilt)menu.orbit(turn*110*speed,tilt*45*speed);
    if(held.size)frame=win.requestAnimationFrame(tick);
  }
  function keydown(e){
    if(e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||
       e.target.closest?.(controls)||!over||!available()||!surface())return;
    fast=e.shiftKey;
    const key=e.code,now=win.performance.now();
    if(moving.includes(key)){
      if(!['KeyW','KeyA','KeyS','KeyD'].includes(key)&&!menu.canOrbit())return;
      if(!held.has(key)&&!e.repeat)held.set(key,now);
      if(frame==null){last=now;frame=win.requestAnimationFrame(tick);}
    }else if(['+','-','='].includes(e.key)){
      const p=centre();navigate(p,p,e.key==='-'?1/1.12:1.12);
    }else if(key==='Home'||key==='Digit0'){if(!e.repeat)home();}
    else if(key==='KeyN'&&menu.canOrbit()){if(!e.repeat)menu.north();}
    else if(/^Digit[1-5]$/.test(key)){if(!menu.preset(presets[Number(key.at(-1))-1]))return;}
    else if(['Space','KeyC','KeyG'].includes(key)){if(!e.repeat)focus(key);}
    else return;
    consume(e);
  }
  function keyup(e){
    fast=e.shiftKey;
    const start=held.get(e.code);
    if(start===undefined)return;
    held.delete(e.code);
    if(['KeyQ','KeyE'].includes(e.code)&&win.performance.now()-start<220&&available()&&
       !e.target.closest?.(controls))menu.orbit(e.code==='KeyE'?60:-60,0);
    consume(e);
  }
  for(const scope of parent?[win,parent]:[win]){
    on(scope,'keydown',keydown);
    on(scope,'keyup',keyup);
    on(scope,'blur',clear);
  }
  on(doc,'visibilitychange',clear);
  on(host,'pointerleave',()=>{over=false;if(!drag)clear();});
  return ()=>{wheel.close();clear();abort.abort();};
}
