import {expect,it} from 'vitest';
import {cameraMarkers} from '../features/map/prometheus/pixi-markers.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';

function element(attrs={}){
  const attributes=new Map(Object.entries(attrs));
  const links={};
  return {style:{},dataset:{},isConnected:true,childElementCount:3,changes:0,
    getAttribute:key=>attributes.get(key)??null,
    setAttribute(key,value){attributes.set(key,String(value));this.changes++;},
    removeAttribute(key){attributes.delete(key);this.changes++;},
    hasAttribute:key=>attributes.has(key),
    querySelector:key=>links[key]||null,
    link(key,node){links[key]=node;},
    remove(){this.isConnected=false;}};
}
function stage(){
  const map={viewBox:{baseVal:{x:-390,y:-328,width:780,height:656}},clientWidth:780,clientHeight:656};
  const items=[],tokens=[];
  function actor(id,x,y,dead){
    const token=element(),visual=element(),bar=element({transform:'translate(2 5) scale(4)',tabindex:'0','aria-label':'KP 12/18'});
    const badge=element({transform:'translate(1 7)'}),help=element({transform:'translate(0 -10)'});
    const hit=element();
    token.classList={contains:name=>dead&&name==='defeated'};
    visual.before=node=>{node.isConnected=true;};
    token.ownerDocument={createElementNS:()=>hit};
    visual.dataset={x,y,size:100};
    token.link('[data-icarus]',visual);
    token.link('.combat-indicator-status',bar);
    bar.link('.combat-indicator-help',help);help.link('rect',element({width:'131'}));
    if(dead)visual.link('circle.combat-token.defeated',element({cx:x,cy:y,r:52}));
    else token.link('[data-direct-turn],:scope > .combat-active-turn-badge',badge);
    items.push({id,x,y,r:100,model:dead?'guard':'astrid',visual,angle:.6});
    tokens.push(token);
    return {token,bar,visual,badge,help,hit};
  }
  const a=actor('a',0,0,false),b=actor('b',100,-50,true);
  map.querySelectorAll=()=>tokens;
  const markers=cameraMarkers();
  function show(mode,drop){
    const rect=framing(map,items,{limit:3840,shadows:'ultra'},mode,'a','b')||{r:100};
    markers.show(map,rect,items,drop);
    return rect.cam;
  }
  return {a,b,map,items,markers,show};
}
it('keeps projected hit regions unpainted, discoverable by OLYMPUS and removable on concealment',()=>{
  const {a,show,markers}=stage();
  show('fight');
  expect(a.hit.getAttribute('style')).toBe('fill:none');
  expect(a.hit.getAttribute('pointer-events')).toBe('visibleFill');
  expect(a.hit.hasAttribute('data-prometheus-body')).toBe(true);
  expect(a.hit.getAttribute('fill')).toBe('transparent');
  expect(a.hit.getAttribute('points').split(' ')).toHaveLength(8);
  a.visual.setAttribute('visibility','hidden');
  show('fight');
  expect(a.hit.isConnected).toBe(false);
  markers.clear();
});
function point(el,x,y,cam,move=0,dy=0){
  const [a,b,c,d,e,f]=el.getAttribute('transform').slice(7,-1).split(' ').map(Number);
  const u=x*a+y*c+e+move,v=x*b+y*d+f+dy;
  return cam?project(cam,(u-cam.cx)/cam.r,0,(v-cam.cy)/cam.r):[u,v];
}
it.each(['map','fight','duel'])('holds the native bar, turn badge and fallen art upright with bounded size in %s',mode=>{
  const {a,b,show,markers}=stage();
  const cam=show(mode);
  for(const [el,x,y,w,max] of [[a.bar,0,0,34,57],[a.badge,0,0,36,42],[b.visual,100,-50,104,70]]){
    const [x0,y0]=point(el,x-w/2,y,cam),[x1,y1]=point(el,x+w/2,y,cam);
    expect(y0).toBeCloseTo(y1,5);
    expect(x1-x0).toBeGreaterThan(30);expect(x1-x0).toBeLessThan(max);
  }
  const writes=[a.bar.changes,a.badge.changes,b.visual.changes];
  show(mode);
  expect([a.bar.changes,a.badge.changes,b.visual.changes]).toEqual(writes);
  expect(b.hit.getAttribute('r')).toBe('52');
  expect(a.bar.getAttribute('aria-label')).toBe('KP 12/18');
  markers.clear();markers.clear();
  expect(b.hit.isConnected).toBe(false);
  expect(a.bar.getAttribute('transform')).toBe('translate(2 5) scale(4)');
  expect(a.badge.getAttribute('transform')).toBe('translate(1 7)');
  expect(a.help.getAttribute('transform')).toBe('translate(0 -10)');
  expect(b.visual.getAttribute('transform')).toBeNull();
});
it('keeps bars readable at small scale, recovers from portrait and does not change hidden state on exit',()=>{
  const {a,b,show,map,markers}=stage();
  b.visual.setAttribute('visibility','hidden');
  show('portrait');
  expect(a.bar.getAttribute('visibility')).toBe('hidden');
  expect(a.badge.getAttribute('visibility')).toBe('hidden');
  expect(b.hit.style.pointerEvents).toBe('none');
  Object.assign(map.viewBox.baseVal,{x:-1950,y:-1640,width:3900,height:3280});
  show('map');
  expect(a.bar.getAttribute('visibility')).toBeNull();
  expect((point(a.bar,17,0)[0]-point(a.bar,-17,0)[0])/5).toBeCloseTo(22);
  markers.clear();
  expect(b.visual.getAttribute('visibility')).toBe('hidden');
});
it.each(['move','plan'])('moves once with the live token and releases stale nodes on SVG replacement (%s)',kind=>{
  const {a,items,show,markers}=stage();
  show('fight');
  if(kind==='move')a.token.setAttribute('data-prometheus-moving','1');
  else{
    a.token.setAttribute('transform','translate(74 0)');
    a.token.classList.contains=name=>name==='movement-planning';
  }
  items[0].x=74;
  const cam=show('fight');
  const [x]=point(a.bar,0,0,cam,74);
  expect(x).toBeCloseTo(project(cam,74/cam.r,0,0)[0],5);
  a.token.isConnected=false;
  show('fight');
  expect(a.bar.getAttribute('transform')).toBe('translate(2 5) scale(4)');
  markers.clear();
});
it('projects identical status and turn markers before and after a moving token rebases to its destination',()=>{
  function markersAt(x,y){
    const {a,items,show,markers}=stage();
    Object.assign(a.visual.dataset,{x,y});
    a.token.setAttribute('data-prometheus-moving','1');
    Object.assign(items[0],{x:90,y:45,moving:true});
    const cam=show('map');
    const positions=[a.bar,a.badge].map(el=>point(el,0,0,cam,90-x,45-y));
    markers.clear();
    return positions;
  }
  const before=markersAt(0,0),after=markersAt(160,80);
  for(let i=0;i<2;i++){
    expect(after[i][0]).toBeCloseTo(before[i][0],5);
    expect(after[i][1]).toBeCloseTo(before[i][1],5);
  }
});
it('projects consecutive damage labels when the second replaces the first between frames',()=>{
  const {a,show,markers}=stage();
  const old=element(),next=element({transform:'translate(40 20)'});
  a.token.link('.combat-indicator-loss-anchor',old);
  show('fight');
  expect(old.getAttribute('transform')).toMatch(/^matrix/);
  old.remove();
  a.token.link('.combat-indicator-loss-anchor',next);
  show('fight');
  expect(next.getAttribute('transform')).toMatch(/^matrix/);
  show('portrait');
  expect(next.getAttribute('visibility')).toBe('hidden');
  markers.clear();
  expect(next.getAttribute('transform')).toBe('translate(40 20)');
  expect(next.getAttribute('visibility')).toBeNull();
});
it('centres the falling art over its final footprint without revealing the marker early',()=>{
  const {b,show,markers}=stage();
  const effect={disc:element(),shadow:element(),flying:{height:0,angle:0,scale:1,tilt:1,spread:.94}};
  b.visual.style.opacity='0';
  show('duel',{visual:b.visual,effect});
  expect(b.bar.getAttribute('visibility')).toBe('hidden');
  expect(b.visual.style.opacity).toBe('0');
  expect(effect.disc.getAttribute('transform')).toBe(b.visual.getAttribute('transform'));
  effect.flying=null;b.visual.style.opacity='1';
  show('duel',{visual:b.visual,effect});
  expect(b.bar.getAttribute('visibility')).toBeNull();
  markers.clear();
  expect(b.visual.style.opacity).toBe('1');
});
it('makes room for the fallen bar at the lower map edge and restores a late direct turn cue',()=>{
  const {a,b,map,show,markers}=stage();
  map.viewBox.baseVal.y=-704;
  show('map');
  const foot=point(b.visual,100,2)[1],top=point(b.bar,0,0)[1];
  expect(foot).toBeLessThan(top);
  expect(point(b.bar,0,5)[1]).toBeLessThan(-48);
  const direct=element({transform:'translate(40 70)'});
  a.token.link('[data-direct-turn],:scope > .combat-active-turn-badge',direct);
  a.token.childElementCount++;
  map.viewBox.baseVal.y=-328;show('fight');
  expect(direct.getAttribute('transform')).toMatch(/^matrix/);
  markers.clear();expect(direct.getAttribute('transform')).toBe('translate(40 70)');
});
