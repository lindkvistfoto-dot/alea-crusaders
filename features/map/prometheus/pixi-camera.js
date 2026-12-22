// The same camera projects Pixi vertices and the live, visibility-filtered
// SVG ground. No map clone, second campaign read or duplicate click handler.
export const cameras={map:'Karta · 80°',fight:'Strid · 43°',duel:'Duell',portrait:'Porträtt'};
export const cameraMode=(value,profile)=>Object.hasOwn(cameras,value)?value:profile?.shadows?'fight':'map';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function framing(map,items,profile,mode,focus,opponent){
  const box=map.viewBox?.baseVal;
  const cw=map.clientWidth,ch=map.clientHeight;
  if(mode==='map'||!box?.width||!box.height||!cw||!ch)return;
  const r=items[0].r;
  const scale=Math.min(cw/box.width,ch/box.height);
  const a=items.find(p=>p.id===focus)||items.find(p=>p.model==='astrid')||items[0];
  const rivals=items.filter(p=>p!==a&&['guard','grave'].includes(p.model)!==['guard','grave'].includes(a.model));
  const b=items.find(p=>p.id===opponent&&p!==a)||rivals.sort((l,h)=>distance(a,l)-distance(a,h))[0];
  const face=mode==='portrait',near=face||mode==='duel';
  let cx=box.x+box.width/2,cy=box.y+box.height/2,mid=.65;
  let span=ch/(scale*r)*.91,yaw=0,tilt=43;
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
    // Look a little across the weapon shoulder. Keep the opposite
    // combatant out of the eye line in close-ups.
    yaw=face?(a.angle||0)+.29:b?Math.atan2(b.x-a.x,b.y-a.y)-Math.PI/2:0;
    tilt=face?8:26;
  }
  const pitch=tilt*Math.PI/180,s=Math.sin(pitch),c=Math.cos(pitch);
  const tx=Math.sin(yaw),tz=Math.cos(yaw);
  const D=Math.max(face?4.1:near?7.8:17.2,span*1.95),F=D*ch/span;
  const cap=Math.min(profile.limit/Math.max(cw,ch),Math.sqrt(8294400/(cw*ch)));
  const density=Math.min(cap,profile.shadows==='ultra'?2.5:profile.shadows?2:profile.fps===30?1:1.5);
  const w=Math.max(1,Math.round(cw*density)),h=Math.max(1,Math.round(ch*density));
  const px=cw/2+(cx-box.x-box.width/2)*scale,py=ch/2+(cy-box.y-box.height/2)*scale;
  const k=scale*r;
  const cam={mode,near,face,viewWidth:box.width,cx,cy,r,focus:a.id,target:b?.id,cw,ch,D,mid,tx,tz,s,c,F,k,px,py,
    fov:360/Math.PI*Math.atan(span/(2*D))};
  return {r,cx,cy,w,h,width:span*r*cw/ch,height:span*r,cam};
}

// CSS column-major homography. Keep a nonzero third basis vector so the
// browser can invert the plane for native SVG hit testing, including touch.
export function groundMatrix({cw,ch,D,mid,tx,tz,s,c,F,k,px,py}){
  const z=D+mid*s;
  const row=(x,y,d)=>{
    const u=(x*tz-y*tx)/k,v=(x*tx+y*tz)/k;
    const depth=d*z-v*c;
    return [(cw*.5*depth+F*u)/D,(ch*.5*depth+F*(s*v+d*mid*c))/D,0,depth/D];
  };
  return [...row(1,0,0),...row(0,1,0),0,0,1,0,...row(-px,-py,1)];
}

export function project(cam,x,y,z){
  const {cw,ch,mid,s,c,D,F,tx,tz}=cam;
  const v=x*tx+z*tz,depth=Math.max(.01,D+(mid-y)*s-v*c);
  return [cw/2+F*(x*tz-z*tx)/depth,ch/2+F*((mid-y)*c+v*s)/depth];
}

// Invert the camera ray at ground height in units of one hex radius.
export function unproject(cam,px,py){
  const {cw,ch,F,s,c,D,mid,tx,tz}=cam;
  const h=(py-ch/2)/F;
  const v=(h*(D+mid*s)-mid*c)/(s+h*c);
  const u=(px-cw/2)*(D+mid*s-v*c)/F;
  return [v*tx+u*tz,v*tz-u*tx];
}

export function screenPoint(cam,bounds,clientX,clientY,ratio=1){
  const {cx,cy,r,cw,ch}=cam;
  let lens=cam;
  if(ratio>0&&ratio!==1&&!cam.near){
    const span=cam.D*ch/cam.F/ratio;
    const D=Math.max(17.2,span*1.95);
    lens={...cam,D,F:D*ch/span};
  }
  const [x,y]=unproject(lens,(clientX-bounds.left)*cw/bounds.width,(clientY-bounds.top)*ch/bounds.height);
  return {x:cx+r*x,y:cy+r*y};
}

// The canvas remains a sibling so the floor's perspective is never applied
// twice. The original ground owns its zoom and all keyboard/pointer handlers.
export function perspectiveLayer(map,canvas){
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
  if(getComputedStyle(parent).position==='static')change(parent,'position','relative');
  change(parent,'overflow','hidden');
  change(map,'transformOrigin','0 0');
  change(map,'transformBox','border-box');
  change(map,'overflow','visible');
  change(map,'transform','none');
  holder.append(canvas);map.after(holder);
  let previous,current;
  function place(cam){
    const matrix='matrix3d('+groundMatrix(cam).join(',')+')';
    current=cam;
    if(matrix===previous)return;
    previous=matrix;
    const outer=parent.getBoundingClientRect();
    // Read layout with the unprojected plane. The SVG can be letterboxed.
    map.style.transform='none';
    const bounds=map.getBoundingClientRect();
    holder.style.left=(bounds.left-outer.left-parent.clientLeft)+'px';
    holder.style.top=(bounds.top-outer.top-parent.clientTop)+'px';
    holder.style.width=cam.cw+'px';holder.style.height=cam.ch+'px';
    holder.dataset.camera=cam.mode;
    // In a portrait the horizon can run through the finite map. Soften it
    // without cloning the underlying image or revealing unexplored tiles.
    holder.style.background=cam.face?
      'radial-gradient(ellipse at 76% 32%,#a6754e55,transparent 58%),linear-gradient(#111c2c,#263445 43%,#1d2835df 58%,#0f18227a)':
      cam.near?'radial-gradient(ellipse,#09182a00 46%,#08132170)':'none';
    map.style.transform=matrix;
    map.prometheusProjection={mode:cam.mode,point:(x,y,ratio=1)=>{
      const box=map.viewBox.baseVal;
      const lens=current.near||!box.width?current:{...current,cx:box.x+box.width/2,cy:box.y+box.height/2};
      return screenPoint(lens,holder.getBoundingClientRect(),x,y,ratio*current.viewWidth/box.width);
    }};
  }
  function remove(){
    delete map.prometheusProjection;
    holder.remove();
    for(const undo of restore.reverse())undo();
  }
  return {holder,place,remove};
}
