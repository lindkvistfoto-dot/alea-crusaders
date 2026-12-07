import './atmosphere.css';
import { canAnimate, sceneBox } from './atmosphere-model.js';

export function observeTrophyAtmosphere({ page, viewport, scene, ready, enabled=true }) {
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let visible=typeof IntersectionObserver!=='function', allowed=enabled;
  let dead=false, failed=false, mounted=null, layer=null, loading=false, request=0;
  let elapsed=0, previous=0;
  const isActive=()=>!dead && !failed && canAnimate({
    ready:ready(), visible:!page.hidden && !page.classList.contains('hidden') &&
      viewport.clientWidth>0 && viewport.clientHeight>0,
    onScreen:visible, tabVisible:!document.hidden, reduced:reduced.matches, enabled:allowed,
  });

  function stop() {
    if(request) cancelAnimationFrame(request);
    request=0;previous=0;
  }
  function size() {
    if(!layer) return;
    const rect=sceneBox(viewport.clientWidth,viewport.clientHeight);
    for(const [key,value] of Object.entries(rect)) layer.style[key]=value+'px';
  }
  function tick(now) {
    request=0;
    if(!isActive()) {stop();return;}
    const dt=previous?now-previous:Infinity;
    if(dt>=interval-1) {
      elapsed+=previous?Math.min(dt,100)*.001:0;
      previous=now;
      mounted.render(elapsed);
    }
    request=requestAnimationFrame(tick);
  }
  let interval=1000/40;
  async function reconcile() {
    if(!isActive()) {
      if(layer) layer.hidden=reduced.matches || !allowed;
      stop();
      return;
    }
    if(mounted) {
      layer.hidden=false;
      size();
      if(!request) request=requestAnimationFrame(tick);
      return;
    }
    if(loading) return;
    loading=true;
    try {
      const {makeAtmosphereRenderer}=await import('./atmosphere-renderer.js');
      if(!isActive()) return;
      const mobile=viewport.clientWidth<720 || window.matchMedia('(pointer: coarse)').matches;
      interval=1000/(mobile?30:40);
      const renderer=await makeAtmosphereRenderer(mobile);
      if(!isActive()) {renderer.destroy();return;}
      mounted=renderer;
      layer=document.createElement('div');
      layer.className='trophy-atmosphere-layer';
      layer.setAttribute('aria-hidden','true');
      mounted.canvas.addEventListener('webglcontextlost',event=>{
        event.preventDefault();
        failed=true;stop();layer.remove();
        viewport.dataset.atmosphere='static';
      },{once:true});
      layer.append(mounted.canvas);scene.append(layer);size();
      viewport.dataset.atmosphere='pixi';
      request=requestAnimationFrame(tick);
    } catch {
      // The untouched painting remains fully usable on devices without WebGL.
      failed=true;
      viewport.dataset.atmosphere='static';
    } finally {loading=false;}
  }
  const attributes=new MutationObserver(reconcile);
  attributes.observe(page,{attributes:true,attributeFilter:['class','hidden']});
  if(page!==viewport) attributes.observe(viewport,{attributes:true,attributeFilter:['data-ready']});
  const intersection=typeof IntersectionObserver==='function'
    ? new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;void reconcile();}) : null;
  intersection?.observe(viewport);
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(()=>{size();void reconcile();}):null;
  resize?.observe(viewport);
  document.addEventListener('visibilitychange',reconcile);
  reduced.addEventListener('change',reconcile);
  void reconcile();
  return {
    setEnabled(value) {allowed=Boolean(value);void reconcile();},
    destroy() {
      dead=true;stop();attributes.disconnect();intersection?.disconnect();resize?.disconnect();
      reduced.removeEventListener('change',reconcile);
      document.removeEventListener('visibilitychange',reconcile);
      mounted?.destroy();layer?.remove();delete viewport.dataset.atmosphere;
    },
  };
}
