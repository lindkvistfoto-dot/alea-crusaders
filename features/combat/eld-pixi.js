/* ELD (F) | PixiJS 8.15. Coordinates use the board's screen projection.
   One logical hex radius is 100 units.
   draw(t, ...) is a timeline in seconds. No timer owns the combat turn. */
import {Container,Graphics,Mesh,MeshGeometry,Shader,Texture,Sprite,WebGLRenderer} from 'pixi.js';
import fragment from './eld-flame.glsl?raw';
import {eldPosition} from './eld-path.js';
import {fireBufferSize} from './eld-resolution.js';
import {currentHexLevel} from '../map/hex-presentation.js';
const TAU=Math.PI*2, cos=Math.cos,sin=Math.sin, sat=x=>Math.max(0,Math.min(x,1));
const ease=t=>(t=sat(t),t*t*(3-2*t)), s=(a,b,t)=>ease((t-a)/(b-a)),lerp=(x,y,k)=>x+(y-x)*k;
function rand(i){let a=sin(351.115*i+42.31)*12345.724;return a-Math.floor(a)}
function tex(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 paint(c.getContext('2d'),w,h);return Texture.from(c);
}
const vertex=`
attribute vec2 aPosition;
attribute vec2 aUV;
uniform vec4 uBox;
uniform vec2 uScreen;
varying vec2 vUV;
void main(){
 vUV=aUV;
 vec2 p=(uBox.xy+aPosition*uBox.zw)/uScreen;
 gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);
}`;
function fireMesh(parent,screen){
 const res={uBox:{value:new Float32Array(4),type:'vec4<f32>'},uFx:{value:new Float32Array(4),type:'vec4<f32>'},uHead:{value:new Float32Array(4),type:'vec4<f32>'},uKind:{value:new Float32Array(2),type:'vec2<f32>'},uScreen:{value:screen,type:'vec2<f32>'}};
 const shader=Shader.from({gl:{vertex,fragment},resources:{fire:res}});
 const mesh=new Mesh({geometry:new MeshGeometry(),shader});parent.addChild(mesh);
 const uniforms=shader.resources.fire.uniforms;
 return function(mode,t,x,y,theta,r,len,alpha,age=0){
   mesh.visible=alpha>.005&&r>.5;
   if(!mesh.visible)return;
   const dx=cos(theta),dy=sin(theta),l=mode===2?0:r*len;
   const pad=Math.ceil(r*(mode===2?2.36:3.26));
   const left=pad+Math.max(0,l*dx),top=pad+Math.max(0,l*dy);
   uniforms.uHead.set([left,top,dx,dy]);
   uniforms.uBox.set([x-left,y-top,2*pad+Math.abs(l*dx),2*pad+Math.abs(l*dy)]);
   uniforms.uKind.set([mode,age]);uniforms.uFx.set([t,sat(alpha),r,len]);
   shader.resources.fire.update();
 };
}
function lightBank(parent){
 const layer=new Container();parent.addChild(layer);
 const glow=tex(192,192,c=>{const fill=c.createRadialGradient(96,96,0,96,96,96);
 for(const [x,a]of [[0,1],[.15,.74],[.36,.33],[.64,.08],[1,0]])fill.addColorStop(x,'rgba(255,255,255,'+a+')');
 c.fillStyle=fill;c.fillRect(0,0,192,192);});
 const spark=tex(64,32,c=>{c.translate(32,16);c.scale(2,1);const f=c.createRadialGradient(0,0,0,0,0,16);
 f.addColorStop(0,'#fff');f.addColorStop(.4,'#ffffffe6');f.addColorStop(1,'#ffffff00');c.fillStyle=f;c.fillRect(-16,-16,32,32)});
 let n=0,pool=[];
 function put(texture,x,y,w,h,alpha,tint=0xffffff,angle=0){
  if(!(alpha>.004&&w>0&&h>0))return;
  let a=pool[n++];if(!a){a=new Sprite(texture);layer.addChild(a);pool.push(a);a.anchor.set(.5);a.blendMode='add'}
  a.visible=true;a.texture=texture;a.position.set(x,y);a.width=w;a.height=h;a.alpha=sat(alpha);a.tint=tint;a.rotation=angle;
 }
 return {halo:(x,y,r,a,tint=0xff4c05,ratio=1)=>put(glow,x,y,r*2,r*2*ratio,a,tint),
 shard:(x,y,w,h,a,tint,angle)=>put(spark,x,y,w,h,a,tint,angle),
 reset(){while(n)pool[--n].visible=false}};
}
function createEld(layer,screen){
 const low=lightBank(layer),flame=fireMesh(layer,screen),explosion=fireMesh(layer,screen);
 const plume=[fireMesh(layer,screen),fireMesh(layer,screen),fireMesh(layer,screen)];
 const hi=lightBank(layer),paths=new Graphics();layer.addChild(paths);
 const gold=0xffbc41,ice=0x5abbff,amber=0xff740e,orange=0xff4906,ivory=0xffeb9a;
 function stroke(points,width,color,alpha){
   if(alpha<.005)return;
   paths.poly(points,false).stroke({width,color,alpha:sat(alpha),cap:'round',join:'round'});
 }
 function arc(x,y,rx,ry,angle,start,end,color,k,width=1.6){
   let a=[],dx=cos(angle),dy=sin(angle);
   for(let j=0;j<=50;j++){
     let t=start+(end-start)*j/50;
     a.push(x+rx*cos(t)*dx-ry*sin(t)*dy,y+rx*cos(t)*dy+ry*sin(t)*dx);
   }
   stroke(a,width,color,k);
 }
 function flash(x,y,r,k,c=gold){
   hi.halo(x,y,r*1.6,k*.56,c);hi.shard(x,y,5*r,3.8,.78*k,ivory,0);hi.shard(x,y,1.3*r,2.1,.64*k,ivory,-1.28);
 }
 function mote(x,y,l,d,a,c,angle){
   hi.shard(x,y,l,d,a,c,angle);hi.halo(x,y,d*2.35,a*.34,c)
 }
 function burst(x,y,dt,scale,blocked,seed,angle=0){
   if(dt<0||dt>1.15)return;
   let k=1-s(0,.27,dt),an=angle+Math.PI;
   flash(x,y,(blocked?51:72)*scale,k,blocked?ice:gold);
   for(let i=0;i<Math.round(scale*(blocked?42:66));i++){
     let j=i*9+seed,q=rand(j+1),f=rand(j+2),life=.22+.68*rand(j+3),time=dt-.066*rand(j+4);
     if(time<0||time>life)continue;
     let age=time/life,heat=1-s(.08,1,age);
     let dir=blocked?an+(q-.5)*3.2:q*TAU;
     let dist=(12+(.34+f*.92)*183*(1-Math.exp(-time*5)))*scale;
     let xx=x+dist*cos(dir),yy=y+dist*sin(dir)*.86+time*time*121-time*(52+f*62);
     let a=Math.atan2(sin(dir)*.86+(time*230-78)/(500*f+220),cos(dir));
     let length=(3+rand(j+5)*31*Math.exp(-age*6))*scale;
     let col=blocked&&i%2?(age<.4?0xbbebff:ice):age<.12?ivory:age<.46?gold:age<.7?amber:orange;
     mote(xx,yy,length,1.7+rand(j+6)*3.1,heat,col,a);
   }
 }
 function ward(x,y,time,angle){
   let k=s(-.17,0,time)*(1-s(.09,.39,time));
   if(!k)return;
   let b=1-s(0,.35,time),rad=80+16*(1-b);
   const dx=cos(angle),dy=sin(angle);
   const cx=x+dx*rad,cy=y+dy*rad;
   low.halo(x+16*dx,y+16*dy,159,k*.63,0x2366f7);hi.halo(x,y,72,b*.8,ice);
   for(let i=0;i<3;i++){
    let p=-Math.PI*.42,u=Math.PI*.42;
    arc(cx,cy,rad-5*i,rad*1.22-7*i,angle,Math.PI+p,Math.PI+u,i===0?0xcffaff:ice,k*(1-i*.28),i?1.5:3.4);
   }
   for(let j=-3;j<=3;j++){
    const a=j*.33,xx=-(rad-17)*cos(a),yy=(rad*1.22-18)*sin(a);
    const point=(u,v)=>[cx+(xx+u)*dx-(yy+v)*dy,cy+(xx+u)*dy+(yy+v)*dx];
    stroke([[-5,0],[0,7],[5,0],[0,-7],[-5,0]].flatMap(([u,v])=>point(u,v)),1.7,0xa6eaff,k*.92);
   }
 }
 return function draw(t,path){
   paths.clear();low.reset();hi.reset();for(const f of plume)f(0,0,0,0,0,0,0,0);flame(0,0,0,0,0,0,0,0);explosion(0,0,0,0,0,0,0,0);
   const {from:[ax,ay],stop:[bx,by],angle,scale,release,flight,land,rebound,impact,kind}=path;
   const r=30*scale,protectedTarget=kind==='block'||kind==='reflect',fail=kind==='fail';
   const charge=s(0,.18,t)*(1-s(release-.015,release+.09,t));
   if(t<0||t>impact+1.18)return;
   if(charge>0){
     low.halo(ax,ay,153,charge*.79);hi.halo(ax,ay,70,charge*.36,gold);
     low.halo(ax,ay+70,113,charge*.36,amber,.44);
     for(let j=0;j<20;j++){
       let u=sat((t-.085*rand(j))/.18),a=j*2.4+u*1.6,d=(1-u)*(60+rand(j+45)*49)+r*.45;
       mote(ax+d*cos(a),ay+d*sin(a),14-u*6,2.7,charge*(1-u),gold,a-.7);
     }
     for(let j=0;j<3;j++){
       let a=j*TAU/3+t*11,d=r*(1.46+.33*sin(t*12));
       arc(ax,ay,d,d*.83,a,0,1.35,gold,.78*charge,1.35);
     }
   }
   if(t<release||fail){
     let heat=s(0,.18,t)*(1-s(.22,.38,t));
     flame(1,t,ax,ay,Math.PI/2,r*.76*heat,2.6,heat);
     if(fail&&t>release){
       const age=t-release,k=1-s(.04,.44,age);
       for(let j=0;j<16&&k>0;j++){
        let a=j*2.4;
        mote(ax+cos(a)*(14+age*90),ay+sin(a)*(12+age*42)+age*age*248,6,2.8,k,amber,a);
       }
     }
     return;
   }
   const {ux,uy,ex,ey,px,py,lift,heading,returning}=eldPosition(path,t);
   if(protectedTarget){
      ward(bx,by,t-land,angle);burst(bx,by,t-land,scale,true,212,angle);
   }
   const a=Math.atan2(ey-uy,ex-ux),dt=t-impact;
   const tail=Math.min(8.7*r,Math.hypot(px-ux,py-uy)+13);
   if(dt<.12){
      const alpha=1-s(-.005,.089,dt),start=1-s(0,.105,t-release);
      const tailLength=tail*(1-s(0,.125,dt));
      if(!returning)flash(ax,ay,44,start);
      low.halo(px,py+72,156*scale,.45*alpha,amber,.41);
      low.halo(px,py,194*scale,.86*alpha);low.halo(px,py,87*scale,.58*alpha,gold);
      for(let j=1;j<=6;j++)low.halo(px-cos(heading)*tailLength*j/7,py-sin(heading)*tailLength*j/7,88*scale,(1-j/7)*.56*alpha,orange);
      flame(0,t,px,py,heading,r*(1+.046*sin(t*47)),Math.max(1.05,tailLength/r),alpha);
      hi.halo(px,py,r*1.42,.32*alpha,ivory);
      for(let j=0;j<3;j++){
       let q=[];
       for(let m=0;m<36;m++){
        let z=m/35*(.55+j*.14),back=tailLength*z,lateral=(1-z)*r*(.8+.23*sin(z*9+t*12))*sin(z*9.5+19*t+j*2.1)-19*z*z;
        q.push(px-cos(heading)*back-sin(heading)*lateral,py-sin(heading)*back+cos(heading)*lateral);
       }
       stroke(q,1.9-j*.37,j===0?ivory:gold,alpha*.83);
      }
   }
   for(let j=0;j<55;j++){
     const v=rand(7*j+4),start=(returning?land:release)+(returning?rebound:flight)*v;
     const age=t-start,life=.09+.335*rand(j*7+1);
     if(age<0||age>life)continue;
     const z=age/life,off=rand(j*7+3)-.5,f=.9*v+.1*v*v;
     const spread=off*r*(1.3+z*2);
     let x=lerp(ux,ex,f)+cos(a)*(age*129)-sin(a)*spread;
     let y=lerp(uy,ey,f)-lift*sin(f*Math.PI)+sin(a)*(age*129)+cos(a)*spread-z*z*(14+rand(7*j+6)*38);
     mote(x,y,(6+rand(7*j)*15)*(1-.65*z),1.7+rand(7*j+2)*2.6,1-s(.14,1,z),z<.38?gold:amber,a+off*.65-z*.39);
   }
   if(kind==='block'||dt<0)return;
   const burn=1-s(.055,.54,dt),h=1-s(.02,.23,dt),rad=74*scale;
   burst(ex,ey,dt,scale,false,952);
   low.halo(ex,ey,245*scale,.76*burn,orange);
   low.halo(ex,ey+71,195*scale,.64*burn,amber,.49);
   explosion(2,t,ex,ey,0,rad,1,burn,sat(dt/.52));
   hi.halo(ex,ey,63*scale,h*.50,ivory);
   for(let j=0;j<3;j++){
     const life=dt-.03*j,k=s(.05,.18,life)*(1-s(.18,.495+.062*j,life));
     if(k<=0)continue;
     const q=(j-1),radius=(17.2+4*cos(j*2.7))*scale*k;
     const x=ex+q*scale*40+7*sin(t*16+j*7);
     plume[j](1,t+j*.73,x,ey+43-73*life,Math.PI*.5+q*.17,radius,4.3,.74*k);
   }
   if(h>0){
     let rr=(.14+1.11*(1-Math.exp(-16*dt)))*rad;
     for(let j=0;j<5;j++)arc(ex,ey,rr,rr*.95,j*TAU/5+t,0,1.03,gold,h*.79,1.8);
   }
 };
}

// Share a single transparent surface across all targets. Its SVG parent owns
// camera transforms, clipping and pointer handling. Bound the GPU buffer even
// when two distant targets are selected on a very large map.
export async function makeFireSurface(){
 const gpu=new WebGLRenderer();
 await gpu.init({width:8,height:8,backgroundAlpha:0,antialias:true});
 const host=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
 host.setAttribute('class','combat-eld');
 host.setAttribute('aria-hidden','true');
 host.setAttribute('pointer-events','none');
 gpu.canvas.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
 host.append(gpu.canvas);
 const stage=new Container(),screen=new Float32Array(2),slots=[];
 let prior=null,relative,level;
 function layout(svg,tracks){
   const points=tracks.flatMap(({path:p})=>[p.from,p.origin,p.stop]);
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),pad=352;
   const x=Math.floor(Math.min(...xs))-pad,y=Math.floor(Math.min(...ys))-pad;
   const w=Math.ceil(Math.max(...xs))-x+pad,h=Math.ceil(Math.max(...ys))-y+pad;
   const unit=tracks[0].unit;
   for(const [name,n] of Object.entries({x,y,width:w,height:h}))host.setAttribute(name,String(n*unit));
   screen.set([w,h]);
   level=undefined;
   relative=([a,b])=>[a-x,b-y];
   for(const job of tracks)job.projected=null;
   if(host.parentNode!==svg)svg.appendChild(host);
   prior=tracks;
 }
 return {
   draw(svg,tracks,now){
     if(prior!==tracks||host.parentNode!==svg)layout(svg,tracks);
     // Keep the projection anchored when adapting in flight. A map without
     // the DEV quality setting always uses the original full resolution.
     const next=currentHexLevel(svg.ownerDocument?.documentElement);
     if(level!==next){
       const [w,h]=screen,{width,height}=fireBufferSize(w,h,next);
       if(gpu.width!==width||gpu.height!==height)gpu.resize(width,height);
       stage.scale.set(width/w,height/h);
       level=next;
     }
     for(const slot of slots)slot.group.visible=false;
     tracks.forEach((job,i)=>{
       if(!slots[i]){
         const group=stage.addChild(new Container());
         slots.push({group,paint:createEld(group,screen)});
       }
       if(job.projected!==job.path){
         const p=job.projected=job.path;
         job.local={...p,from:relative(p.from),origin:relative(p.origin),stop:relative(p.stop)};
       }
       const slot=slots[i];
       slot.group.visible=true;
       slot.paint((now-job.start)/1000,job.local);
     });
     gpu.render(stage);
   },
   hide(){host.remove();prior=null;},
   destroy(){
     host.remove();
     stage.destroy({children:true,texture:true,textureSource:true});
     gpu.destroy();
   }
 };
}
