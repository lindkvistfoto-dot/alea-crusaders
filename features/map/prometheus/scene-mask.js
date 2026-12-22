// Project the same authorised ground polygons as the map. A separate SVG
// clipPath lets overlapping explored rooms form a union, including on iOS.
const ns='http://www.w3.org/2000/svg';
let seq=0;
function polygon(el){
  if(el.localName==='rect'){
    const [x,y,w,h]=['x','y','width','height'].map(k=>Number(el.getAttribute(k)));
    if(!(w>0&&h>0))return [];
    return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  }
  return Array.from(el.points||[],({x,y})=>[x,y]);
}
// Clip before dividing by depth. A close-up can look below the horizon.
export function maskPolygon(points,cam){
  const {cw,ch,tx,tz,cx,cy,r,F,s,c,D,mid,k,ortho}=cam;
  const vertices=points.map(([x,y])=>{
    x=(x-cx)/r;y=(y-cy)/r;
    const v=x*tx+y*tz,depth=ortho?1:D+mid*s-v*c,unit=ortho?k:F;
    return [cw/2*depth+(x*tz-y*tx)*unit,ch/2*depth+(s*v+mid*c)*unit,depth];
  });
  const result=[];
  let a=vertices.at(-1);
  for(const b of vertices){
    if((a[2]>=.12)!==(b[2]>=.12)){
      const t=(.12-a[2])/(b[2]-a[2]);
      result.push([(a[0]+(b[0]-a[0])*t)/.12,(a[1]+(b[1]-a[1])*t)/.12]);
    }
    if(b[2]>=.12)result.push([b[0]/b[2],b[1]/b[2]]);
    a=b;
  }
  return result.length>=3&&result.flat().every(Number.isFinite)?result:[];
}
export function applyMask(holder,source,cam){
  let clip=holder.querySelector('clipPath');
  if(!source){
    holder.style.clipPath='';
    clip?.ownerSVGElement?.remove();
    return;
  }
  const svg=tag=>holder.ownerDocument.createElementNS(ns,tag);
  if(!clip){
    const defs=svg('svg');
    defs.setAttribute('width','0');defs.setAttribute('height','0');
    defs.style.position='absolute';
    clip=svg('clipPath');clip.id='prometheus-explored-'+(++seq);
    defs.append(clip);holder.append(defs);
  }
  const shapes=[];
  for(const shape of source.children){
    const pts=maskPolygon(polygon(shape),cam);
    if(!pts.length)continue;
    const area=svg('polygon');
    area.setAttribute('points',pts.join(' '));
    shapes.push(area);
  }
  clip.replaceChildren(...shapes);
  holder.style.clipPath=shapes.length?'url(#'+clip.id+')':'inset(100%)';
}
