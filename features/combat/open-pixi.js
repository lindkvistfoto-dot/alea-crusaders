// ÖPPNA. Generated wood, metal and rune textures from the approved Pixi preview.
// The board keeps its own projection. Never render a full-screen demo over it.
import {WebGLRenderer,Sprite,Container,Texture} from 'pixi.js';

const W=640,H=640;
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
const rgba=(v,a)=>v+round(sat(a)*255).toString(16).padStart(2,'0');
function arc(c,x,y,r,col,w=1,a=0,b=tau){
 c.beginPath();c.arc(x,y,r,a,b);
 if(w){c.strokeStyle=col;c.lineWidth=w;c.stroke()}else{c.fillStyle=col;c.fill()}
}
function rect(c,x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h)}
function bevel(c,x,y,w,h,k,colors){
 const [light,mid,dark,deep]=colors;
 rect(c,x,y,w,h,deep);poly(c,[[x,y],[x+w,y],[x+w-k,y+k],[x+k,y+k]],light);
 poly(c,[[x,y],[x+k,y+k],[x+k,y+h-k],[x,y+h]],mid);
 poly(c,[[x+w,y],[x+w-k,y+k],[x+w-k,y+h-k],[x+w,y+h]],dark);
 rect(c,x+k,y+k,w-2*k,h-2*k,gradient(c,x,y,x+w/3,y+h,[[0,mid],[.5,dark],[1,mid]]));
}
function texture(w,h,fn,scale=2){
 const el=canvas(w*scale,h*scale),c=el.getContext('2d');c.scale(scale,scale);fn(c,w,h);return el
}
const brass=['#ffda8b','#c18846','#6e401d','#281509'],iron=['#b39c77','#60594d','#2d2822','#161312'],walnut=['#da9050','#955029','#4d2211','#25120d'];
function pin(c,x,y,r=3.1){
 arc(c,x+.5,y+1,r+.7,'#190e09',0);arc(c,x,y,r,'#6d4122',0);arc(c,x-.7,y-.8,r*.8,'#d7a364',0);arc(c,x-1,y-1,r*.43,'#ffecb3',0);
}
function grit(c,w,h,n,seed=0){
 for(let i=0;i<n;i++)rect(c,rand(12*i+seed)*w,rand(i+seed)*h,rand(i*4)*2+1,rand(i*6)*1.6+.7,i%3===0?'#ffe9bd30':'#170b0455')
}
function planks(c,w,h,n,seed=0){
 const bw=w/n;
 rect(c,0,0,w,h,'#20120c');
 for(let i=0;i<n;i++){
  const x=i*bw;
  bevel(c,x+.4,0,bw-1.6,h,2.1,walnut);
  rect(c,x+1,0,bw-1,h,rgba('#150a06',rand(i+seed)*.35));
  for(let j=0;j<39;j++){
   let x1=x+2+rand(j*5+i)* (bw-5),y1=rand((31+j)*17+i)*h-h*.25;
   c.beginPath();c.moveTo(x1,y1);c.bezierCurveTo(x1-3,y1+h*.17,x1+4,y1+h*.26,x1-1,y1+h*rand(j+i));
   c.strokeStyle=j%3?'#1f0c0760':'#ffb86955';c.lineWidth=rand(j*12)+.3;c.stroke()
  }
 }
}
function clasp(c,x,y){
 c.save();c.translate(x,y);
 for(let k=0;k<3;k++){
  const r=[29,26,21][k];arc(c,0,0,r,['#211306','#ffdc90','#613816'][k],0);
  if(k===2)arc(c,0,0,r-2,gradient(c,-15,-19,15,19,[[0,'#ffedab'],[.46,'#d39547'],[1,'#77461e']]),0)
 }
 for(let sign of [-1,1]){pin(c,sign*23,0,2.5);pin(c,0,sign*23,2.5)}
 arc(c,0,-4,6.6,'#1d0f09',0);poly(c,[[-2,-3],[2,-3],[6,12],[-6,12]],'#1d0f09');
 edge(c,-6,12,6,12,'#ffc877',1.8);
 c.restore()
}
function lid(c,w,h,back){
 planks(c,w,h,9,39);
 if(back)rect(c,0,0,w,h,'#220d08a8');
 for(let y of [0,h-14])bevel(c,0,y,w,14,2.5,brass);
 for(let x of [1,41,w-63,w-23]){
  rect(c,x-2,0,26,h,'#1c100dda');bevel(c,x,0,22,h,2,iron);
  for(let dx of [3,18])edge(c,x+dx,0,x+dx,h,'#c39054',1.4);
  for(let y of [7,h*.28,h*.5,h*.72,h-7])pin(c,x+11,y,3)
 }
 c.save();c.translate(w/2,h/2);
 for(let i=0;i<4;i++){
  c.rotate(pi/2);
  const pts=[[0,-49],[12,-21],[34,-34],[21,-8],[49,0]];
  path(c,pts,'#1b0c08',5);path(c,pts,'#d09b5f',2);
  diamond(c,0,-38,3,'#ffda97',2.4)
 }
 arc(c,0,0,23,'#2b1d13',0);arc(c,0,0,24,'#c18645',2.5);
 for(let i=0;i<8;i++){c.rotate(pi/4);diamond(c,0,-10,3.8,'#d9b477',2.1)}
 c.restore();
 if(!back){bevel(c,w/2-13,h-32,26,32,3,iron);clasp(c,w/2,h-30)}
 grit(c,w,h,1700)
}
function makeArt(){
 const a={};
 a.top=texture(264,154,(c,w,h)=>lid(c,w,h,false));a.back=texture(264,154,(c,w,h)=>lid(c,w,h,true));
 a.rim=texture(264,16,(c,w,h)=>{bevel(c,0,0,w,h,3,walnut);for(let x of [1,41,w-63,w-23,121]){bevel(c,x,0,22,h,2,brass);pin(c,x+11,8)}grit(c,w,h,340)});
 a.hull=texture(264,188,(c,w,h)=>{
  planks(c,w,h,9,9);rect(c,0,0,w,h,'#1c09077d');
  for(let x of [1,41,w-63,w-23]){bevel(c,x,0,22,h,2.7,iron);pin(c,x+11,h-13)}
  bevel(c,0,h-7,w,7,2,brass);
  bevel(c,0,0,w,154,6,brass);rect(c,10,10,w-20,134,'#180b09');bevel(c,12,12,w-24,130,6,walnut);
  rect(c,17,17,w-34,120,gradient(c,0,14,0,137,[[0,'#080506'],[.55,'#1b0e10'],[1,'#311817']]));
  for(let y of [50,79,108])edge(c,18,y,w-18,y,'#0e0606',2);
  for(let x of [7,53,w-53,w-7])for(let y of [6,147])pin(c,x,y);
  bevel(c,w/2-14,h-34,28,30,3,brass);arc(c,w/2,h-22,5,'#301908',0);grit(c,w,h,1050)
 });
 a.panel=texture(266,112,(c,w,h)=>{
  planks(c,w,h,10,6);rect(c,0,0,w,h,'#27140b66');
  for(let x of [1,43,w-28]){bevel(c,x,0,26,h,3,iron);for(let y of [8,28,51,78,102])pin(c,x+13,y,3.9)}
  for(let y of [4,81]){
   bevel(c,5,y,w-9,24,3,iron);for(let x=14;x<w-10;x+=30)pin(c,x,y+12,3);
  }
  for(let x of [96,145])bevel(c,x,28,5,52,1,brass);
  clasp(c,w-53,h/2);grit(c,w,h,1200)
 });
 return Object.fromEntries(Object.entries(a).map(([name,surface])=>[name,surface.toDataURL()]));
}
function frame(s,t){
 const door=s.item==='door',ward=s.kind!=='plain',won=s.kind!=='hold',turn=ward?(won?2.19:1.52):1.24;
 const lift=won?smooth(turn+.18,turn+1.09,t)+.014*sin(sat((t-turn-1.09)/.18)*pi):0;
 return {t,door,ward,won,turn,lift,unlock:won?sin(pi*sat((t-turn)/.45)):0,flash:ward?sin(pi*sat((t-1.36)/.47)):0,
  x:320,y:350};
}
function duration(s){return frame(s,0).turn+1.86}
function star(c,x,y,r,ink='#fff2bf',a=1){
 c.save();c.globalAlpha*=sat(a);c.translate(x,y);
 glow(c,0,0,r*1.6,r*1.6,ink,.45);
 poly(c,[[0,-r],[r*.14,-r*.15],[r*.81,0],[r*.14,r*.15],[0,r],[-r*.14,r*.15],[-r*.81,0],[-r*.14,-r*.15]],ink);c.restore();
}
function sigil(c,x,y,r,theta,energy,opacity,t){
 if(opacity<.003)return;
 c.save();c.globalAlpha*=opacity;c.translate(x,y);c.rotate(theta);c.scale(r/160,r/160);
 let ink='#e5c4ff',light='#fbf1ff',deep='#b874ff';
 glow(c,0,0,215,215,'#8335ef',.41+energy*.39);
 arc(c,0,0,161,'#2b0d4690',0);arc(c,0,0,142,'#471469',21);
 c.shadowColor='#994cff';c.shadowBlur=10+energy*12;
 for(let [d,n] of [[160,2],[154,3.8],[130,1.8],[123,1.2],[88,1.8],[84,1]])arc(c,0,0,d,n>2?light:ink,n);
 c.shadowBlur=0;
 for(let i=0;i<4;i++){c.rotate(pi/2);path(c,[[0,-121],[61,-9],[0,121],[-61,9]],'#e5b7ff99',1.9,false,true)}
 for(let i=0;i<24;i++){
   c.rotate(tau/24);
   if(i%4){
    let sig=[[[0,-7],[0,7]],[[-5,-6],[5,4]],[[5,-7],[-5,4]],[[-4,3],[3,7]],[[4,-1],[4,7]],[[-6,0],[6,0]]];
    for(let k=0;k<6;k++)if(!k||rand(11*i+k)>.54)path(c,sig[k].map(p=>[p[0],p[1]-142]),light,2.4)
   }else{
    diamond(c,0,-151,14,deep,1.9);diamond(c,0,-151,10,ink,1.7);diamond(c,0,-151,6,'#6623c3',1.64);
    star(c,0,-151,9+4*sin(5*t+i),'#fff4ff');
   }
 }
 c.rotate(-2.2*theta);
 for(let i=0;i<12;i++){
  c.rotate(pi/6);arc(c,0,-106,4,light,0);diamond(c,0,-75,4,ink,2.1);
  edge(c,-11,-115,11,-115,deep,2)
 }
 c.restore()
}
function key(c,x,y,rot,turn,scale,opacity){
 if(opacity<.005)return;
 c.save();c.translate(x,y);c.globalAlpha*=opacity;c.rotate(rot);c.scale(scale,scale);
 glow(c,0,0,116,157,'#ffb239',.84);
 const wide=cos(turn),ink=gradient(c,-36,-57,30,27,[[0,'#fff5bf'],[.25,'#ffc460'],[.5,'#fffbe4'],[.83,'#ffba48'],[1,'#ffee99']]);
 c.lineJoin='round';c.lineCap='round';
 c.shadowColor='#ffad25';c.shadowBlur=14;
 edge(c,0,-16,0,100,'#cb7626',13);edge(c,0,-16,0,100,ink,9);edge(c,-1,-16,-1,100,'#fffada',2.4);
 for(let y of [-12,0,56,94])edge(c,-9,y,9,y,ink,5);
 c.scale((wide<0?-1:1)*max(.12,abs(wide)),1);
 for(let d of [1,-1]){
   arc(c,19*d,-50,21,ink,6);
   arc(c,19*d,-50,13,'#fff4bc',2.5);
 }
 path(c,[[0,-102],[38,-57],[0,-9],[-38,-57]],ink,5,false,true);
 arc(c,0,-84,13,ink,6);diamond(c,0,-106,6,'#fffddf',2);
 arc(c,0,-54,19,'#9b4ffa',0);arc(c,0,-54,18,ink,5);
 diamond(c,0,-54,10,'#fffae4',1.35);
 path(c,[[2,68],[30,68],[30,78],[20,78],[20,90],[32,90]],ink,8);
 c.restore();
}
function shatter(c,x,y,t){
 if(t<=0||t>=1.35)return;
 c.save();c.translate(x,y);
 for(let i=0;i<64;i++){
  let k=sat((t-rand(i)*.08)/(.45+rand(i+9)*.86));if(k<=0||k>=1)continue;
  let a=i*2.4,r=110+rand(i*6)*53+(2*k-k*k)*(43+rand(i*3)*110),xx=cos(a)*r,yy=sin(a)*r+102*k*k;
  c.save();c.translate(xx,yy);c.rotate(a+5*k*rand(i));c.globalAlpha=(1-k*k);
  let u=(5+rand(i+43)*14)*(1-.55*k);
  poly(c,[[-u,0],[u*.7,-u*.48],[.2*u,.97*u]],i%2?'#b476ff':'#7b33cf');
  edge(c,-u,0,u*.7,-u*.48,'#ffeaff',2.4);edge(c,u*.7,-u*.48,u*.2,u*.97,'#cb9aff',1.2);c.restore()
 }
 c.restore();
}
function ribbon(c,from,to,t,power){
 if(power<=0)return;
 let [ax,ay]=from,[bx,by]=to;
 const point=(k,i)=>{
  let w=sin(k*pi),j=sin(i*1.795+9*k-8*t)*w;
  return [lerp(ax,bx,k)+w*17*j,lerp(ay,by,k)-w*70+j*(18+8*rand(i))];
 };
 c.save();c.globalAlpha*=power;c.globalCompositeOperation='lighter';
 glow(c,ax,ay,90,90,'#fea12a',.6);star(c,ax,ay,27+7*sin(t*19));
 let p=smooth(0,.63,t);
 for(let i=0;i<8;i++){
  let pts=Array.from({length:42},(_,j)=>point(p*j/41,i));
  path(c,pts,'#ff9b2317',8);path(c,pts,i%3?'#ffc54d86':'#fff4b7c8',i===0?2.4:1.55)
 }
 for(let i=0;i<54;i++){
  let f=(rand(i)+t*(.55+rand(i+1)))%1,[x,y]=point(f*p,i);
  star(c,x,y+(rand(i*4)-.5)*41,1.6+rand(i+922)*4,'#ffcd68',sin(f*pi))
 }
 c.restore()
}
function motes(c,x,y,t,energy,rad,ink){
 if(energy<=0)return;
 c.save();c.globalCompositeOperation='lighter';c.globalAlpha*=sat(energy);
 for(let i=0;i<85;i++){
  let u=(rand(i+14)+t*(.33+.67*rand(i+26)))%1,aa=i*2.4+t*.38,R=(.31+rand(i+613)*.69)*rad;
  star(c,x+cos(aa)*R,y+sin(aa)*R-112*u,2+rand(i)*6,ink,sin(u*pi))
 }
 c.restore()
}
function animateMagic(c,start,m){
 let {t,x,y,ward,won,flash,turn,lift,unlock}=m;
 const cx=x,cy=y-71;
 let fire=smooth(0,.25,t)*(1-smooth(turn+.04,turn+.48,t)),show=smooth(.3,.78,t)*(1-smooth(turn,turn+.41,t)),strain=ward?smooth(.5,1.3,t)*(1-smooth(1.45,1.92,t)):0;
 let aura=ward?(won?1-smooth(1.41,1.58,t):1):0,spin=ward?(won?1:1-smooth(1.53,2.31,t)):0;
 if(ward){
  const displace=won?24*smooth(1.4,1.68,t):14*sin(smooth(1.35,1.92,t)*pi);
  const initial=1-smooth(.02,.77,t)+(!won?smooth(1.76,2.52,t):0);
  sigil(c,cx+3*sin(t*61)*strain,cy+56*initial,147-70*initial+displace+6*strain,.44+spin*smooth(.1,1.75,t)*1.1,strain,aura,t);
  if(won)shatter(c,cx,cy,t-1.42);
 }
 ribbon(c,start,[cx,cy-7],t,fire);
 c.save();c.globalCompositeOperation='lighter';
 const k=smooth(.24,.87,t);
 let keyX=lerp(start[0],cx,k),keyY=lerp(start[1],cy,k)-60*sin(k*pi);
 let a=smooth(turn-.65,turn,t),b=smooth(turn,turn+.3,t);
 if(!won){keyX+=sin(30*t)*strain*3;keyY-=b*80}
 let keyScale=.80+.22*k-.74*b;
 if(t>.13&&fire){ c.globalAlpha=show;
   for(let j=0;j<3;j++){
    const da=t*1.95+j*tau/3,r=108+11*sin(t*8);
    arc(c,keyX,keyY,r,'#ffd57f',2,da,da+1.12);
    arc(c,keyX,keyY,r-6,'#ffda8594',1,da,da+1.63);
    star(c,keyX+r*cos(da),keyY+r*sin(da),8+sin(t*16)*3,'#ffdf97',fire)
   }
 }
 c.restore();
 key(c,keyX,keyY+(won?b*51:0),lerp(1.48,.06,k)+.11*sin(t*6)*fire-.19*a,pi*a,keyScale,show);
 motes(c,cx,cy,t,fire,175,'#ffc25c');
 if(ward)motes(c,cx,cy,t+.2,strain+.55*flash,190,'#ca83ff');
 c.save();c.globalCompositeOperation='lighter';
 function pulse(k,col,rad,yy,sign=1){
  if(k<=0||k>=1)return;
  c.save();c.translate(cx,yy);c.globalAlpha*=sin(pi*k)**.72;
  let r=rad*(1-(1-k)**2);
  glow(c,0,0,rad*.81,rad*.7,col,(1-k)*1.6);arc(c,0,0,r,col,2.6*(1-k)+.4);
  for(let i=0;i<44;i++){
   let ang=i*2.4,dist=r*rand(i+8)*1.35,xx=cos(ang)*dist,yy=sin(ang)*dist+sign*84*k*k;
   edge(c,xx,yy,.85*xx,.85*yy,rgba(col,.75),rand(88+i)*2.1+1);
   star(c,xx,yy,2+rand(31+i)*6,col)
  }
  c.restore()
 }
 if(ward)pulse((t-1.33)/.63,won?'#d298ff':'#ac5dff',220,cy,won?1:-1);
 if(won){
  pulse((t-turn)/.72,'#ffbb51',238,y,-1);
  glow(c,x,y,315,23,'#ffe29e',unlock);
  star(c,x,y,86,'#fff4b5',unlock)
 }
 c.restore()
}
// Short, deterministic mono score. Each cue is tied to the same turn as the hinges.
function score(s,rate=24000){
 const arr=new Float32Array(Math.round(duration(s)*rate)),{turn,ward,won,door}=frame(s,0);
 function add(start,len,hz,vol,decay,end=hz,breath=0,rattle=0,attack=.006){
  let ph=0,lo=0,rng=2959;
  for(let n=0;n<rate*len;n++){
   const k=n+round(rate*start);if(k>=arr.length)break;
   const t=n/rate,f=t/len;
   rng=(Math.imul(rng,1664525)+1013904223)>>>0;
   lo=.7*lo+.3*((rng/2147483648)-1);
   ph+=tau/rate*lerp(hz,end,f)*(1+rattle*.04*sin(42*t));
   const env=sat(t/attack)*sat((1-f)*9)*Math.exp(-t*decay)*(1-rattle*.53*(1+sin(170*t+2*sin(23*t))));
   arr[k]+=vol*env*((1-breath)*sin(ph)+breath*lo)
  }
 }
 for(let [i,h] of [392,587.33,784,1174.66].entries()){
  add(.07+.137*i,1.53,h,.052,2.7,h*1.002,.007,0,.026);
  add(.08+.137*i,1.24,h*2.013,.018,4.6)
 }
 add(.08,.81,202,.079,1.7,569,.7,0,.31);
 if(ward){add(.31,1.36,131,.109,.53,178,.1,.24,.55);add(.56,1,527,.047,.8,550,0,0,.39)}
 if(ward&&won){
  for(let i=0;i<17;i++)add(1.425+rand(i)*.27,.25,1397+rand(5*i+2)*2874,.036,17,1445+rand(5*i+2)*2900,.06);
  add(1.43,.34,223,.29,10,89,.54)
 }
 if(!won){add(1.45,.75,155,.22,6,57,.15,.23);add(1.49,1.2,349,.083,3.8,197,.02);add(1.53,.61,104,.154,5.6,61);return arr}
 for(let i=0;i<2;i++){
  const start=turn+i*.103;
  add(start,.097,440-i*170,.31,44,170,.56,0,.001);add(start,.2,2147-i*1259,.095,23,2146-i*1260,.04,0,.002)
 }
 add(turn+.17,.78,door?115:220,.106,2.48,door?239:410,.23,.7,.08);
 add(turn+.17,.78,687,.069,2.7,354,.75,.73,.11);
 add(turn+1.068,.3,door?73:123,.219,16,70,.33,.2);
 for(let [j,f] of [587.33,880,1174.66].entries())add(turn+.208+j*.095,1.31,f,.051,2,f*1.003,0,0,.06);
 return arr
}

const ns='http://www.w3.org/2000/svg';
function svg(parent,tag,attrs={}){
 const el=document.createElementNS(ns,tag);
 for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
 parent.append(el);return el
}
const textures=makeArt(),tracks=new Map();
function makeObject(row){
 const node=document.createElementNS(ns,'g');
 node.dataset.lockId=row.id;
 const name=svg(node,'title');
 const paint=(href,x,y,width,height)=>svg(node,'image',{href,x,y,width,height,preserveAspectRatio:'none'});
 const door=row.kind==='door';
 if(!door)paint(textures.hull,-132,-94,264,188);
 const leaf=door?paint(textures.panel,-132,-56,264,112):paint(textures.top,-132,0,264,154);
 const ring=svg(node,'circle',{fill:'none','stroke-width':2,'vector-effect':'non-scaling-stroke'});
 const button=svg(node,'circle',{fill:'transparent','pointer-events':'none'});
 const track={node,name,leaf,ring,button};
 track.place=q=>{
  const w=track.row.width,h=track.row.depth;
  if(door){
   const depth=max(h,w*.18);
   leaf.setAttribute('transform','rotate('+(90*q)+' '+(-w/2)+' 0) scale('+(w/264)+' '+(depth/112)+')');
  }else{
   const angle=q*2.06,projection=cos(angle)-.176*sin(angle);
   leaf.setAttribute('href',projection<0?textures.back:textures.top);
   leaf.setAttribute('transform','translate(0 -94) scale(1 '+projection+')');
  }
 };
 return track
}
let scene,starting,release;
async function surface(){
 const paper=canvas(),ctx=paper.getContext('2d',{willReadFrequently:true});
 let gpu,stage,sprite;
 try{
  gpu=new WebGLRenderer();
  await gpu.init({width:W,height:H,backgroundAlpha:0,antialias:true});
  stage=new Container();sprite=stage.addChild(new Sprite(Texture.from(paper)));
 }catch{gpu=null}
 return {
  paint(out,start,m){
   ctx.clearRect(0,0,W,H);animateMagic(ctx,start,m);
   if(gpu){sprite.texture.source.update();gpu.render(stage)}
   out.clearRect(0,0,W,H);out.drawImage(gpu?gpu.canvas:paper,0,0);
  },
  destroy(){stage?.destroy({children:true,texture:true,textureSource:true});gpu?.destroy()}
 };
}
function stop(track){
 cancelAnimationFrame(track.raf);track.fx?.remove();track.fx=null;track.raf=null;
 clearTimeout(release);
 release=setTimeout(()=>{
  if(![...tracks.values()].some(t=>t.fx)){scene?.destroy();scene=null;}
 },15000);
}
async function play(track,effect,g){
 stop(track);
 const state={kind:effect.outcome,item:track.row.kind};
 window.aleaAudio?.play('magic.success',{generate:()=>score(state)});
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||window.aleaAdventureTacticalReadability?.still)return;
 const pitch=g.xPitch,side=2.65*pitch,{x,y}=track.row;
 const from=effect.from.map((v,i)=>320+(v-(i?y:x))*W/side);
 const vector=from.map(v=>v-320),factor=min(.8,275/(Math.hypot(...vector)||1));
 const start=[320+vector[0]*factor,320+vector[1]*factor-32];
 const el=canvas(),out=el.getContext('2d');
 el.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
 const fx=track.fx=svg(track.node.parentNode,'foreignObject',{x:x-side/2,y:y-side/2,width:side,height:side,'pointer-events':'none'});
 fx.append(el);
 track.place(0);
 if(!scene){
  starting??=surface();scene=await starting;starting=null;
 }
 if(track.fx!==fx)return;
 const initial=performance.now();
 function draw(now){
  const t=(now-initial)/1000;
  if(!fx.isConnected||t>=duration(state)||document.hidden){
   stop(track);track.place(track.row.opened?1:0);return;
  }
  const m=frame(state,t);
  track.place(m.lift);scene.paint(out,start,m);
  track.raf=requestAnimationFrame(draw);
 }
 draw(initial);
}

export function sync({layer,rows,choices,selected,select,g,effects}){
 for(const [id,track] of tracks){
  if(rows.some(o=>o.id===id))continue;
  stop(track);track.node.remove();tracks.delete(id);
 }
 for(const row of rows){
  if(!tracks.has(row.id))tracks.set(row.id,makeObject(row));
  const track=tracks.get(row.id),{node,leaf,button,ring,name}=track;
  track.row=row;layer.append(node);
  const target=choices.includes(row),chosen=selected===row;
  const scale=row.kind==='door'?'':' scale('+(row.width/264)+' '+(row.depth/188)+')';
  node.setAttribute('transform','translate('+row.x+' '+row.y+') rotate('+row.rotation+')'+scale);
  name.textContent=row.name.replace(/, stängd$/i,'')+' · '+(row.opened?'Öppen':row.sealed?'Förseglad':'Låst');
  const radius=max(g.xPitch*.38,row.width*.57);
  const sy=row.kind==='door'?1:row.width*188/(264*row.depth);
  for(const circle of [ring,button]){
   circle.setAttribute('r',row.kind==='door'?radius:radius*264/row.width);
   circle.setAttribute('transform','scale(1 '+sy+')');
  }
  ring.setAttribute('stroke',target?(chosen?'#ffe09b':'#e2abff'):'none');
  button.setAttribute('pointer-events',target?'all':'none');
  button.style.cursor=target?'pointer':'';
  button.onclick=target?event=>{event.stopPropagation();select(row.id)}:null;
  if(!track.fx)track.place(row.opened?1:0);
  else layer.append(track.fx);
  const effect=effects.find(e=>e.id===row.id);
  if(effect)void play(track,effect,g);
 }
}
