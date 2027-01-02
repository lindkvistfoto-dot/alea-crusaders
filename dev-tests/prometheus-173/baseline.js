import {pixiBoard} from '../../features/map/prometheus/pixi-board.js';
import {encounter,mount,radius} from '../bystrid-rotation/trial.js';
import {preset} from './plan.js';

// Keep the original SVG in layout for the real board controller and its
// projection. The paired renderer already drew the ground and markers.
// Clip the entire SVG including the native, pointer-enabled hit polygons.
function ground(host,trial,{center,span}){
  const doc=host.ownerDocument;
  const layer=doc.createElement('div');
  layer.className='combat-board';
  layer.style.cssText='position:absolute;inset:0;pointer-events:none';
  const map=doc.createElementNS('http://www.w3.org/2000/svg','svg');
  map.setAttribute('class','combat-map-svg');
  map.setAttribute('aria-hidden','true');
  map.style.cssText='position:absolute;inset:0;width:100%;height:100%;clip-path:inset(100%);pointer-events:none';
  mount(map,trial,1);
  map.setAttribute('viewBox',[center[0]-span/2,center[1]-span/2,span,span].map(x=>x*radius).join(' '));
  layer.append(map);
  host.append(layer);
  return {map,layer};
}

// Match the submitted camera in the SVG's own CSS viewport. Nothing here
// resizes either render target or mutates a pose shared with camera two.
function project(rect,frame,items){
  const {cam}=frame.rect,{cw,ch}=rect.cam;
  const scale=cw/cam.cw;
  rect.cx=cam.cx*radius;rect.cy=cam.cy*radius;rect.r=radius;
  rect.cam={...cam,cw,ch,r:radius,cx:rect.cx,cy:rect.cy,viewWidth:cam.viewWidth*radius,
    k:cam.k*scale,F:cam.F*scale,px:cam.px*scale,py:cam.py*ch/cam.ch};
  const source=new Map(items.map(p=>[p.id,p.visual]));
  return frame.ready.map(p=>{
    const visual=source.get(p.id);
    if(!visual)throw Error('Bystrid saknar en figur från jämförelsen.');
    const x=p.x*radius,y=p.y*radius,token=visual.parentNode;
    const dx=x-Number(visual.dataset.x),dy=y-Number(visual.dataset.y);
    if(Math.hypot(dx,dy)>.001){
      token.setAttribute('data-prometheus-moving','');
      token.setAttribute('transform','translate('+dx+' '+dy+')');
    }else if(token.hasAttribute('data-prometheus-moving')){
      token.removeAttribute('data-prometheus-moving');
      token.removeAttribute('transform');
    }
    return {...p,visual,x,y,r:radius,dx:(p.dx||0)*radius,dy:(p.dy||0)*radius};
  });
}

export function startClassic({config,world,ui,views,step,fail,signal}){
  const trial=encounter(false),host=ui.board,canvas=views.board.canvas;
  const {map,layer}=ground(host,trial,preset(config.size));
  let driver,stamp,stopped=false,failure;
  function stop(){
    if(stopped)return;
    stopped=true;
    signal.removeEventListener('abort',stop);
    try{driver?.stop();}
    finally{
      if(canvas.parentNode!==host)host.append(canvas);
      layer.remove();
    }
  }
  function failed(error){
    if(stopped||failure)return;
    failure=error;
    // pixiBoard schedules its successor after draw. Cancel that callback
    // once the current pulse has unwound, even on a synchronous exception.
    queueMicrotask(()=>{if(!stopped){stop();fail(error);}});
  }
  try{
    if(signal.aborted){stop();return stop;}
    signal.addEventListener('abort',stop,{once:true});
    const companions=['lyra','evalin','fire'].map(id=>({
      id,model:id,visual:map.querySelector('[data-token-id="'+id+'"] [data-icarus]')
    }));
    // step owns both GPU admission and the one canonical pair of draws.
    // The façade lends the actual map canvas to the old projection only.
    const facade={
      canvas,name:views.board.name,limit:views.board.limit,software:views.board.software,
      canDraw:()=>true,destroy(){},
      draw(items,rect){
        if(stopped||failure)return;
        try{
          const frame=step(stamp);
          if(!frame?.ready?.length||stopped)return;
          return project(rect,frame,items);
        }catch(error){failed(error);}
      }
    };
    const state={...trial,enabled:true,motion:true,viewer:'trial',root:host,camera:'map',pitch:80,
      room:()=>world.room,roomRadius:radius,timeOfDay:'morning',cameraVisible:()=>true,
      acquireRoom:async()=>facade};
    driver=pixiBoard({view:()=>state,mode:config.profile,loadout:()=> 'right-dual',
      magic:{idleActors:()=>companions,share(){}},clock:{},resume(){},
      meter:{scenePulse(now){stamp=now;},sceneEvent(event){
        if(event==='retry')failed(Error('Bystrids kartprojektion avbröts.'));
      }},
      onFallback:()=>failed(Error('Bystrid kunde inte fortsätta jämförelsen.'))});
    if(!driver.sync(state))throw Error('Bystrid behöver ett synligt kartfönster.');
    return stop;
  }catch(error){stop();throw error;}
}
