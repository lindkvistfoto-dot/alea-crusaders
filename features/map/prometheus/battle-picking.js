import {battleChoices} from './arcane-battle.js';
import {doublePick,feedback,feedbackLayer} from './desktop-picking.js';

const tokenSelector='.combat-token-group[data-token-id]';
const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};

// Hit-test only painted, authorised SVG cells. In particular never replace
// an off-board drop with the nearest cell from the full terrain model.
export function groundHit(map,nodes){
  let cell,hit;
  for(const node of nodes){
    if(node.ownerSVGElement!==map||!node.matches('polygon.combat-hex[data-q][data-r]'))continue;
    if(node.classList.contains('combat-movement-hit'))hit=node;
    else {cell=node;break;}
  }
  return cell&&{cell,reachable:!!hit&&hit.dataset.q===cell.dataset.q&&hit.dataset.r===cell.dataset.r};
}

// Follow the game's predecessor tree, including earth paths, without a new
// terrain search for each mouse sample. Commit still revalidates the route.
export function previewSteps(reachable,actor,goal){
  const origin=actor.q+','+actor.r;
  if(!reachable.has(goal)||goal===origin)return [];
  if(reachable.routes)return reachable.routes.get(goal)?.path||[];
  const steps=[],seen=new Set();
  for(let key=goal;key!==origin;key=reachable.predecessors.get(key)){
    if(!key||seen.has(key))return [];
    seen.add(key);
    const [q,r]=key.split(',').map(Number);
    steps.push({q,r});
  }
  return steps.reverse();
}

function dragGuide(actor){
  const reachable=combatReachableHexes(actor),g=combatRuntimeGeometry();
  const ns='http://www.w3.org/2000/svg';
  const group=document.createElementNS(ns,'g'),road=document.createElementNS(ns,'polyline');
  group.style.pointerEvents='none';group.setAttribute('aria-hidden','true');
  road.style.cssText='fill:none;stroke:#ffe498;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:6 5;vector-effect:non-scaling-stroke';
  const pawn=document.createElementNS(ns,'path');
  pawn.setAttribute('d','M0 -0.56a.21 .21 0 1 1 0 .42a.21 .21 0 1 1 0 -.42 M-.42 .36Q-.38 -.09 0 -.09Q.38 -.09 .42 .36Z');
  pawn.style.cssText='fill:#fff1c6;fill-opacity:.68;stroke:#422e13;stroke-width:.025';
  group.append(road,pawn);
  let last;
  return {
    clear(){last=null;group.remove();},
    draw(hit){
      if(!hit?.reachable)return this.clear();
      if(last===hit.cell)return;
      last=hit.cell;
      const {q,r}=last.dataset;
      const path=previewSteps(reachable,actor,q+','+r);
      if(!path.length)return this.clear();
      const points=[actor,...path].map(p=>[g.offsetX+g.xPitch*(Number(p.q)+p.r/2),g.offsetY+g.rowPitch*p.r]);
      road.setAttribute('points',points.join(' '));
      pawn.setAttribute('transform','translate('+points.at(-1)+') scale('+g.size+')');
      feedbackLayer(last.parentNode).append(group);
    }
  };
}

export function battlePicking(host,context,surface,inspect,focus,center){
  const events=new AbortController(),options={capture:true,signal:events.signal};
  const ui=feedback(document),pair=doublePick();
  let alt,drag,guide,over=false;
  const live=()=>context.active&&context.presented&&!document.hidden&&
    !document.documentElement.classList.contains('adventure-encounter-report');
  const inside=e=>live()&&surface()?.contains(e.target);
  const under=e=>groundHit(surface(),document.elementsFromPoint(e.clientX,e.clientY));
  const on=(el,type,fn)=>el.addEventListener(type,fn,options);
  function paint(e,hit,select=false,moving=false){
    if(!hit)return ui.hide();
    const {cell,reachable}=hit;
    const {q,r,moveCost}=cell.dataset;
    const details=reachable&&moveCost?' · kostnad '+moveCost+
      (moving?' · kvar '+Math.max(0,combatMovementAllowance(combatMovementPlanningActor())-Number(moveCost)):'')+
      (cell.classList.contains('move-action-kept')?' · handling kvar':' · full rörelse'):'';
    const blocked=moving&&!reachable;
    ui.mark(select?'selected':'hover',cell.parentNode,cell.getAttribute('points'),
      blocked?'#ed8475':select?'#ffe1a0':'#80dcf5');
    ui.show(e,'Hex '+q+', '+r+(blocked?' · ej valbar':details));
  }
  function abort(){
    alt=null;over=false;ui.clear();pair(null);
    guide?.clear();guide=null;
    const old=drag;drag=null;
    if(old&&old===combatMovementDrag){
      combatMovementDrag=null;
      if(old.token.hasPointerCapture(old.pointerId))old.token.releasePointerCapture(old.pointerId);
    }
  }
  on(host,'pointerover',e=>{over=inside(e);});
  on(host,'pointerleave',()=>{over=false;ui.hide();});
  on(host,'pointerdown',e=>{
    if(e.pointerType!=='mouse'||!inside(e))return;
    ui.hide();alt=null;
    if(e.button!==0)return;
    if(e.altKey){
      stop(e);pair(null);combatMovementLastClick=null;
      alt={x:e.clientX,y:e.clientY,id:e.pointerId};
      return;
    }
    const token=e.target.closest(tokenSelector);
    if(token)ui.mark('selected');
    if(token?.classList.contains('movement-planning')&&!e.target.closest('[role="button"]')){
      // Use the native drag's origin and pointer capture. The illustration
      // remains at the saved position until the normal command is confirmed.
      combatMapLastPointerType='mouse';
    }
  });
  on(host,'pointermove',e=>{
    if(e.pointerType!=='mouse')return;
    const native=combatMovementDrag;
    if(native?.pointerId===e.pointerId){
      drag=native;
      stop(e);
      if(!live()||drag.svg!==surface())return abort();
      const p=combatSvgPoint(e,drag.svg);
      if(p&&Math.hypot(p.x-drag.startPoint.x,p.y-drag.startPoint.y)>3)drag.moved=true;
      if(drag.moved){
        const hit=under(e),actor=combatMovementPlanningActor();
        if(!actor||String(actor.id)!==drag.combatantId)return abort();
        if(hit?.reachable)guide??=dragGuide(actor);
        guide?.draw(hit);
        paint(e,hit,false,true);
      }
      return;
    }
    if(!inside(e)||e.buttons)return ui.hide();
    const token=!e.altKey&&e.target.closest(tokenSelector);
    if(token){
      ui.mark('hover');
      ui.show(e,token.querySelector(':scope > title')?.textContent);
    }else paint(e,under(e));
  });
  on(host,'pointerup',e=>{
    if(e.pointerType!=='mouse'||!drag||drag.pointerId!==e.pointerId)return;
    const saved=drag;
    if(saved!==combatMovementDrag||!saved.moved){drag=null;return;}
    stop(e);
    const hit=live()&&surface()===saved.svg&&under(e);
    abort();over=Boolean(hit);
    combatMovementSuppressClickUntil=Date.now()+350;
    combatMapSuppressClickUntil=Date.now()+350;
    if(hit?.reachable&&String(combatMovementPlanningActor()?.id)===saved.combatantId){
      combatSetMovementPreview(+hit.cell.dataset.q,+hit.cell.dataset.r);
    }
  });
  on(host,'click',e=>{
    if(e.button!==0||e.pointerType!=='mouse'||!inside(e))return;
    if(Date.now()<combatMapSuppressClickUntil)return stop(e);
    if(alt||e.altKey){
      stop(e);
      const start=alt;alt=null;
      if(!start||start.id!==e.pointerId||Math.hypot(start.x-e.clientX,start.y-e.clientY)>5)return;
      const hit=under(e);
      if(!hit)return;
      const {cell,reachable}=hit;
      if(combatMovementPlanningActor()){
        if(reachable)combatSetMovementPreview(+cell.dataset.q,+cell.dataset.r);
        else paint(e,hit,false,true);
      }else if(cell.getAttribute('onclick')?.startsWith('combatSetMagicAreaCenter(')){
        cell.onclick(e);
      }else paint(e,hit,true);
      return;
    }
    const token=e.target.closest(tokenSelector);
    const id=token?.dataset.tokenId;
    if(!combatMovementPlanningActor()&&!e.target.closest('[role="button"]')&&pair(id,e)){
      stop(e);inspect(id);return;
    }
    if(!id&&!e.target.closest('[onclick]'))paint(e,under(e),true);
  });
  on(host,'dblclick',e=>{
    if(combatMapLastPointerType==='mouse'&&inside(e)&&(e.altKey||e.target.closest(tokenSelector)))stop(e);
  });
  on(window,'keydown',e=>{
    if(!['Enter','Escape'].includes(e.key)||e.repeat||e.defaultPrevented||e.isComposing||
       e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!live()||!over||
       e.target.closest?.('input,textarea,select,button,a,[contenteditable],[role="button"]')||
       document.querySelector('dialog[open],[aria-modal="true"]:not(.hidden,[hidden])'))return;
    if(window.frameElement&&window.parent.document.querySelector('dialog[open],[aria-modal="true"]:not(.hidden,[hidden])'))return;
    if(e.key==='Escape')ui.clear();
    const actor=combatMovementPlanningActor();
    if(!actor||combatMovementCommitting||window.aleaPlayerTurns?.deciding)return;
    if(e.key==='Escape'){stop(e);abort();combatCancelMovementPanel();return;}
    const button=host.querySelector('.combat-movement-panel .combat-confirm-movement:enabled');
    if(!combatMovementDrag&&combatMovementPlan?.cost>0&&button?.getClientRects().length&&combatCanPlanMovement(actor)){
      stop(e);button.click();
    }
  });
  on(host,'pointercancel',e=>{
    if(e.pointerType!=='mouse')return;
    if(combatMovementDrag?.pointerId===e.pointerId){drag=combatMovementDrag;stop(e);}
    abort();
  });
  on(host,'lostpointercapture',e=>{if(drag?.pointerId===e.pointerId)abort();});
  on(window,'blur',abort);
  on(window,'pagehide',()=>{abort();events.abort();});
  return e=>{
    if(!inside(e)||e.target.closest('[role="button"]'))return;
    ui.hide();pair(null);
    const map=surface(),id=!e.altKey&&e.target.closest(tokenSelector)?.dataset.tokenId;
    const hit=under(e),point=combatSvgPoint(e,map);
    return ()=>battleChoices({host,context,map,id,hit,point,ui,focus,center,e});
  };
}
