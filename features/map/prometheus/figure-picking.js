import {bodyDistance,projectBody,volumes} from './figure-volumes.js';
import {unproject} from './pixi-camera.js';

const controls='button,a,input,select,textarea,[role="button"],.combat-indicator-status,.combat-movement-hit,[data-object-hit],[data-handle]';
const group='.combat-token-group[data-token-id]';
const blocked=e=>e.altKey||e.ctrlKey||e.shiftKey||e.metaKey||e.defaultPrevented||e.target.closest(controls);

// Both the pointer and the ground highlight must use a live token in
// the authorised view. The renderer separately checks camera visibility.
export function figureToken(p,root){
  const v=p.visual;
  if(!p.shown||p.preview||p.fallingCompanion||!v?.isConnected||v.getAttribute('visibility')==='hidden')return;
  const token=v.closest(group);
  if(!token||token.dataset.tokenId!==String(p.id)||token.matches('.defeated,.movement-planning')||
     token.closest('[hidden],[inert],[visibility="hidden"]')||!root.contains(token))return;
  return token;
}

function visible(p,state){
  const token=figureToken(p,state.root);
  if(token&&(!state.cameraVisible||state.cameraVisible(p)))return token;
}

function clipped(host,x,y){
  if(!host.style.clipPath)return false;
  const clip=host.querySelector('clipPath');
  if(clip)for(const poly of clip.children)if(poly.isPointInFill({x,y}))return false;
  return true;
}

// The map and the secondary feed each own their last submitted camera,
// actors and gesture. Never borrow a pose or a pointer from the other view.
export function figurePicking(){
  const cache=new WeakMap();
  let host,surface,scene,cam,items,state,events,press,hex,stamp=0;
  let previous,answer;
  function shape(p){
    let out=cache.get(p.visual);
    if(!out){out=volumes();cache.set(p.visual,out);}
    if(out.stamp!==stamp){
      projectBody(out,cam,p,scene.figureActor(p.id));
      out.stamp=stamp;
    }
    return out;
  }
  function find(x,y,margin){
    let best=Infinity,hit,base;
    const plane=surface!==host&&!cam.face&&unproject(cam,x,y);
    for(const p of items){
      if(!p.shown||!p.visual)continue;
      const score=bodyDistance(shape(p),x,y,margin);
      if(score<best&&visible(p,state)){hit=p;best=score;}
      if(!hit&&plane){
        const dx=Math.abs(plane[0]-(p.x-cam.cx)/cam.r),dz=Math.abs(plane[1]-(p.y-cam.cy)/cam.r);
        if(dx<=.8661&&dz+dx/Math.sqrt(3)<=1&&visible(p,state))base=p;
      }
    }
    return hit||base;
  }
  function resolve(e){
    if(previous===e)return answer;
    previous=e;answer=null;
    if(!host||blocked(e)||!state.figureInput()||!host.isConnected)return;
    // A tall weapon may project above the transformed ground SVG.
    if(!surface.contains(e.target)&&!(surface!==host&&surface.parentElement===e.target))return;
    const box=host.getBoundingClientRect();
    const x=(e.clientX-box.left)*cam.cw/box.width,y=(e.clientY-box.top)*cam.ch/box.height;
    if(!(x>=0&&x<=cam.cw&&y>=0&&y<=cam.ch)||clipped(host,x,y))return;
    const margin=(e.pointerType==='touch'?10:2)*cam.cw/box.width;
    const hit=find(x,y,margin);
    if(hit)answer=hit.visual.closest(group);
    return answer;
  }
  function mark(token){
    if(token===hex)return;
    hex?.removeAttribute('data-figure-focus');hex=token;
    hex?.setAttribute('data-figure-focus','');
  }
  function leave(){
    surface?.removeAttribute('data-figure-hover');
  }
  function clear(){
    events?.abort();leave();mark(null);
    if(surface?.figureAt===resolve)delete surface.figureAt;
    host=surface=scene=cam=items=state=events=press=previous=answer=null;
  }
  function bind(){
    events=new AbortController();
    const owner=surface===host?host:surface.parentElement;
    const on=(type,fn)=>owner.addEventListener(type,fn,{capture:true,signal:events.signal});
    surface.figureAt=resolve;
    on('pointerleave',e=>{if(e.target===owner)leave();});
    on('pointercancel',()=>{press=null;leave();});
    on('pointerdown',e=>{
      leave();
      const token=e.button===0&&e.isPrimary&&resolve(e);
      press=token?{token,x:e.clientX,y:e.clientY,id:e.pointerId}:null;
      if(token)e.prometheusBody=token;
    });
    on('pointermove',e=>{
      if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>8)press=null;
      if(e.buttons||e.pointerType==='touch'||!resolve(e))return leave();
      if(!surface.hasAttribute('data-figure-hover'))surface.setAttribute('data-figure-hover','');
    });
    on('click',e=>{
      const down=press;press=null;
      if(!down||e.button!==0||e.detail===0||e.pointerId!=null&&e.pointerId!==down.id||
         Math.hypot(e.clientX-down.x,e.clientY-down.y)>8)return;
      const token=resolve(e);
      if(!token||token!==down.token||typeof token.onclick!=='function')return;
      e.preventDefault();e.stopImmediatePropagation();
      token.onclick(e);
    });
  }
  function show(layer,input,renderer,lens,ready,s){
    if(!layer||!input||!renderer?.figureActor||!lens||!s?.figureInput||s.planning){
      if(host)clear();
      return;
    }
    if(layer!==host||surface!==input){
      clear();host=layer;surface=input;bind();
    }
    scene=renderer;cam=renderer.figureCamera||lens;items=ready;state=s;stamp++;
    previous=answer=null;
    // Only the tactical map owns a hex. Project the invisible body
    // volumes on demand when a pointer event needs them.
    let selected;
    if(surface!==host&&state.focus)for(const p of items){
      if(p.id===state.focus&&(selected=visible(p,state)))break;
    }
    mark(selected??null);
  }
  return {show,clear};
}
