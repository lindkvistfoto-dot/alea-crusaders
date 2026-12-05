import {Application, Graphics} from 'pixi.js';

// Draw only above the grid and behind the tokens; no gameplay hit tests here.
const TAU=Math.PI*2;
const palette={gold:0xffc97d,move:0x9fe0c0,aim:0xffac78};
const cssColor=n=>'#'+n.toString(16).padStart(6,'0');
function hex(x,y,w,h,expansion){
 return [x,y-h*.5*expansion,x+w*.5*expansion,y-h*.25*expansion,x+w*.5*expansion,y+h*.25*expansion,
  x,y+h*.5*expansion,x-w*.5*expansion,y+h*.25*expansion,x-w*.5*expansion,y-h*.25*expansion];
}
function scene(out,W,H,active,bursts,t){
 const hw=W*13.1/104,hh=H*19.35/106;
 out.clear();
 if(active){
  const x=active.x*W,y=active.y*H,glow=.5+.5*Math.sin(t*2.15);
  for(let j=0;j<3;j++)out.stroke(hex(x,y,hw,hh,1+j*.035),palette.gold,1.6+j,(.19+glow*.11)/(j+1));
  for(let i=0;i<6;i++){
   const angle=t*.6+i*TAU/6,r=1.02+.03*Math.sin(t*2+i);
   out.dot(x+Math.cos(angle)*hw*.52*r,y+Math.sin(angle)*hh*.48*r,i%2?1.15:1.75,palette.gold,.4+glow*.27);
  }
 }
 for(let i=bursts.length-1;i>=0;i--){
  const b=bursts[i],dt=t-b.t;
  if(dt>=.62){bursts.splice(i,1);continue;}
  const q=dt/.62,x=b.x*W,y=b.y*H,color=palette[b.kind];
  out.stroke(hex(x,y,hw,hh,.75+q*.46),color,2.6*(1-q)+.5,.76*(1-q));
  for(let j=0;j<6;j++){
   const a=TAU*j/6-.4,r=.31+q*.34;
   out.dot(x+Math.cos(a)*hw*r,y+Math.sin(a)*hh*r,1.2,color,.78*(1-q));
  }
 }
}
async function pixi(host,dpr){
 const app=new Application();
 try{
  await app.init({preference:'webgl',antialias:true,backgroundAlpha:0,autoStart:false,
   resolution:dpr,autoDensity:true,width:Math.max(host.clientWidth,1),height:Math.max(host.clientHeight,1)});
 }catch(error){try{app.destroy(true);}catch{}throw error;}
 app.canvas.setAttribute('aria-hidden','true');host.append(app.canvas);
 const g=new Graphics();
 app.stage.addChild(g);
 return {
  label:'PixiJS · levande ljus',
  // Render on the shared, visibility-gated clock below; no second ticker.
  resize:(W,H)=>app.renderer.resize(W,H),
  clear:()=>g.clear(),
  stroke:(points,color,width,alpha)=>g.poly(points,true).stroke({color,width,alpha}),
  dot:(x,y,r,color,alpha)=>g.circle(x,y,r).fill({color,alpha}),
  paint:()=>app.render(),
  destroy:()=>app.destroy(true,{children:true})
 };
}
function canvas2D(host,dpr){
 const el=document.createElement('canvas'),ctx=el.getContext('2d',{alpha:true});
 if(!ctx)throw Error('Canvas 2D saknas');
 el.setAttribute('aria-hidden','true');host.append(el);
 let W=1,H=1;
 return {
  label:'Canvas · levande ljus',
  resize(w,h){
   W=w;H=h;el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
  },
  clear:()=>ctx.clearRect(0,0,W,H),
  stroke(points,color,width,alpha){
   ctx.globalAlpha=alpha;ctx.strokeStyle=cssColor(color);ctx.lineWidth=width;ctx.lineJoin='round';
   ctx.beginPath();ctx.moveTo(points[0],points[1]);
   for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
   ctx.closePath();ctx.stroke();
  },
  dot(x,y,r,color,alpha){
   ctx.globalAlpha=alpha;ctx.fillStyle=cssColor(color);ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
  },
  paint:()=>{},
  destroy:()=>el.remove()
 };
}
export async function createEffects(host,getActive){
 const dpr=Math.min(devicePixelRatio||1,1.5);
 let out;
 try{out=await pixi(host,dpr);}catch{out=canvas2D(host,dpr);}
 let t=0,last=null,playing=false,disposed=false,id=0,W=1,H=1;
 const bursts=[];
 const draw=()=>{scene(out,W,H,getActive(),bursts,t);out.paint();};
 const resize=()=>{
  if(disposed||host.clientWidth<1||host.clientHeight<1)return;
  W=host.clientWidth;H=host.clientHeight;
  out.resize(W,H);if(playing)draw();
 };
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
 if(observer)observer.observe(host);else addEventListener('resize',resize);
 function frame(now){
  if(!playing)return;
  if(last===null||now-last>=33){
   if(last!==null)t+=Math.min(.06,(now-last)/1000);
   last=now;draw();
  }
  id=requestAnimationFrame(frame);
 }
 function pause(){
  if(disposed||!playing)return;
  playing=false;last=null;cancelAnimationFrame(id);
  bursts.length=0;out.clear();out.paint();
 }
 function resume(){
  if(disposed||playing)return;
  playing=true;resize();id=requestAnimationFrame(frame);
 }
 function ripple(c,kind){if(playing){if(bursts.length>=2)bursts.shift();bursts.push({x:c.x,y:c.y,t,kind});}}
 function destroy(){
  if(disposed)return;pause();disposed=true;observer?.disconnect();if(!observer)removeEventListener('resize',resize);
  out.destroy();
 }
 return {label:out.label,pause,resume,ripple,destroy};
}
