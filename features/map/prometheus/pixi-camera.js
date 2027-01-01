import {foundation} from './gaia.js';
import {applyMask} from './scene-mask.js';
import {outputSize} from './scene-output.js';
// The same camera projects Pixi vertices and the live, visibility-filtered
// SVG ground. No map clone, second campaign read or duplicate click handler.
export const cameras={map:'Karta · 80°',fight:'Strid · 43°',low:'Låg · 35°',duel:'Duell',portrait:'Porträtt'};
export const cameraMode=value=>Object.hasOwn(cameras,value)?value:'map';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function framing(map,items,profile,mode,focus,opponent,rotation=0,output){
  const box=map.viewBox?.baseVal;
  const cw=map.clientWidth,ch=map.clientHeight;
  if(!items.length||!box?.width||!box.height||!cw||!ch)return;
  const r=items[0].r;
  const scale=Math.min(cw/box.width,ch/box.height);
  const a=items.find(p=>p.id===focus)||items.find(p=>p.model==='astrid')||items[0];
  // Prefer an assigned partner. Otherwise pick the nearest rival in one
  // pass, keeping source order for ties without sorting a per-frame array.
  const partner=opponent??a.partnerId;
  let b=items.find(p=>p.id===partner&&p!==a);
  if(!b){
    const enemy=a.model==='guard'||a.model==='grave';
    let best=Infinity;
    for(const p of items){
      if(p===a||(p.model==='guard'||p.model==='grave')===enemy)continue;
      const d=(a.x-p.x)**2+(a.y-p.y)**2;
      if(d<best){best=d;b=p;}
    }
  }
  const ortho=mode==='map',face=mode==='portrait',near=face||mode==='duel';
  let cx=box.x+box.width/2,cy=box.y+box.height/2,mid=.65;
  // Orbit the viewBox centre. The floor homography, markers and inverse
  // pointer ray all consume the same camera basis as the character pass.
  let span=ch/(scale*r)*(ortho?1:.91),yaw=Number.isFinite(rotation)?rotation:0;
  let tilt=ortho?80:mode==='low'?35:43;
  if(!near&&Number.isFinite(output?.pitch))tilt=Math.min(90,Math.max(20,output.pitch));
  if(ortho)mid=0;
  if(near){
    const tall=a.model==='grave'||!face&&b?.model==='grave';
    cx=face||!b?a.x:(a.x+b.x)/2;
    cy=face||!b?a.y:(a.y+b.y)/2;
    const reach=(!face&&b?distance(a,b)/r:0);
    mid=face?({astrid:1.435,guard:1.48,lyra:1.52,evalin:.885,fire:1.59,grave:2.55}[a.model]||1.42)
      +(a.lift||0):tall?1.38:.96;
    const portraitSpan={astrid:.865,guard:.94,lyra:.92,evalin:.72,fire:1.12,grave:1.64};
    span=face?Math.max(portraitSpan[a.model]||1.12,1.04*ch/cw):
      Math.max(tall?4.3:3.03,(Math.max(4.4,reach+2.35))*ch/cw);
    if(face&&output?.fullBody){
      const height={evalin:1.2,grave:3.3,fire:3.1}[a.model]||1.95;
      mid=height*.5+(a.lift||0);
      span=height*Math.max(1.19,1.35*ch/cw);
    }
    // Look a little across the weapon shoulder. Keep the opposite
    // combatant out of the eye line in close-ups.
    yaw=face?(a.angle||0)+.29:b?Math.atan2(b.x-a.x,b.y-a.y)-Math.PI/2:0;
    tilt=face?8:profile.shadows==='ultra'?23:26;
  }
  const pitch=tilt*Math.PI/180,s=Math.sin(pitch),c=Math.cos(pitch);
  const tx=Math.sin(yaw),tz=Math.cos(yaw);
  const D=Math.max(face?4.1:near?7.8:17.2,span*1.95),F=D*ch/span;
  const {w,h,constrained}=outputSize(cw,ch,profile,output);
  const px=cw/2+(cx-box.x-box.width/2)*scale,py=ch/2+(cy-box.y-box.height/2)*scale;
  const k=scale*r;
  const cam={mode,ortho,near,face,viewWidth:box.width,cx,cy,r,focus:a.id,target:b?.id,cw,ch,D,mid,tx,tz,s,c,F,k,px,py,
    fov:360/Math.PI*Math.atan(span/(2*D))};
  return {r,cx,cy,w,h,constrained,width:span*r*cw/ch,height:span*r,cam};
}

// CSS column-major homography. Keep a nonzero third basis vector so the
// browser can invert the plane for native SVG hit testing, including touch.
export function groundMatrix({ortho,cw,ch,D,mid,tx,tz,s,c,F,k,groundK=k,px,py}){
  const z=D+mid*s;
  const row=(x,y,d)=>{
    const u=(x*tz-y*tx)/groundK,v=(x*tx+y*tz)/groundK;
    if(ortho)return [cw*.5*d+k*u,ch*.5*d+k*v*s,0,d];
    const depth=d*z-v*c;
    return [(cw*.5*depth+F*u)/D,(ch*.5*depth+F*(s*v+d*mid*c))/D,0,depth/D];
  };
  return [...row(1,0,0),...row(0,1,0),0,0,1,0,...row(-px,-py,1)];
}

export function project(cam,x,y,z){
  const {cw,ch,mid,s,c,D,F,tx,tz}=cam;
  if(cam.ortho)return [cw/2+cam.k*(x*tz-z*tx),ch/2+cam.k*((x*tx+z*tz)*s-y*c)];
  const v=x*tx+z*tz,depth=Math.max(.01,D+(mid-y)*s-v*c);
  return [cw/2+F*(x*tz-z*tx)/depth,ch/2+F*((mid-y)*c+v*s)/depth];
}

// Invert the camera ray at ground height in units of one hex radius.
export function unproject(cam,px,py){
  const {cw,ch,F,s,c,D,mid,tx,tz}=cam;
  if(cam.ortho){
    const u=(px-cw/2)/cam.k,v=(py-ch/2)/(cam.k*s);
    return [v*tx+u*tz,v*tz-u*tx];
  }
  const h=(py-ch/2)/F;
  const v=(h*(D+mid*s)-mid*c)/(s+h*c);
  const u=(px-cw/2)*(D+mid*s-v*c)/F;
  return [v*tx+u*tz,v*tz-u*tx];
}

export function screenPoint(cam,bounds,clientX,clientY,ratio=1){
  const {cx,cy,r,cw,ch}=cam;
  let lens=cam,originX=cx,originY=cy;
  if(ratio>0&&ratio!==1&&!cam.near){
    // A pinch cancels an angle transition. Anchor the first sample in
    // the displayed frame, then solve the zoom on its destination lens.
    const base=cam.zoomTarget||cam;
    const span=base.D*ch/base.F/ratio;
    const D=Math.max(17.2,span*1.95);
    // The tactical push is cancelled by manual zoom. The starting ray
    // sees the push, while the destination ray sees the player's viewBox.
    originX-=cam.shiftX||0;originY-=cam.shiftY||0;
    lens={...base,D,F:D*ch/span,k:(base.groundK??base.k)*ratio};
  }
  const [x,y]=unproject(lens,(clientX-bounds.left)*cw/bounds.width,(clientY-bounds.top)*ch/bounds.height);
  return {x:originX+r*x,y:originY+r*y};
}

// The canvas remains a sibling so the floor's perspective is never applied
// twice. The original ground owns its zoom and all keyboard/pointer handlers.
export function perspectiveLayer(map,canvas,projectGround){
  const parent=map.parentElement,doc=map.ownerDocument;
  const holder=doc.createElement('div');
  holder.style.cssText='position:absolute;overflow:hidden;pointer-events:none;isolation:isolate';
  holder.setAttribute('aria-hidden','true');
  const restore=[];
  function change(el,key,value){
    const prior=el.style[key];
    restore.push(()=>{el.style[key]=prior;});
    el.style[key]=value;
  }
  // Both the embedded board and the separate GAIA battle use a full-size
  // SVG. Inset its sibling without clearing the transform for a layout read.
  // Leave standalone trials and potentially letterboxed boards alone.
  const gaia=!projectGround&&map.closest?.('#combatBody')?.gaia;
  const fillsBoard=(parent.matches?.('.adventure-tactical-overlay #combatPage .combat-board')||
    gaia&&parent.matches?.('#combatPage #combatBody .combat-board'))&&
    map.classList.contains('combat-map-svg');
  if(fillsBoard)holder.style.inset='0';
  else{
    if(getComputedStyle(parent).position==='static')change(parent,'position','relative');
    change(parent,'overflow','hidden');
  }
  change(map,'transformOrigin','0 0');
  change(map,'transformBox','border-box');
  change(map,'overflow','visible');
  change(map,'transform','none');
  holder.append(canvas);map.after(holder);
  const base=gaia?foundation(parent,map,gaia):null;
  let current,previousMask,previousRevision,paved=false;
  function paving(enabled){
    if(paved===enabled)return;
    paved=enabled;
    // Keep the original SVG as the interactive layer. Switch only after
    // a successful frame and restore its raster if the 3D view goes away.
    if(enabled){
      map.before(holder);
      map.setAttribute('data-gaia-paved','');
    }else{
      map.removeAttribute('data-gaia-paved');
      map.after(holder);
    }
  }
  function place(cam,showPaving=false){
    paving(showPaving);
    const last=current;
    current=cam;
    // The projected pixels use the same explored-room union as tactical
    // movement and hit targets. Empty masks stay fully closed.
    const mask=map.querySelector('#encounter-discovery');
    const revision=mask?.dataset.revision;
    const same=last&&last.cw===cam.cw&&last.ch===cam.ch&&last.mode===cam.mode&&last.near===cam.near&&last.face===cam.face;
    const stable=same&&last.px===cam.px&&last.py===cam.py&&last.tx===cam.tx&&last.tz===cam.tz&&
      last.s===cam.s&&last.c===cam.c&&last.ortho===cam.ortho&&
      (cam.ortho?last.groundK===cam.groundK&&(!cam.groundK||last.k===cam.k):
        last.F===cam.F&&last.k===cam.k&&last.D===cam.D&&last.mid===cam.mid);
    if(stable&&mask===previousMask&&revision===previousRevision&&
       (!(mask||base||projectGround?.gaia)||last.k===cam.k&&last.cx===cam.cx&&last.cy===cam.cy&&last.r===cam.r))return;
    previousMask=mask;
    previousRevision=revision;
    const matrixValues=groundMatrix(cam),matrix='matrix3d('+matrixValues.join(',')+')';
    if(!fillsBoard){
      // A standalone SVG can be letterboxed inside a larger container.
      map.style.transform='none';
      const outer=parent.getBoundingClientRect(),bounds=map.getBoundingClientRect();
      holder.style.left=(bounds.left-outer.left-parent.clientLeft)+'px';
      holder.style.top=(bounds.top-outer.top-parent.clientTop)+'px';
      holder.style.width=cam.cw+'px';holder.style.height=cam.ch+'px';
    }
    holder.dataset.camera=cam.mode;
    // In a portrait the horizon can run through the finite map. Soften it
    // without cloning the underlying image or revealing unexplored tiles.
    holder.style.background=cam.face?
      'radial-gradient(ellipse at 76% 32%,#a6754e55,transparent 58%),linear-gradient(#111c2c,#263445 43%,#1d2835df 58%,#0f18227a)':
      cam.near?'radial-gradient(ellipse,#09182a00 46%,#08132170)':'none';
    map.style.transform=matrix;
    base?.place(cam);
    projectGround?.(matrix,matrixValues,cam);
    applyMask(holder,mask,cam);
    // Classic controls use 'fight' for free navigation, regardless of tilt.
    map.prometheusProjection={mode:cam.near?(cam.face?'portrait':'duel'):'fight',camera:cam.mode,point:(x,y,ratio=1)=>{
      const box=map.viewBox.baseVal;
      const lens=current.near||!box.width?current:{...current,
        cx:box.x+box.width/2+(current.shiftX||0),cy:box.y+box.height/2+(current.shiftY||0)};
      return screenPoint(lens,holder.getBoundingClientRect(),x,y,ratio*current.viewWidth/box.width);
    }};
  }
  function remove(keepGround=false){
    if(!keepGround)projectGround?.(null);
    if(paved)map.removeAttribute('data-gaia-paved');
    delete map.prometheusProjection;
    base?.remove();
    holder.remove();
    for(const undo of restore.reverse())undo();
  }
  return {holder,place,remove,fullBoard:!!fillsBoard};
}
