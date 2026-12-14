import {doorStyle,doorPanels,doubleDoor,concealedTemplate} from './door-geometry.js';
// The academy, the adventure map and ÖPPNA use the same local coordinates.
// The map's SVG owns the transform, z order and fog. Only the leaf moves.
const ns='http://www.w3.org/2000/svg';
function item(parent,type,attrs){
  const node=document.createElementNS(ns,type);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  parent.append(node);return node;
}
function plate(parent,x,y,w,h,fill,stroke,sw=1){
  return item(parent,'rect',{x,y,width:w,height:h,fill,stroke,'stroke-width':sw,rx:1.5});
}
function stud(parent,x,y,r){
  item(parent,'circle',{cx:x,cy:y,r,fill:'#513424',stroke:'#e1b06a','stroke-width':1.5});
  item(parent,'circle',{cx:x-.7,cy:y-.9,r:r*.45,fill:'#ffdf9a'});
}
// Only cache the procedural materials, never any campaign images.
const surfaces=new Map();
function material(kind){
  if(surfaces.has(kind))return surfaces.get(kind);
  const el=document.createElement('canvas');el.width=960;el.height=192;
  const c=el.getContext('2d');c.scale(3,3);
  const noise=i=>Math.abs(Math.sin(i*12.98)*43758.54)%1;
  if(kind==='wicket'||kind==='hatch')concealed(c,kind,noise);
  else if(kind==='stone'||kind==='iron')carved(c,kind==='iron',noise);
  else oak(c,kind==='reinforced',noise);
  const url=el.toDataURL();surfaces.set(kind,url);return url;
}
function oak(c,reinforced,noise){
  for(let j=0;j<4;j++){
    const y=j*16,g=c.createLinearGradient(0,y,0,y+16);
    for(const [offset,color] of [[0,'#e1a568'],[.11,'#8e4d27'],[.76,'#53250f'],[1,'#29140a']])g.addColorStop(offset,color);
    c.fillStyle=g;c.fillRect(0,y,320,16);
  }
  for(let i=0;i<330;i++){
    const x=noise(i)*320,y=noise(i+60)*64;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+31,y-3,x+noise(i+500)*105,y+.6);
    c.strokeStyle=i%3?'#1e060770':'#ffb56a60';c.lineWidth=.68;c.stroke();
  }
  const metal=c.createLinearGradient(0,0,0,64);
  for(const [offset,color] of [[0,'#ebd1a2'],[.06,'#79787c'],[.42,'#312c29'],[.8,'#565557'],[1,'#15141c']])metal.addColorStop(offset,color);
  for(const x of reinforced?[0,34,142,232,298]:[0,298]){
    c.fillStyle='#160f08';c.fillRect(x-2,0,26,64);
    c.fillStyle=metal;c.fillRect(x,0,22,64);
    for(const dx of [2,19]){c.fillStyle='#c09966';c.fillRect(x+dx,1,1,62)}
    for(const y of [10,54]){
      c.fillStyle='#16151a';c.beginPath();c.arc(x+11,y,5,0,Math.PI*2);c.fill();
      c.fillStyle='#f6d198';c.beginPath();c.arc(x+10.5,y-1,3.3,0,Math.PI*2);c.fill();
    }
  }
  if(reinforced)for(const x of [98,196]){
    c.beginPath();c.moveTo(x-25,32);c.lineTo(x,18);c.lineTo(x+25,32);c.lineTo(x,46);c.closePath();
    c.fillStyle='#2e1811';c.fill();c.strokeStyle='#dca660';c.lineWidth=2;c.stroke();
  }
}
// Chiselled stone and cold forged iron share the light direction of the oak leaf.
function carved(c,iron,noise){
  const light=iron?'#c3d6e0':'#f9e2b8',shade=iron?'#10131c':'#443529';
  const face=c.createLinearGradient(0,0,9,64);
  const colors=iron?['#ecf6fb','#526675','#232d38','#425667','#131925']:
    ['#f4dfb6','#b6a37f','#827059','#a5957a','#594834'];
  colors.forEach((v,i)=>face.addColorStop([0,.12,.48,.88,1][i],v));
  const rect=(x,y,w,h,t)=>{c.fillStyle=t;c.fillRect(x,y,w,h);};
  function path(points,color,width,fill=false){
    c.beginPath();for(const p of points)c.lineTo(...p);
    if(fill){c.fillStyle=color;c.fill();}
    else{c.strokeStyle=color;c.lineWidth=width;c.stroke();}
  }
  function inset(x,y,w,h,r){
    rect(x,y,w,h,shade);
    path([[x,y+h],[x,y],[x+w,y],[x+w-r,y+r],[x+r,y+r],[x+r,y+h-r]],light,0,true);
    rect(x+r,y+r,w-2*r,h-2*r,face);
  }
  inset(0,0,320,64,4);
  if(iron){
    for(const x of [6,103,200])inset(x,7,93,50,2);
    for(const x of [0,87,189,292]){
      rect(x,0,28,64,'#090d17');inset(x+2,0,24,64,3);
      for(const y of [11,32,53]){
        c.fillStyle='#10131b';c.beginPath();c.arc(x+14,y,6,0,Math.PI*2);c.fill();
        c.fillStyle='#9caebd';c.beginPath();c.arc(x+14,y-1,4,0,Math.PI*2);c.fill();
        rect(x+12,y-4,4,2,'#faf8df');
      }
    }
    for(const y of [15,49])rect(29,y,264,1,'#b3cde674');
    for(const x of [55,151,248]){
      path([[x-27,32],[x,14],[x+27,32],[x,50],[x-27,32]],'#111923',5);
      path([[x-26,32],[x,15],[x+26,32],[x,49],[x-26,32]],'#91a8ba',1.8);
    }
  }else{
    inset(8,7,304,50,3);
    for(const x of [18,217])for(const y of [16,43]){
      path([[x,y],[x+82,y]],shade,3);path([[x,y+2],[x+82,y+2]],light,1.3);
    }
    for(const x of [36,72,131,160,189,244,280]){
      const r=x===160?21:10;
      const shape=[[x-r,32],[x,32-r],[x+r,32],[x,32+r],[x-r,32]];
      path(shape.map(([a,b])=>[a,b+2]),light,3);path(shape,shade,3);
      path([[x-r+3,32],[x,32-r+3],[x,32+r-3]],'#ebcc965f',0,true);
    }
    for(const x of [21,91,207,301]){
      const pts=[[x,1],[x+8,11],[x+5,16],[x+17,28],[x+14,32]];
      path(pts.map(([a,b])=>[a+1,b]),'#f2dab482',1.5);path(pts,shade,1.3);
    }
  }
  for(let i=0;i<(iron?1000:3300);i++){
    const x=noise(i)*320,y=noise(i+4050)*64;
    rect(x,y,noise(i+9)*(iron?9:3)+.2,iron ? .55:noise(i+89)*2+.4,
      i%3?(iron?'#00071344':'#2018073a'):'#ffefd847');
  }
}

// A flush masonry panel or a braced oak shutter, without projecting posts.
function concealed(c,kind,noise){
  if(kind==='wicket'){
    c.fillStyle='#241b17';c.fillRect(0,0,320,64);
    for(const [x,w] of [[0,68],[68,101],[169,89],[258,62]]){
      const g=c.createLinearGradient(x,0,x+6,64);
      for(const [t,col] of [[0,'#ecd4a7'],[.11,'#aa906c'],[.77,'#746047'],[1,'#36291f']])g.addColorStop(t,col);
      c.fillStyle=g;c.beginPath();c.roundRect(x+2,1,w-4,61,6);c.fill();
      c.strokeStyle='#e7c894';c.lineWidth=2;c.beginPath();c.moveTo(x+4,49);c.lineTo(x+5,6);c.lineTo(x+w-9,5);c.stroke();
      c.strokeStyle='#39291fcc';c.beginPath();c.moveTo(x+w*.6,62);c.lineTo(x+w*.5,49);c.lineTo(x+w*.56,42);c.stroke();
    }
    for(let i=0;i<1900;i++){
      c.fillStyle=i%3?'#1d110e3d':'#fff1c754';
      c.fillRect(noise(i)*320,noise(2200+i)*64,1+noise(i+9)*4,2);
    }
  }else{
    oak(c,false,noise);
    for(const dir of [1,-1]){
      c.beginPath();c.moveTo(24,32+dir*27);c.lineTo(296,32-dir*27);
      for(const [color,w] of [['#24150f',15],['#bd8b5a',9],['#774420',6]]){
        c.strokeStyle=color;c.lineWidth=w;c.stroke();
      }
    }
  }
  for(const [r,color,w] of [[21,'#2a1c16',10],[17,'#c7ab7c',6],[14,'#5b402b',3]]){
    c.beginPath();c.arc(211,32,r,0,2*Math.PI);c.strokeStyle=color;c.lineWidth=w;c.stroke();
  }
}

// Shaded paving replaces the baked-in wall inside the opening. Feather both
// ends into the original floor. This texture is generated once per page.
function thresholdTexture(){
  if(surfaces.has('threshold'))return surfaces.get('threshold');
  const el=document.createElement('canvas');el.width=el.height=320;
  const c=el.getContext('2d'),image=c.createImageData(320,320);
  const noise=i=>Math.abs(Math.sin(i*12.98)*43758.54)%1;
  const mix=(a,b,t)=>a+(b-a)*t;
  function grain(x,y,pitch){
    const index=Math.floor(y/pitch)*331+Math.floor(x/pitch);
    return mix(mix(noise(index),noise(index+1),x/pitch%1),
      mix(noise(index+331),noise(index+332),x/pitch%1),y/pitch%1)-.5;
  }
  for(let y=0;y<320;y++)for(let x=0;x<320;x++){
    const i=y*320+x;
    const grit=grain(x,y,3)*.42+grain(x,y,9)*.58;
    const v=y+grit*6+80;
    const u=x+grain(y,x,6)*6+110+(Math.floor(v/80)%2)*49;
    const dx=u%102,dy=v%80,gap=Math.min(dx,102-dx,dy,80-dy);
    const bevel=gap<1.6?-42:gap<5?(dx<5||dy<5?35:-24):0;
    const grainy=grit*62+grain(x,y,33)*47+noise(i)*38;
    const stone=109+noise(17*Math.floor(u/102)+Math.floor(v/80))*28+grainy+bevel;
    const shadow=.19+.81*Math.sin(Math.PI*x/320)**.56;
    const value=stone*shadow;
    image.data.set([value*1.12,value*.86,value*.62,255*Math.min(1,y/43,(319-y)/43)],4*i);
  }
  c.putImageData(image,0,0);
  const url=el.toDataURL();surfaces.set('threshold',url);return url;
}

export function mountDoor(node,d,width,depth,custom,passageDepth){
  const kind=(doorStyle(d)||'wood').split('-')[0];
  const w=Number(width),double=doubleDoor(d);
  const panels=doorPanels(w,double),h=Math.max(Number(depth),panels[0].width*.19);
  const flush=concealedTemplate(d);
  const floor=passageDepth>0?item(node,'image',{'data-passage-floor':'',href:thresholdTexture(),
    x:-160,y:-160,width:320,height:320,preserveAspectRatio:'none','pointer-events':'none'}):null;
  const frame=item(node,'g',{'data-door-frame':'',transform:'scale('+w/320+')'});
  if(!flush){
    const factor=double ? .64:1;
    plate(frame,-160,-25*factor,320,50*factor,'#26191291','#c6a57999',2);
    for(let x=-110;x<=110;x+=55)stud(frame,x,0,4*factor);
    for(const sign of [-1,1]){
      const post=item(frame,'g',{transform:'translate('+(sign*160)+' 0) scale('+factor+')'});
      const x=sign*18;
      plate(post,x-19,-48,38,96,'#352922','#19120c',4);
      plate(post,x-15,-43,30,80,kind==='iron'?'#41515c':'#69533f','#dcb979',3);
      plate(post,x-11,-38,22,70,'#453a30','#271b13',2);
      for(const y of [-27,22])stud(post,x,y,4.7);
    }
  }
  const pivots=panels.map(({center,width,sign,hinge})=>{
    const pivot=item(node,'g',{'data-door-leaf':''});
    if(custom&&!double)pivot.append(custom);
    else{
      const panel=item(pivot,'g',{transform:'translate('+center+' 0) scale('+(sign*width/320)+' '+h/64+')'});
      plate(panel,-159,-25,318,68,'#170e0ce6','#120907',5);
      plate(panel,-159,-35,318,69,'#573620',kind==='iron'?'#8a9fad':'#d29957',2);
      item(panel,'image',{href:material(kind),x:-160,y:-32,width:320,height:64,preserveAspectRatio:'none'});
      if(!flush){
        item(panel,'circle',{cx:114,cy:0,r:16,fill:'#281810',stroke:'#daaa63','stroke-width':3});
        stud(panel,114,0,9);
      }
    }
    item(node,'circle',{cx:hinge,cy:0,r:width*(flush ? .032:.057),stroke:'#1c1007','stroke-width':width*.013,fill:'#d5a666'});
    item(node,'circle',{cx:hinge,cy:0,r:width*(flush ? .021:.034),fill:'#342216'});
    return {pivot,hinge,sign};
  });
  return angle=>{
    if(floor)floor.setAttribute('transform','scale('+(w/320)+' '+(passageDepth/320*Math.min(1,Math.abs(angle)/45))+')');
    for(const {pivot,hinge,sign} of pivots)
      pivot.setAttribute('transform','rotate('+(sign*angle)+' '+hinge+' 0)');
  };
}

export function doorThumbnail(d){
  const icon=document.createElementNS(ns,'svg');
  icon.setAttribute('viewBox','-205 -60 410 120');
  icon.setAttribute('aria-hidden','true');
  mountDoor(icon,d,320,d.width_m>0&&d.depth_m>0?320*d.depth_m/d.width_m:0)(0);
  return icon;
}

export function swingDoor(node,place,from,to){
  if(from==null||from===to||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches){
    place(to);return;
  }
  const start=performance.now(),duration=190+Math.abs(to-from)*4;
  function step(now){
    if(!node.isConnected)return;
    const t=Math.min(1,Math.max(0,(now-start)/duration));
    place(from+(to-from)*t*t*(3-2*t));
    if(t<1)requestAnimationFrame(step);
  }
  place(from);requestAnimationFrame(step);
}
