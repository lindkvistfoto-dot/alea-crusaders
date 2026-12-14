import {MeshSimple,Container,WebGLRenderer,Texture} from 'pixi.js';
import {groups} from './stone-wall.js';

const W=1024,H=W;
const pi=Math.PI,tau=2*pi,{sin,cos,abs,min,max,round}=Math;
const sat=t=>max(0,min(t,1)),ease=t=>sat(t)**2*(3-2*sat(t)),smooth=(a,b,t)=>ease((t-a)/(b-a)),lerp=(a,b,t)=>a+(b-a)*t;
function rand(i){let q=sin(187.391*i+411)*73714.39;return q-Math.floor(q)}
function canvas(w=W,h=H){
 let c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function glow(c,x,y,rx,ry,col,k=1){
 if(k<=0||rx<=0||ry<=0)return;
 c.save();c.translate(x,y);c.scale(rx,ry);
 const g=c.createRadialGradient(0,0,0,0,0,1);
 g.addColorStop(0,col);g.addColorStop(.24,col+'9c');g.addColorStop(.62,col+'29');g.addColorStop(1,col+'00');
 c.globalAlpha*=sat(k);c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
function gradient(c,a,b,x,y,stops){
 const g=c.createLinearGradient(a,b,x,y);
 for(let [t,col] of stops)g.addColorStop(t,col);
 return g;
}
function path(c,p,ink,w=1,fill=false,loop=false){
 if(!p.length)return;
 c.beginPath();for(const [x,y] of p)c.lineTo(x,y);
 if(loop)c.closePath();if(fill){c.fillStyle=ink;c.fill()}else{c.strokeStyle=ink;c.lineWidth=w;c.stroke()}
}
function poly(c,p,col){path(c,p,col,0,true,true)}
function edge(c,x,y,x1,y1,col,w=1){path(c,[[x,y],[x1,y1]],col,w)}
function hex(x,y,r){return Array.from({length:6},(_,i)=>[x+sin(i*pi/3)*r,y-cos(i*pi/3)*r])}
function diamond(c,x,y,r,col,s=1){poly(c,[[x-r,y],[x,y-r*s],[x+r,y],[x,y+r*s]],col)}
function earth(c,x,y,r,ink,w=2){
 path(c,[[x-r,y-r*.67],[x+r,y-r*.67],[x,y+r*.97]],ink,w,false,true);
 edge(c,x-r*.91,y-.054*r,x+r*.91,y-.054*r,ink,w);
}
// Orthographic view at 80° above the map, with a lightly tapered crown.
// The base is exactly aligned with the hex grid for every wall orientation.
const elevation=80*pi/180,groundScale=sin(elevation),verticalScale=cos(elevation);
function world(s){
 const pitch=158,m=pitch/1.5,ang=s.dir*pi/3,U=[cos(ang),sin(ang)/groundScale],V=[-sin(ang),cos(ang)];
 const center=[0,0];
 const inset=min(.044,.17/s.L);
 const pt=(u,v,h=0)=>{
   const k=1-inset*h/s.H,along=m*(u-s.L*.5)*1.5*k,across=m*(v-s.T*.5)*k;
   return [center[0]+along*U[0]+across*V[0],
           center[1]+along*U[1]+across*V[1]-h*m*verticalScale/groundScale];
 };
 const frame=(h=0,pad=0,a=0,b=s.L)=>[pt(a-pad,-pad,h),pt(b+pad,-pad,h),pt(b+pad,s.T+pad,h),pt(a-pad,s.T+pad,h)];
 const zoom=W/((s.L+2)*pitch),tx=W/2,ty=H/2;
 return {pitch,m,ang,U,V,pt,center,frame,zoom,
   apply(c){c.setTransform(zoom,0,0,zoom*groundScale,tx,ty)},
   screen:p=>[p[0]*zoom+tx,p[1]*zoom*groundScale+ty]};
}
function cubes(s){
 let list=[];
 for(let x=0;x<s.L;x++)for(let z=s.H-1;z>=0;z--){
  const offset=x-s.eg,loss=s.damage[offset]||0;
  if((s.H-z)*15<=loss)continue;
  list.push({x,y:0,z,id:offset+127*z+42,offset});
 }
 return list;
}
// Planar, seeded relief plates for the visible faces of each 1.5 × 1 × 1 m block.
// Pale mineral veins, strata, struck corners and a worn, faceted bevel.
function faceTexture(id,side,crest=false){
 const n=176,canvasFace=canvas(n,n),c=canvasFace.getContext('2d',{willReadFrequently:true});
 const rng=i=>rand(273*id+side*7291+i),b=(side===0?77:side===1?51:127)+rng(1)*29;
 const color=(k,a=1)=>'rgba('+round(1.13*k+13)+','+round(.94*k+5)+','+round(.755*k+3)+','+a+')';
 const l=7+rng(2)*12,r=7+rng(3)*13,t=6+rng(4)*9,w=7+rng(5)*12;
 const shell=[[l,1],[n*.4,2],[n-r,1],[n-1,t],[n-2,n-w],[n-w,n-1],[n*.38,n-2],[l,n-1],[1,n-w],[1,t]];
 c.fillStyle='#221811';c.fillRect(0,0,n,n);poly(c,shell,color(b));
 const inner=shell.map(([x,y],i)=>[lerp(x,n/2,.055+rng(10+i)*.15),lerp(y,n/2,.071+rng(35+i)*.085)]);
 for(let i=0;i<shell.length;i++){
  const j=(i+1)%shell.length,level=([42,36,13,-24,-43,-36,-35,-6,9,47][i])+rng(100+i)*17;
  poly(c,[shell[i],shell[j],inner[j],inner[i]],color(b+level));
  poly(c,[shell[i],inner[i],inner[j]],color(b+level-14));
 }
 poly(c,inner,gradient(c,16,5,104,161,[[0,color(b+10)],[.51,color(b)],[1,color(b-16)]]));
 c.save();c.clip();
 for(let i=0;i<36;i++){
  const u=2000+i*5,x=rng(u)*n,y=rng(u+1)*n,sz=rng(u+2)*46+3;
  poly(c,[[x,y],[x+sz*.45,y-sz*.61],[x+sz,y-sz*.24],[x+sz,y+sz*.51],[x-sz*.21,y+sz*.31]],color(b+(rng(u+3)-.45)*95,.25));
 }
 for(let i=0;i<6;i++){
  const u=300+i*54;let x=-2,y=rng(u)*n,dy=(rng(u+39)-.55)*1.3,trace=[];
  for(let j=1;x<180&&j<36;j++){trace.push([x,y]);x+=6;y+=dy*6+12*rng(u+j)-6;}
  path(c,trace,color(b+61,.31),rng(u+40)*4);
 }
 c.restore();
 for(let j=0;j<3;j++){
  const u=400+j*90;let x=22+rng(u)*123,y=j%2?174:2,steps=[[x,y]];
  for(let i=0;i<3+rng(u+33)*7;i++){x+=24*rng(u+i+12)-12;y+=(j%2?-1:1)*(rng(u+i+54)*11+3);steps.push([x,y]);}
  path(c,steps.map(([x,y])=>[x+2,y]),color(b+74,.6),1.5);path(c,steps,'#26180ec0',1.8);
 }
 if(crest){
  c.save();c.translate(88,88);c.scale(1/1.5,1);c.translate(-88,-88);
  const center=88,ink='#2e1b10',gold='#ffda91';
  for(let [shift,col,p] of [[3,'#d7b076',8],[0,ink,11],[-.5,gold,4]]){
   const y=center+shift;
   path(c,[[88,y-68],[156,y],[88,y+68],[20,y]],col,p,false,true);
   earth(c,88,y,31,col,p);
   diamond(c,88,y-37,4,col,1.4);
  }
  c.restore();
 }
 // Fractal surface texture generated in face space, before projection.
 const image=c.getImageData(0,0,n,n),a=image.data;
 let seed=(id+146)*8176+side*8181;
 const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296-.5};
 const grid=Array.from({length:16384},noise);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  let h=noise()*25;
  for(let step of [2,6,16,43]){
   const u=x/step,v=y/step,i=(u|0)+(v|0)*128;
   h+=lerp(lerp(grid[i],grid[i+1],u%1),lerp(grid[i+128],grid[i+129],u%1),v%1)*(step===43?26:24);
  }
  const i=(y*n+x)*4;
  a[i]+=h;a[i+1]+=h*.9;a[i+2]+=h*.77;
 }
 c.putImageData(image,0,0);
 return canvasFace;
}
function wallPieces(g,s,t,mode){
 const pieces=[],fall=mode==='fall',rise=mode==='rise',damage=mode==='hit',q=cubes(s);
 for(let k=0;k<q.length;k++){
  const o=q[k],{x,y,z,id}=o;
  const start=.72+.28*abs(o.offset)+.09*y+.035*rand(id-z*127);
  const a=smooth(start,start+1.04,t),f=smooth(.03+.121*abs(o.offset),1.12+.121*abs(o.offset),t);
  const offset=rise?(a-1)*s.H+.095*sin(a*pi*2.7)*sin(pi*a):fall?-s.H*f:0;
  let top=z+1+offset,bottom=max(0,z+offset);
  if(top<=0)continue;
  const broken=damage&&o.offset===s.chosen&&z>=s.H-((s.damage[o.offset]||0)+(s.hit||15))/15;
  if(broken){top-=smooth(.04,.31,t);if(top<=bottom)continue;}
  const j=(z===s.H-1?rand(id+10)*.038:0);
  top+=j;const z1=top,z0=bottom;
  const crown=x===s.eg&&z===s.H-1;
  const alpha=broken?1-smooth(.06,.31,t):1;
  const faces=[],p=g.pt;
  function face(A,B,C,D,num,winding,crest=false){
   const area=(B[0]-A[0])*(D[1]-A[1])-(B[1]-A[1])*(D[0]-A[0]);
   if(area*winding>1e-4)faces.push({A,B,C,D,num,crest,id,alpha});
  }
  for(const sign of [-1,1]){
   const v=y+(sign+1)/2,u=x+(sign+1)/2;
   face(p(x,v,z1),p(x+1,v,z1),p(x+1,v,z0),p(x,v,z0),0,sign);
   face(p(u,y,z1),p(u,y+1,z1),p(u,y+1,z0),p(u,y,z0),1,-sign);
  }
  face(p(x,y,z1),p(x+1,y,z1),p(x+1,y+1,z1),p(x,y+1,z1),2,1,crown);
  const order=(x*1.5*g.U[1]+y*g.V[1])*verticalScale+z1*groundScale;
  pieces.push({order,faces,top,base:[x,y],z});
 }
 return pieces.sort((a,b)=>a.order-b.order);
}
function groundRunes(c,g,s,t,mode){
 const rise=mode==='rise',fall=mode==='fall';
 const heat=rise?smooth(.23,.68,t)*(1-smooth(1.64+.28*s.eg,2.74+.28*s.eg,t)):fall?.67*sin(sat(t/1.76)*pi):0;
 const [cx,cy]=g.center;
 const visibility=rise?smooth(.68,1.52,t):fall?1-smooth(.53,1.46,t):1;
 c.save();c.globalAlpha=sat(visibility)*.82;c.shadowColor='#080504';c.shadowBlur=26;
 for(let x=0;x<s.L;x++)if((s.damage[x-s.eg]||0)<45){
   const foot=g.frame(0,0,x,x+1);
   poly(c,foot.map(([x,y])=>[x,y+17]),'#0e0805be');poly(c,foot,'#150e0bf8');
 }
 c.restore();
 if(rise&&t<1.38){
  const k=smooth(.03,.24,t)*(1-smooth(.6,1.38,t));
  glow(c,cx,cy,188,234,'#ffb554',.7*k);
  c.save();c.globalAlpha=k;c.translate(cx,cy);c.rotate(-t);
  path(c,hex(0,0,110),'#fff3c9',3,false,true);path(c,hex(0,0,98),'#e9b46b',2,false,true);
  for(let j=0;j<6;j++){diamond(c,0,-109,6,'#fffada',1.8);c.rotate(pi/3)}
  c.restore();
 }
 if(heat>0){
  c.save();c.globalAlpha=sat(heat);
  for(let i=0;i<13;i++){
   const h=i/12,[x,y]=g.pt(s.L*h,.5*s.T);
   glow(c,x,y,145,143,'#ffb34e',.31);
  }
  c.save();c.translate(cx,cy);c.rotate(g.ang);
  const a=112+g.m*s.L*.38;
  c.scale(1,.87);
  c.rotate(t*.32);
  for(let j=0;j<3;j++){
    c.strokeStyle=['#ffd487','#e4a95c','#fff4d5'][j];c.lineWidth=j?1.7:3;
    c.beginPath();c.arc(0,0,a+j*10,0,tau);c.stroke();
  }
  for(let i=0;i<48;i++){
   if(i%8===0){diamond(c,0,a+10,9,'#ffdc90',1.9);earth(c,0,a-22,11,'#ffedbc',2.4)}
   else edge(c,0,a+2,0,a+8+(i%2)*8,'#fff4d1',2);
   c.rotate(tau/48)
  }
  c.restore();
  c.shadowColor='#ffb550';c.shadowBlur=14;
  for(let j=0;j<21;j++){
   const p=g.pt(rand(j+100)*s.L,rand(j+400)*s.T),an=rand(j+27)*tau;
   const pts=[p];let x=p[0],y=p[1];
   const progress=rise?sat((t-.36-rand(j+80)*.32)/.44):1;
   for(let i=0;i<progress*(5+rand(j+196)*7);i++){
    let dir=an+(rand(j*40+i)-.5)*1.58;
    x+=cos(dir)*16;y+=sin(dir)*16;pts.push([x,y]);
   }
   path(c,pts,'#4e2913',6);path(c,pts,'#fed287',2.2);
  }
  path(c,g.frame(0,.025),'#fff3c4',7,false,true);
  c.restore();
 }
}
function motes(c,g,s,t,mode){
 const fall=mode==='fall',rise=mode==='rise',hit=mode==='hit';
 if(!rise&&!fall&&!hit)return;
 const part=hit?cubes(s).find(o=>o.offset===s.chosen):null;
 const lift=i=>hit?0:fall?.121*abs(i-s.L/2):.71+abs(i-s.L/2)*.28;
 const count=hit?66:170;
 for(let i=0;i<count;i++){
  const u=rand(i+56)*s.L,v=i%2?s.T:0,dx=rand(i+101)*2-1;
  const age=t-lift(u)-rand(i+91)*(hit?.1:.77),life=.44+rand(i+925)*.95;
  if(age<0||age>life)continue;
  const p=age/life,base=part?g.pt(part.x+.5,part.y+.5,part.z+.8):g.pt(u,v);
  const vy=115+rand(i+7203)*331;
  let x=base[0]+age*dx*(113+rand(i+32)*151),y=base[1]+age*(rand(i+341)-.5)*102;
  c.save();
  if(i<Math.floor(count*.4)){
   const r=(.35+rand(i+605)*.92)*(26+73*p);
   y-=age*75;
   glow(c,x,y,r*1.52,r, i%3?'#d1a26f':'#e4caa7',.38*sin(pi*p)**.84);
  }else if(i%4){
   const dist=vy*age-442*age*age;
   y-=dist>0?dist:max(0,-dist*.14-702*max(0,age-vy/442)**2);
   c.translate(x,y);c.rotate(age*dx*11);c.globalAlpha=(1-smooth(.64,1,p))*smooth(0,.08,p);
   const r=2+rand(i+224)**2*10;
   poly(c,[[-r,0],[-.45*r,-.75*r],[.37*r,-r],[r,.17*r],[.3*r,.86*r],[-.72*r,.42*r]],i%2?'#8f6340':'#66432e');
   poly(c,[[-r,0],[-.45*r,-.75*r],[.37*r,-r],[r,.17*r],[0,0]],'#e3c098');
   poly(c,[[r,.17*r],[.3*r,.86*r],[-.72*r,.42*r],[0,0]],'#482e1e');
  }else{
   y-=vy*age*.92;x+=sin(t*3+i)*8;
   c.globalAlpha=sin(pi*p);glow(c,x,y,11,15,'#ffc777',.75);diamond(c,x,y,2+rand(i)*2,'#fff4d3',1.5);
  }
  c.restore();
 }
}

function foreground(c,g,s,mode,t,parts){
 const f=mode==='rise'?smooth(.76,1.24,t)*(1-smooth(1.66+.28*s.eg,2.69+.28*s.eg,t)):mode==='fall'?smooth(.04,.44,t)*(1-smooth(.8,1.54,t)):0;
 if(f>0){
  c.save();c.globalCompositeOperation='lighter';c.globalAlpha=.73*f;
  c.shadowColor='#ffa740';c.shadowBlur=12;
  for(const part of parts){
   for(const face of part.faces.filter(f=>f.num<2)){
     path(c,[face.D,face.A,face.B],'#ffb353',2);
   }
  }
  c.restore();
  for(let j=0;j<10;j++)for(const v of [0,s.T]){
   let [x,y]=g.pt(s.L*j/9,v);glow(c,x,y,72,48,'#ffc166',.19*f);
  }
 }
 motes(c,g,s,t,mode);
}
// Share one Pixi surface across walls. A static section never needs a ticker.
async function surface(){
 let gpu,mason,stage,sw;
 try{
  gpu=new WebGLRenderer();
  await gpu.init({width:W,height:H,backgroundAlpha:0,antialias:true});
  stage=new Container();mason=stage.addChild(new Container());
 }catch{gpu=null}
 const faces=new Map(),pool=[];
 function project(parts,g){
  let index=0;
  if(gpu)mason.visible=!!parts.length;
  for(const piece of parts)for(const {A,B,C,D,num,crest,id,alpha} of piece.faces){
   const key=[num,(id%29+29)%29,crest].join('-');
   if(!faces.has(key)){
    const c=faceTexture((id%29+29)%29,num,crest);
    faces.set(key,gpu?Texture.from(c):c);
   }
   const tex=faces.get(key);
   const a=g.screen(A),b=g.screen(B),c=g.screen(C),d=g.screen(D);
   if(gpu){
     const slab=pool[index]??(pool[index]=mason.addChild(new MeshSimple({
       texture:tex,vertices:new Float32Array(8),uvs:new Float32Array([0,0,1,0,1,1,0,1]),
       indices:new Uint32Array([0,1,2,0,2,3]),topology:'triangle-list'
     })));
     slab.texture=tex;slab.visible=true;slab.alpha=alpha;
     slab.vertices.set([...a,...b,...c,...d]);
   }else{
    // Draw the same pair of triangles in the software renderer.
    function triangle(P,Q,R,flip){
      sw.save();sw.globalAlpha=alpha;sw.beginPath();sw.moveTo(...P);sw.lineTo(...Q);sw.lineTo(...R);sw.closePath();sw.clip();
      const K=flip?-176:176;
      sw.setTransform((Q[0]-P[0])/K,(Q[1]-P[1])/K,(R[0]-P[0])/K,(R[1]-P[1])/K,P[0],P[1]);
      sw.drawImage(tex,flip?-176:0,flip?-176:0);sw.restore();
    }
    triangle(a,b,d,false);triangle(c,d,b,true);
   }
   index++;
  }
  for(let i=index;i<pool.length;i++)pool[i].visible=false;
 }

 return {
  paint(layer,s,t,mode){
   const ctx=layer.getContext('2d'),g=world(s),parts=wallPieces(g,s,t,mode);
   ctx.resetTransform();ctx.clearRect(0,0,W,H);g.apply(ctx);
   groundRunes(ctx,g,s,t,mode);
   ctx.resetTransform();sw=ctx;
   project(parts,g);
   if(gpu){gpu.render(stage);ctx.drawImage(gpu.canvas,0,0)}
   g.apply(ctx);foreground(ctx,g,s,mode,t,parts);
  },
  destroy(){
   stage?.destroy({children:true});
   if(gpu)for(const texture of faces.values())texture.destroy(true);
   gpu?.destroy();
  }
 };
}
const mounted=new Map();
let scene,starting,current,release;
function drop(track){
 cancelAnimationFrame(track.raf);track.host.remove();
 mounted.delete(track.id);
 if(!mounted.size){
  clearTimeout(release);
  release=setTimeout(()=>{if(!mounted.size){scene?.destroy();scene=null}},20000);
 }
}
function play(track,mode,old){
 cancelAnimationFrame(track.raf);
 const {state,layer}=track;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches||window.aleaAdventureTacticalReadability?.still;
 const duration=reduced?0:mode==='rise'?2.95+.28*state.eg:mode==='fall'?1.8+.12*state.eg:mode==='hit'?0.85:0;
 const start=performance.now();
 function frame(now){
  if(!track.host.isConnected||track!==mounted.get(track.id)){track.raf=0;return}
  const t=(now-start)/1000;
  if(t>=duration||document.hidden){
   if(mode==='fall')return drop(track);
   track.raf=null;scene.paint(layer,state,0,'idle');return;
  }
  scene.paint(layer,old||state,t,mode);
  track.raf=requestAnimationFrame(frame);
 }
 frame(start);
}
function display({root,geometry,encounter,live},animate){
 if(!root?.isConnected||!geometry||current!==encounter)return;
 const onBoard=groups(live);
 for(const track of mounted.values()){
  if(onBoard.has(track.id))continue;
  root.append(track.host);
  if(!track.fading||track.raf===0){track.fading=true;play(track,'fall')}
 }
 for(const [id,rows] of onBoard){
  const {origin,axis,eg}=rows[0].parameters;
  if(!origin||!Number.isInteger(eg)||eg<1||eg>99||![0,1,2].includes(axis))continue;
  const state={eg,dir:axis,L:2*eg+1,H:3,T:1,damage:{}};
  for(let i=-eg;i<=eg;i++)state.damage[i]=45;
  for(const {parameters:p} of rows)state.damage[p.offset]=45-p.hp;
  let track=mounted.get(id);
  const old=track?.state;
  if(!track){
   const host=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
   const layer=canvas();host.append(layer);host.setAttribute('pointer-events','none');
   host.setAttribute('aria-hidden','true');layer.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
   track={id,host,layer};mounted.set(id,track);
  }
  const {xPitch,rowPitch,offsetX,offsetY}=geometry;
  const size=(state.L+2)*xPitch;
  const x=offsetX+xPitch*(origin.q+origin.r/2),y=offsetY+rowPitch*origin.r;
  const attrs={x:x-size/2,y:y-size/2,width:size,height:size};
  for(const [k,v] of Object.entries(attrs))track.host.setAttribute(k,v);
  root.append(track.host);
  const changed=old&&Object.keys(state.damage).find(k=>old.damage[k]!==state.damage[k]);
  track.state=state;
  if(!old)play(track,animate?'rise':'idle');
  else if(track.fading||changed!==undefined){
   const hit=changed!==undefined&&state.damage[changed]-old.damage[changed];
   if(hit>0)play(track,'hit',{...old,chosen:+changed,hit});
   else play(track,'idle');
  }else if(track.raf===0)play(track,'idle');
  track.fading=false;
 }
}
let last;
export function sync(view){
 if(current!==view.encounter){
  for(const track of mounted.values())drop(track);
  current=view.encounter;
 }
 last=view;
 if(!view.live.length&&!mounted.size)return;
 if(scene)return display(view,view.animate);
 if(!starting)starting=surface().then(s=>{
  starting=null;scene=s;display(last,last.animate);
 });
}
