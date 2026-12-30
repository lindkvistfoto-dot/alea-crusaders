import {bodyDistance,projectBody,volumes} from './figure-volumes.js';
import {unproject} from './pixi-camera.js';

const controls='button,a,input,select,textarea,[role="button"],.combat-indicator-status,.combat-movement-hit,[data-object-hit],[data-handle]';
const group='.combat-token-group[data-token-id]';
const blocked=e=>e.altKey||e.ctrlKey||e.shiftKey||e.metaKey||e.defaultPrevented||e.target.closest(controls);

// Paint only the union boundary. Keep a small, reusable transparent surface
// per highlighted actor, inside the same discovery clip as the 3D canvas.
function outline(){
  let canvas,ctx,width,height;
  const last=volumes();
  function clear(){if(canvas?.parentNode)canvas.remove();}
  function paint(host,shape,cam,selected){
    if(!shape?.count)return clear();
    // Idle breathing rarely changes a screen contour by even half a pixel.
    // Always use the current pose for clicks, even when reusing the paint.
    if(canvas?.parentNode===host&&width===cam.cw&&height===cam.ch&&last.count===shape.count){
      let i=0;
      while(i<shape.count&&Math.abs(shape[i]-last[i])<.45)i++;
      if(i===shape.count)return;
    }
    width=cam.cw;height=cam.ch;last.set(shape);last.count=shape.count;
    let l=cam.cw,r=0,t=cam.ch,b=0;
    for(let i=0;i<shape.count;i+=4){
      const x=shape[i],y=shape[i+1],w=shape[i+3]+4;
      l=Math.min(l,x-w);r=Math.max(r,x+w);t=Math.min(t,y-w);b=Math.max(b,y+w);
    }
    l=Math.max(0,Math.floor(l));t=Math.max(0,Math.floor(t));
    const w=Math.min(cam.cw-l,Math.ceil((r-l)/32)*32),h=Math.min(cam.ch-t,Math.ceil((b-t)/32)*32);
    if(!(w>0&&h>0))return clear();
    if(!canvas){
      canvas=host.ownerDocument.createElement('canvas');
      canvas.setAttribute('aria-hidden','true');
      canvas.style.cssText='position:absolute;pointer-events:none;inset:auto';
      ctx=canvas.getContext('2d');
    }
    if(!ctx)return;
    const style=canvas.style;
    style.left=100*l/cam.cw+'%';style.top=100*t/cam.ch+'%';
    style.width=100*w/cam.cw+'%';style.height=100*h/cam.ch+'%';
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    ctx.clearRect(0,0,w,h);
    ctx.lineCap='round';
    ctx.strokeStyle=selected?'#ffd477':'#fff2c6';
    for(const border of [true,false]){
      ctx.globalCompositeOperation=border?'source-over':'destination-out';
      ctx.globalAlpha=border?(selected?.93:.67):1;
      for(let i=0;i<shape.count;i+=8){
        ctx.lineWidth=shape[i+3]+shape[i+7]+(border?(selected?4:2.5):0);
        ctx.beginPath();ctx.moveTo(shape[i]-l,shape[i+1]-t);
        ctx.lineTo(shape[i+4]-l,shape[i+5]-t);ctx.stroke();
      }
    }
    if(canvas.parentNode!==host)host.append(canvas);
  }
  return {paint,clear};
}

function visible(p,state){
  const v=p.visual;
  if(!p.shown||p.preview||p.fallingCompanion||!v?.isConnected||v.getAttribute('visibility')==='hidden')return;
  const token=v.closest(group);
  if(!token||token.dataset.tokenId!==String(p.id)||token.matches('.defeated,.movement-planning')||
     token.closest('[hidden],[inert],[visibility="hidden"]')||!state.root.contains(token))return;
  if(state.cameraVisible&&!state.cameraVisible(p))return;
  return token;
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
  const hover=outline(),selection=outline(),cache=new WeakMap();
  let host,surface,scene,cam,items,state,events,pointer,press,hex,stamp=0;
  let previous,answer,at;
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
    at={x,y,margin};
    const hit=find(x,y,margin);
    if(hit)answer=hit.visual.closest(group);
    return answer;
  }
  function mark(token){
    if(token===hex)return;
    hex?.removeAttribute('data-figure-focus');hex=token;
    hex?.setAttribute('data-figure-focus','');
  }
  function paint(){
    let selected,over;
    if(state.focus||pointer){
      if(pointer)over=find(pointer.x,pointer.y,pointer.margin);
      if(state.focus)selected=items.find(p=>p.id===state.focus&&visible(p,state));
    }
    mark(surface!==host&&selected?selected.visual.closest(group):null);
    selection.paint(host,selected&&shape(selected),cam,true);
    hover.paint(host,over&&over!==selected&&shape(over),cam,false);
  }
  function leave(){
    pointer=null;hover.clear();
    surface?.removeAttribute('data-figure-hover');
  }
  function clear(){
    events?.abort();leave();selection.clear();mark(null);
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
      pointer=at;
      if(!surface.hasAttribute('data-figure-hover'))surface.setAttribute('data-figure-hover','');
      paint();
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
    if(pointer&&clipped(host,pointer.x,pointer.y))leave();
    paint();
  }
  return {show,clear};
}
