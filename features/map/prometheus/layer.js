const svg=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
const clamp=x=>Math.max(0,Math.min(x,1));
const ease=x=>clamp(x)**2*(3-2*clamp(x));

export function tokens(root,a,b){
  const map=root?.querySelector('.combat-board .combat-map-svg');
  if(!map)return;
  const find=id=>map.querySelector('.combat-token-group[data-token-id="'+CSS.escape(String(id))+
    '"]:not(.movement-planning) [data-icarus="ground"][data-preparing="0"]');
  const from=find(a.id),to=find(b.id);
  if(!from||!to)return;
  const x=+from.dataset.x,y=+from.dataset.y,u=+to.dataset.x,v=+to.dataset.y,r=+to.dataset.size;
  if(!(r>0&&Math.abs(u-x-(b.q-a.q+(b.r-a.r)/2)*Math.sqrt(3)*r)<.01&&
       Math.abs(v-y-(b.r-a.r)*1.5*r)<.01))return;
  return {map,from,to,x,y,u,v,r};
}

function hex(x,y,r){
  let path='';
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    path+=(i?'L':'M')+(x+r*Math.sin(a))+' '+(y-r*Math.cos(a));
  }
  return path+'Z';
}

// Hide only the artwork. Both original hit areas, the camera, indicators and
// the active-turn halo remain owned by the map. Rebind after an SVG redraw.
export function layer({map,from,to,x,y,u,v,r},canvas,kind){
  const fo=svg('foreignObject'),ring=svg('path');
  const saved=[from.style.opacity,to.style.opacity,to.getAttribute('transform')];
  fo.dataset.prometheus=kind;
  fo.setAttribute('aria-hidden','true');
  fo.setAttribute('x',(x+u-5*r)/2);fo.setAttribute('y',(y+v-5*r)/2);
  fo.setAttribute('width',5*r);fo.setAttribute('height',5*r);
  fo.style.pointerEvents=ring.style.pointerEvents='none';
  canvas.style.cssText='width:100%;height:100%;display:block;pointer-events:none';
  fo.append(canvas);
  const cells=svg('g');
  cells.style.pointerEvents='none';
  cells.setAttribute('aria-hidden','true');
  for(const [a,b,color] of [[x,y,'#6ddea5'],[u,v,'#f26944']]){
    const cell=svg('path');
    cell.setAttribute('d',hex(a,b,r*.975));
    cell.setAttribute('fill',color);cell.setAttribute('fill-opacity','.08');
    cell.setAttribute('stroke',color);cell.setAttribute('stroke-opacity','.85');
    cell.setAttribute('stroke-width',r*.017);
    cells.append(cell);
  }
  map.append(cells);
  if(kind==='down'){
    ring.setAttribute('d',hex(u,v,r));ring.setAttribute('pathLength','6');
    ring.setAttribute('stroke','#ffdb95');ring.setAttribute('stroke-width',r*.032);
    ring.setAttribute('fill','none');ring.style.opacity='0';
    map.append(ring);
  }
  map.append(fo);
  const remove=()=>{
    fo.remove();ring.remove();cells.remove();
    from.style.opacity=saved[0];to.style.opacity=saved[1];
    if(saved[2]==null)to.removeAttribute('transform');
    else to.setAttribute('transform',saved[2]);
  };
  function position(t){
    const end=kind==='down'?3.82:3.14;
    const final=ease((t-end+.19)/.19);
    from.style.opacity=String(final);
    cells.style.opacity=fo.style.opacity=String(1-final);
    if(kind!=='down'||t<2.61){
      to.style.opacity=String(kind==='down'?0:final);
      return;
    }
    // Fall ends at 2.58. Drop the actual ALEA marker and trace the six edges
    // only from first contact. The final state is the unmodified board.
    const a=clamp((t-2.61)/.45),height=1-a*a,dt=t-3.06;
    const lift=height*.89+(dt>0?.089*Math.sin(clamp(dt/.18)*Math.PI):0);
    const scale=.54+.46*a;
    to.style.opacity=String(ease(a*5));
    to.setAttribute('transform','translate('+u+' '+(v-r*lift)+') rotate('+(-150*height)+') scale('+
      scale+' '+(scale*Math.cos(1.15*Math.sin(Math.PI*a)))+') translate('+(-u)+' '+(-v)+')');
    ring.style.opacity=String(dt<0?0:1-ease((dt-.25)/.45));
    const length=clamp(dt/.29);
    ring.setAttribute('stroke-dasharray',length+' '+(1-length));
    ring.setAttribute('stroke-dashoffset',-.5*clamp(1-dt/.29));
  }
  return {position,remove,map,from,to};
}
