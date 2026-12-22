// Intersect the actual map with the four sides of the projected screen in
// homogeneous coordinates. Even a low portrait with a visible horizon has
// finite bounds. Keep a little filter support beyond the edge of the frame.
export function groundWindow(m,viewport,map){
  const {x,y,width,height,scale}=viewport;
  const normal={left:0,top:0,width,height};
  if(!m)return normal;
  const right=x+map.width*scale,bottom=y+map.height*scale;
  let points=[[x,y],[right,y],[right,bottom],[x,bottom]];
  const depth=([u,v])=>m[3]*u+m[7]*v+m[15];
  const sx=([u,v])=>m[0]*u+m[4]*v+m[12],sy=([u,v])=>m[1]*u+m[5]*v+m[13];
  for(const distance of [depth,sx,sy,p=>width*depth(p)-sx(p),p=>height*depth(p)-sy(p)]){
    const clipped=[];
    let a=points.at(-1),d=distance(a);
    for(const b of points){
      const e=distance(b);
      if((d>=0)!==(e>=0)){
        const t=d/(d-e);
        clipped.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
      }
      if(e>=0)clipped.push(b);
      a=b;d=e;
    }
    if(!clipped.length)return normal;
    points=clipped;
  }
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.floor(Math.min(...xs))-2,top=Math.floor(Math.min(...ys))-2;
  const w=Math.ceil(Math.max(...xs))-left+2,h=Math.ceil(Math.max(...ys))-top+2;
  return Number.isFinite(w+h)&&w>0&&h>0?{left,top,width:w,height:h}:normal;
}
