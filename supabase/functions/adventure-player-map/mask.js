// Pixel-center scan conversion. Concealed regions take precedence in overlaps.
function vertices(area) {
  const d=area.shape_data;
  return area.shape_type==='rect'
    ? [[d.x,d.y],[d.x+d.width,d.y],[d.x+d.width,d.y+d.height],[d.x,d.y+d.height]]
    : d.points;
}
const UNKNOWN=0,EXPLORED=1,UNEXPLORED=2;
function discoveryLevel(area) {
  if(area.status==='explored')return EXPLORED;
  if(area.status==='unexplored')return UNEXPLORED;
  return area.status===undefined && area.explored===true ? EXPLORED : UNKNOWN;
}
export function hasMapArt(areas) {
  return areas.some(area=>discoveryLevel(area)!==UNKNOWN);
}

export function discoveryMask(width,height,areas,scale=1,top=0) {
  const mask=new Uint8Array(width*height);
  for(const level of [EXPLORED,UNEXPLORED,UNKNOWN]){
    for(const area of areas){
      if(discoveryLevel(area)!==level)continue;
      const verticesInMap=vertices(area);
      if(!Array.isArray(verticesInMap)||verticesInMap.length<3||verticesInMap.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error('Invalid area');
      const points=verticesInMap.map(([x,y])=>[x*scale,y*scale-top]);
      const ys=points.map(p=>p[1]);
      const start=Math.max(0,Math.ceil(Math.min(...ys)-.5));
      const end=Math.min(height,Math.ceil(Math.max(...ys)-.5));
      for(let y=start;y<end;y++){
        const crossings=[],line=y+.5;
        for(let i=0,j=points.length-1;i<points.length;j=i++){
          const [x1,y1]=points[i],[x2,y2]=points[j];
          if((y1>line)!==(y2>line))crossings.push(x1+(line-y1)*(x2-x1)/(y2-y1));
        }
        crossings.sort((a,b)=>a-b);
        for(let i=0;i+1<crossings.length;i+=2){
          const left=Math.max(0,Math.ceil(crossings[i]-.5)),right=Math.min(width,Math.ceil(crossings[i+1]-.5));
          if(right>left)mask.fill(level,y*width+left,y*width+right);
        }
      }
    }
  }
  return mask;
}
function pointInPolygon(x,y,points) {
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [a,b]=points[i],[c,d]=points[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}
// Return only anonymous points already inside rendered sepia pixels. Never
// send zone ids, names or shapes to the browser. The client can suppress
// overcrowded badges at the current zoom without revealing more metadata.
export function knownMarkers(areas,width,height) {
  const scale=Math.min(1,256/Math.max(width,height));
  const w=Math.ceil(width*scale),h=Math.ceil(height*scale);
  if(!w||!h||!areas.some(a=>discoveryLevel(a)===UNEXPLORED))return [];
  const mask=discoveryMask(w,h,areas,scale);
  const candidates=[];
  for(const a of areas){
    if(discoveryLevel(a)!==UNEXPLORED)continue;
    const points=vertices(a).map(([x,y])=>[x*scale,y*scale]);
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const x0=Math.max(0,Math.floor(Math.min(...xs))),y0=Math.max(0,Math.floor(Math.min(...ys)));
    const x1=Math.min(w,Math.ceil(Math.max(...xs))),y1=Math.min(h,Math.ceil(Math.max(...ys)));
    const centerX=(x0+x1)/2,centerY=(y0+y1)/2;
    let best=null,score=Infinity,area=0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      if(mask[y*w+x]!==UNEXPLORED||!pointInPolygon(x+.5,y+.5,points))continue;
      area++;
      if(x<1||x>=w-1||y<1||y>=h-1||
         mask[y*w+x-1]!==UNEXPLORED||mask[y*w+x+1]!==UNEXPLORED||
         mask[(y-1)*w+x]!==UNEXPLORED||mask[(y+1)*w+x]!==UNEXPLORED)continue;
      const distance=(x+.5-centerX)**2+(y+.5-centerY)**2;
      if(distance<score){score=distance;best=[(x+.5)/scale,(y+.5)/scale];}
    }
    if(best)candidates.push({best,area});
  }
  return candidates.sort((a,b)=>b.area-a.area).slice(0,64)
    .map(({best})=>best.map(v=>Math.round(v*10)/10));
}

// Downsample only known-but-unexplored pixels. Do not mix in colors from
// undisclosed areas (even across boundaries), or retain fine detail in known
// areas. Interpolate the coarse cells so the map reads as a distant view.
function knownColors(data,mask,width,height,block) {
  const columns=Math.ceil(width/block),rows=Math.ceil(height/block);
  const samples=new Float32Array(columns*rows*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x;
    if(mask[i]!==UNEXPLORED)continue;
    const c=(Math.floor(y/block)*columns+Math.floor(x/block))*4;
    const o=i*4,alpha=data[o+3]/255;
    for(let k=0;k<3;k++)samples[c+k]+=data[o+k]*alpha;
    samples[c+3]+=1;
  }
  return (x,y,o)=>{
    const u=Math.max(0,Math.min(columns-1,(x+.5)/block-.5));
    const v=Math.max(0,Math.min(rows-1,(y+.5)/block-.5));
    const left=Math.floor(u),right=Math.min(columns-1,left+1),top=Math.floor(v),bottom=Math.min(rows-1,top+1);
    const fx=u-left,fy=v-top;
    let weight=0,r=0,g=0,b=0;
    for(let cy=0;cy<2;cy++)for(let cx=0;cx<2;cx++){
      const offset=((cy?bottom:top)*columns+(cx?right:left))*4;
      const w=(cy?fy:1-fy)*(cx?fx:1-fx),count=samples[offset+3];
      if(!w||!count)continue;
      weight+=w;r+=w*samples[offset]/count;g+=w*samples[offset+1]/count;b+=w*samples[offset+2]/count;
    }
    const local=(Math.floor(y/block)*columns+Math.floor(x/block))*4;
    if(!weight&&samples[local+3]){
      weight=1;r=samples[local]/samples[local+3];g=samples[local+1]/samples[local+3];b=samples[local+2]/samples[local+3];
    }
    const luminance=weight?(r*.2126+g*.7152+b*.0722)/weight:0;
    // Strong warm sepia, with the original light-dark structure intact.
    data[o]=Math.min(255,Math.round(luminance*1.08));
    data[o+1]=Math.min(255,Math.round(luminance*.91));
    data[o+2]=Math.min(255,Math.round(luminance*.63));
    data[o+3]=255;
  };
}
export function applyDiscoveryMask(data,mask,width=0) {
  // Power-of-two tiles line up with the 128-row high-resolution source bands.
  const block=Math.max(8,Math.min(32,2**Math.round(Math.log2(width/145||8))));
  const soften=width>0&&mask.length%width===0&&mask.includes(UNEXPLORED)
    ? knownColors(data,mask,width,mask.length/width,block):null;
  for(let i=0;i<mask.length;i++){
    if(mask[i]===EXPLORED)continue;
    const offset=i*4;
    if(mask[i]===UNEXPLORED&&soften){soften(i%width,Math.floor(i/width),offset);continue;}
    data[offset]=data[offset+1]=data[offset+2]=0;data[offset+3]=255;
  }
}
export function redactRaster(image,areas) {
  applyDiscoveryMask(image.data,discoveryMask(image.width,image.height,areas),image.width);
  return image;
}
