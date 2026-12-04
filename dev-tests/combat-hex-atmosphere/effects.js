import {Application, Graphics} from 'pixi.js';

// Draw only above the grid and behind the tokens; no gameplay hit tests here.
const TAU=Math.PI*2;
const palette={gold:0xffc97d,move:0x9fe0c0,aim:0xffac78};
function hex(g,x,y,w,h,expansion){
 return g.poly([x,y-h*.5*expansion,x+w*.5*expansion,y-h*.25*expansion,x+w*.5*expansion,y+h*.25*expansion,
  x,y+h*.5*expansion,x-w*.5*expansion,y+h*.25*expansion,x-w*.5*expansion,y-h*.25*expansion],true);
}
export async function createEffects(host,getActive){
 const app=new Application();
 try{
  await app.init({preference:'webgl',antialias:true,backgroundAlpha:0,autoStart:false,
   resolution:Math.min(devicePixelRatio||1,1.5),autoDensity:true,width:Math.max(host.clientWidth,1),height:Math.max(host.clientHeight,1)});
 }catch(error){try{app.destroy(true);}catch{}throw error;}
 app.canvas.setAttribute('aria-hidden','true');
 host.append(app.canvas);
 const g=new Graphics();
 app.stage.addChild(g);
 app.ticker.maxFPS=30;
 let t=0,playing=false,disposed=false;
 const bursts=[];
 const resize=()=>{
  if(disposed||host.clientWidth<1||host.clientHeight<1)return;
  app.renderer.resize(host.clientWidth,host.clientHeight);
  if(playing)app.render();
 };
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
 if(observer)observer.observe(host);else addEventListener('resize',resize);
 function frame(ticker){
  if(!playing)return;
  t+=Math.min(.06,ticker.deltaMS/1000);
  const W=app.screen.width,H=app.screen.height,hw=W*13.1/104,hh=H*19.35/106;
  const active=getActive();
  g.clear();
  if(active){
   const x=active.x*W,y=active.y*H;
   const glow=.5+.5*Math.sin(t*2.15);
   for(let j=0;j<3;j++)hex(g,x,y,hw,hh,1+j*.035).stroke({color:palette.gold,width:1.6+j,alpha:(.19+glow*.11)/(j+1)});
   // Six orbiting motes, avoiding the portrait center and used only on the active tile.
   for(let i=0;i<6;i++){
    const angle=t*.6+i*TAU/6;
    const r=1.02+.03*Math.sin(t*2+i);
    const px=x+Math.cos(angle)*hw*.52*r,py=y+Math.sin(angle)*hh*.48*r;
    g.circle(px,py,i%2?1.15:1.75).fill({color:palette.gold,alpha:.4+glow*.27});
   }
  }
  for(let i=bursts.length-1;i>=0;i--){
   const b=bursts[i],dt=t-b.t;
   if(dt>=.62){bursts.splice(i,1);continue;}
   const q=dt/.62,x=b.x*W,y=b.y*H,color=palette[b.kind];
   hex(g,x,y,hw,hh,.75+q*.46).stroke({color,width:2.6*(1-q)+.5,alpha:.76*(1-q)});
   for(let j=0;j<6;j++){
    const a=TAU*j/6-.4,r=.31+q*.34;
    g.circle(x+Math.cos(a)*hw*r,y+Math.sin(a)*hh*r,1.2).fill({color,alpha:.78*(1-q)});
   }
  }
 }
 app.ticker.add(frame);
 function pause(){if(disposed||!playing)return;playing=false;app.stop();bursts.length=0;g.clear();app.render();}
 function resume(){if(disposed||playing)return;playing=true;resize();app.start();}
 function ripple(c,kind){if(playing){if(bursts.length>=2)bursts.shift();bursts.push({x:c.x,y:c.y,t,kind});}}
 function destroy(){
  if(disposed)return;pause();disposed=true;observer?.disconnect();if(!observer)removeEventListener('resize',resize);
  app.ticker.remove(frame);app.destroy(true,{children:true});
 }
 return {pause,resume,ripple,destroy};
}
