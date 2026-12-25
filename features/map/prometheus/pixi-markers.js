import {COIN_DIAMETER} from './coin.js';
import {bodyPicking} from './scene-picking.js';
import {project,unproject} from './pixi-camera.js';

// Keep the original SVG controls, labels, keyboard handlers and visibility
// clips. The camera changes their local transforms, never the actor data.
const bounded=(x,min,max)=>Math.min(max,Math.max(min,x));
const inside=(v,lo,hi)=>lo>hi?(lo+hi)/2:bounded(v,lo,hi);
const sameLens=(a,b)=>a&&['cw','ch','cx','cy','r','F','s','D','mid','tx','tz','mode','unit','k'].every(k=>a[k]===b[k]);

function lensOf(map,rect){
  if(rect.cam)return rect.cam;
  const box=map.viewBox?.baseVal,cw=map.clientWidth,ch=map.clientHeight;
  if(!box?.width||!box.height||!cw||!ch)return;
  return {mode:'map',cw,ch,cx:box.x+box.width/2,cy:box.y+box.height/2,
    unit:Math.min(cw/box.width,ch/box.height),s:1};
}

// Inverse differential at the desired screen anchor. A badge should be
// upright in every bearing, including when a duel looks along the hex row.
// One unit before applying scale is one CSS pixel in the displayed board.
function matrix(cam,u,v,scale,dx=0,dy=0,x=0,y=0,angle=0,tilt=1){
  const {cw,ch,F,s,c,D,mid,tx,tz,cx,cy,r}=cam;
  let X,Y,a,b,C,d;
  if(cam.unit){
    X=cx+(u-cw/2)/cam.unit;Y=cy+(v-ch/2)/cam.unit;
    a=d=scale/cam.unit;b=C=0;
  }else{
    const [hx,hz]=unproject(cam,u,v);
    X=cx+hx*r;Y=cy+hz*r;
    const k=cam.ortho?scale*r/cam.k:scale*r*(D+mid*s-c*(hx*tx+hz*tz))/F;
    const h=cam.ortho?0:(u-cw/2)*c/F,f=cam.ortho?k/s:k/(s+(v-ch/2)*c/F);
    a=k*tz;b=-k*tx;C=(tx-h*tz)*f;d=(tz+h*tx)*f;
  }
  if(angle||tilt!==1){
    const sn=Math.sin(angle),cs=Math.cos(angle);
    [a,b,C,d]=[a*cs+C*sn,b*cs+d*sn,(C*cs-a*sn)*tilt,(d*cs-b*sn)*tilt];
  }
  return 'matrix('+[a,b,C,d,X-dx-a*x-C*y,Y-dy-b*x-d*y].join(' ')+')';
}

function anchor(cam,x,y,r){
  if(cam.unit)return [cam.cw/2+(x-cam.cx)*cam.unit,cam.ch/2+(y-cam.cy)*cam.unit,r*cam.unit];
  const px=(x-cam.cx)/cam.r,pz=(y-cam.cy)/cam.r;
  if(cam.ortho)return [...project(cam,px,0,pz),cam.k*r/cam.r];
  const depth=cam.D+cam.mid*cam.s-(px*cam.tx+pz*cam.tz)*cam.c;
  if(depth<=.12)return [-1,-1,0];
  return [...project(cam,px,0,pz),cam.F*r/(depth*cam.r)];
}

// Save only the attributes we own. In particular the falling coin and the
// impact clock still own opacity, and the token still owns its travel.
function binding(node){
  if(!node)return;
  const raw=node.getAttribute('transform'),hidden=node.getAttribute('visibility');
  function set(k,value){
    if(node.getAttribute(k)===value)return;
    if(value===null)node.removeAttribute(k);
    else node.setAttribute(k,value);
  }
  return {
    move:value=>set('transform',value),
    hide:yes=>set('visibility',yes?'hidden':hidden),
    restore(){set('transform',raw);set('visibility',hidden);}
  };
}

function marker(token){
  const visual=token.querySelector('[data-icarus]');
  if(!visual)return;
  const {x:X,y:Y,size:R}=visual.dataset,x=+X,y=+Y,r=+R;
  if(!(r>0&&Number.isFinite(x+y+r)))return;
  const status=token.querySelector('.combat-indicator-status');
  const bar=binding(status),badge=binding(token.querySelector('[data-direct-turn],:scope > .combat-active-turn-badge'));
  const lossNode=token.querySelector('.combat-indicator-loss-anchor'),loss=binding(lossNode);
  const tip=status?.querySelector('.combat-indicator-help'),help=binding(tip);
  const tipWidth=Number(tip?.querySelector('rect')?.getAttribute('width'));
  const eye=!!status?.querySelector('.combat-indicator-hidden-eye');
  const coin=token.classList.contains('defeated')?binding(visual):null;
  // A direct turn badge may be added before the next full SVG redraw.
  if(!bar&&!badge&&!loss&&!coin)return {token,visual,children:token.childElementCount,restore(){},paint(){}};
  // Give an already selectable fallen token its original target even when
  // its art shrinks. The extra circle has no handlers or player information.
  const hidden=visual.getAttribute('visibility')==='hidden';
  const span=coin&&visual.querySelector('image[data-arcane-coin]')?COIN_DIAMETER:1.04;
  let hit;
  if(coin){
    const ring=visual.querySelector('circle.combat-token.defeated');
    if(ring){
      hit=token.ownerDocument.createElementNS(token.namespaceURI,'circle');
      for(const key of ['cx','cy','r'])hit.setAttribute(key,ring.getAttribute(key));
      hit.setAttribute('fill','transparent');hit.setAttribute('aria-hidden','true');
      visual.before(hit);
    }
  }
  const children=token.childElementCount;
  let mx,my,falling;
  function paint(cam,items,drop,changed){
    // ICARUS lifts only the figure. The controls remain at the base of its
    // hex. A route translates the whole token, so subtract that offset once.
    const moving=(token.hasAttribute('data-prometheus-moving')||
      token.hasAttribute('transform')&&token.classList.contains('movement-planning'))&&items.find(p=>p.visual===visual);
    const dx=moving?moving.x-x:0,dy=moving?moving.y-y:0;
    const effect=coin&&drop?.visual===visual?drop.effect:null;
    const hiding=!!effect&&visual.style.opacity==='0';
    if(!changed&&!effect?.flying&&falling===hiding&&mx===dx&&my===dy)return;
    mx=dx;my=dy;falling=hiding;
    const [u,v,size]=anchor(cam,x+dx,y+dy,r);
    const {cw,ch}=cam;
    const hide=cam.face||u<0||u>cw||v<0||v>ch||!(size>0);
    bar?.hide(hide||hiding);badge?.hide(hide);loss?.hide(hide);coin?.hide(hide);
    if(hit)hit.style.pointerEvents=hide||hidden?'none':'all';
    if(effect){
      const visibility=hide||hidden?'hidden':'';
      effect.disc.style.visibility=effect.shadow.style.visibility=visibility;
    }
    if(hide)return;
    const width=Math.min(56,Math.max(22,size*.82),1.32*size,cw*.34);
    const scale=width/34,badgeScale=Math.min(1.12,width/32);
    const bottom=badge?scale*7+21*badgeScale:scale*(coin?7:21);
    const ground=span===COIN_DIAMETER;
    const diameter=ground?size*span:Math.min(68,size*span,cw*.32,ch*.32);
    const cx=ground?u:inside(u,diameter/2+2,cw-diameter/2-2);
    const cy=ground?v:inside(v,diameter/2+2,ch-diameter/2-(bar?bottom+5:2));
    if(coin){
      const k=diameter/(span*r);
      // The tactical plane already projects map coordinates. Cancelling
      // that transform makes the skull face the viewer like a UI badge.
      coin.move(ground?'matrix(1 0 0 1 0 0)':matrix(cam,cx,cy,k,dx,dy,x,y));
      const p=effect?.flying;
      if(p){
        // Keep the drop vertical on screen. Use the same centre and size as
        // the stationary marker so touchdown does not jump on zoom.
        const h=Math.min(p.height*size,Math.max(0,cy-diameter/2)*p.height/3.24);
        if(ground){
          const [sx,sy]=cam.unit?[x,y-h/cam.unit]:unproject(cam,u,v-h).map((n,i)=>n*cam.r+(i?cam.cy:cam.cx));
          effect.disc.setAttribute('transform','translate('+sx+' '+sy+') rotate('+(p.angle*180/Math.PI)+') scale('+p.scale+' '+p.scale*p.tilt+') translate('+(-x)+' '+(-y)+')');
        }else effect.disc.setAttribute('transform',matrix(cam,cx,cy-h,k*p.scale,0,0,x,y,p.angle,p.tilt));
        effect.shadow.setAttribute('r',diameter*p.spread/span/size*r);
      }
    }
    const gap=coin?diameter*.5+2:Math.max(size*cam.s*.39,width*.38);
    const by=Math.min((coin?cy:v)+gap,ch-bottom-3);
    const left=Math.max(width/2+3,badge?20*badgeScale:0);
    // When the lower edge crops the feet, take the label to the open
    // side instead of moving it up over the character.
    const side=by<v+.55*gap?(u<cw/2?1:-1)*(.5*size+left):0;
    const bx=inside(coin?cx:u+side,left,cw-left-(eye?14*scale:0));
    bar?.move(matrix(cam,bx,by,scale,dx,dy));
    badge?.move(matrix(cam,bx,by+(bar?7*scale:0)+11*badgeScale,badgeScale,dx,dy));
    if(help&&tipWidth>0){
      const f=Math.min(1.45,(cw-8)/tipWidth);
      const half=f*tipWidth/2+3,offset=(inside(bx,half,cw-half)-bx)/scale;
      help.move('translate('+offset+' -8) scale('+f/scale+')');
    }
    if(loss)loss.move(matrix(cam,bx,Math.max(26,v-.72*size),Math.min(1.4,scale*1.2),dx,dy));
  }
  function restore(){
    for(const node of [coin,bar,badge,loss,help])node?.restore();
    hit?.remove();
  }
  return {token,visual,children,lossNode,paint,restore};
}

export function cameraMarkers(){
  const picking=bodyPicking();
  let ground,lens,entries=[];
  function clear(){
    picking.clear();
    for(const entry of entries)entry.restore();
    entries=[];ground=lens=null;
  }
  function show(map,rect,items,drop){
    const cam=lensOf(map,rect);
    if(!cam||!map.querySelectorAll)return clear();
    if(map!==ground){
      clear();ground=map;
      entries=Array.from(map.querySelectorAll('.combat-token-group[data-token-id]'),marker).filter(Boolean);
    }
    const changed=!sameLens(lens,cam);
    lens=cam;
    for(let i=entries.length-1;i>=0;i--){
      let entry=entries[i];
      // A second hit can replace the damage label without changing the count.
      if(entry.children!==entry.token.childElementCount||!entry.token.isConnected||entry.lossNode?.isConnected===false){
        entry.restore();
        entry=entry.token.isConnected&&marker(entry.token);
        if(!entry){entries.splice(i,1);continue;}
        entries[i]=entry;
      }
      entry.paint(cam,items,drop,changed);
    }
    picking.show(cam,items,entries,changed);
  }
  return {clear,show};
}
