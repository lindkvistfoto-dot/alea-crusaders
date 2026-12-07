import { Application, Sprite, Texture } from 'pixi.js';
import { BRAZIERS, CANDLES, SUNBEAMS, SCENE_WIDTH, SCENE_HEIGHT } from './atmosphere-model.js';

const TAU = Math.PI * 2;
const unit = t => Math.max(0, Math.min(1, t));
function rng(seed) {
  return () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function texture(w,h,paint) {
  const canvas = document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  return Texture.from(canvas);
}

function radial(stops) {
  return texture(128,128,(ctx,w,h) => {
    const g=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
    stops.forEach(([at,color])=>g.addColorStop(at,color));
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  });
}

function flameTexture() {
  return texture(80,144,(ctx,w,h) => {
    const glow=ctx.createRadialGradient(40,105,4,40,98,51);
    glow.addColorStop(0,'rgba(255,230,167,.96)');
    glow.addColorStop(.29,'rgba(255,179,73,.77)');
    glow.addColorStop(.65,'rgba(243,94,15,.40)');
    glow.addColorStop(1,'rgba(241,72,8,0)');
    ctx.save();ctx.translate(40,85);ctx.scale(.83,1.52);ctx.translate(-40,-85);
    ctx.fillStyle=glow;ctx.fillRect(0,22,w,h);ctx.restore();
    const core=ctx.createLinearGradient(0,20,0,126);
    core.addColorStop(0,'rgba(255,133,33,0)');
    core.addColorStop(.32,'rgba(255,162,55,.62)');
    core.addColorStop(.74,'rgba(255,218,139,.83)');
    core.addColorStop(1,'rgba(255,244,197,0)');
    ctx.fillStyle=core;ctx.beginPath();
    ctx.moveTo(40,129);ctx.bezierCurveTo(10,115,23,86,33,73);
    ctx.bezierCurveTo(42,59,48,43,43,18);
    ctx.bezierCurveTo(66,48,48,74,56,89);
    ctx.bezierCurveTo(68,111,58,125,40,129);ctx.fill();
  });
}

function beamTexture() {
  return texture(112,416,(ctx,w,h) => {
    // Feather the edges of a gently expanding cone, then fade it down its length.
    for(let i=1;i<=26;i++) {
      const k=i/26, top=5*k, bottom=w*.5*k;
      ctx.fillStyle='rgba(255,226,183,.039)';
      ctx.beginPath();ctx.moveTo(w/2-top,0);ctx.lineTo(w/2+top,0);
      ctx.lineTo(w/2+bottom,h);ctx.lineTo(w/2-bottom,h);ctx.fill();
    }
    const fade=ctx.createLinearGradient(0,0,0,h);
    [[0,.66],[.12,.97],[.47,.60],[.78,.24],[1,0]]
      .forEach(([at,a])=>fade.addColorStop(at,'rgba(255,255,255,'+a+')'));
    ctx.globalCompositeOperation='destination-in';ctx.fillStyle=fade;ctx.fillRect(0,0,w,h);
  });
}

function add(stage,texture,blendMode='normal',ax=.5,ay=.5) {
  const s=new Sprite(texture);
  s.anchor.set(ax,ay);s.blendMode=blendMode;stage.addChild(s);return s;
}
function makeScene(app,mobile) {
  const stage=app.stage,rand=rng(41687);
  const warm=radial([[0,'rgba(255,183,94,.96)'],[.22,'rgba(255,140,51,.42)'],[1,'rgba(237,77,12,0)']]);
  const spark=radial([[0,'rgba(255,244,190,1)'],[.25,'rgba(255,208,112,.95)'],[.62,'rgba(250,123,35,.58)'],[1,'rgba(255,139,49,0)']]);
  const mist=radial([[0,'rgba(166,154,144,.58)'],[.3,'rgba(133,124,122,.33)'],[1,'rgba(118,116,117,0)']]);
  const flame=flameTexture(), beam=beamTexture();
  const rays=SUNBEAMS.map(p=>({p,s:add(stage,beam,'add',.5,0)}));
  const floor=add(stage,warm,'add');
  floor.position.set(643,613);floor.width=370;floor.height=114;
  const fires=[...BRAZIERS,...CANDLES].map(([x,y,size],i)=>({
    x,y,size,i,glow:add(stage,warm,'add'),
    tongues:Array.from({length:i<BRAZIERS.length?3:1},()=>add(stage,flame,'add',.5,.87)),
  }));
  function pool(count,texture,blend) {
    return Array.from({length:count},(_,i)=>({
      s:add(stage,texture,blend), p:rand(),phase:rand()*TAU, n:rand(), e:BRAZIERS[i%BRAZIERS.length],
    }));
  }
  const smoke=pool(mobile?12:20,mist,'normal');
  const embers=pool(mobile?28:48,spark,'add');
  const dust=pool(mobile?15:30,spark,'add');
  return {
    textures:[warm,spark,mist,flame,beam],
    frame(t) {
      rays.forEach(({p:[x,y,x2,y2,w,alpha],s},i)=>{
        const sway=Math.sin(t*.23+i*1.65), dx=x2-x+sway*18,dy=y2-y;
        s.position.set(x+sway*2,y);s.rotation=-Math.atan2(dx,dy);
        s.width=w*(1+sway*.09);s.height=Math.hypot(dx,dy);
        s.alpha=alpha*(.75+.25*Math.sin(t*.49+i*1.4));
      });
      floor.alpha=.08+.033*Math.sin(t*.42);
      for(const {x,y,size,i,glow,tongues} of fires) {
        const wave=.62+.18*Math.sin(t*7.7+i*2.39)+.11*Math.sin(t*12.7+i)+.09*Math.sin(t*19.3+i*5);
        glow.position.set(x,y-12*size);glow.width=174*size*(.92+wave*.16);
        glow.height=193*size*(.88+wave*.20);glow.alpha=.15+wave*.24;
        tongues.forEach((s,j)=>{
          const a=t*(9.6+j*2)+i*2.1+j*1.6;
          s.position.set(x+(j-1)*7*size+Math.sin(a*.71)*3,y+1);
          s.width=(25+j*3)*size;s.height=(47+12*j+13*Math.sin(a)+8*Math.sin(a*1.63))*size;
          s.rotation=Math.sin(a*.65)*.18;s.alpha=.23+wave*.36-j*.035;
        });
      }
      for(const {s,p,phase,n,e:[x,y,k]} of smoke) {
        const life=(t/(4.8+3*n)+p)%1;
        s.position.set(x+Math.sin(phase+t*.46)*life*25+(n-.5)*life*55,y-16-life*(65+58*n)*k);
        s.width=s.height=(15+68*life)*k;
        s.alpha=Math.sin(life*Math.PI)*(.09+n*.09);
      }
      for(const {s,p,phase,n,e:[x,y,k]} of embers) {
        const life=(t/(1.55+2.35*n)+p)%1;
        s.position.set(x+Math.sin(phase+life*3.1)*(6+life*34)*k,y-13-life*(43+n*91)*k);
        s.width=s.height=(2+3.1*n)*(1-.45*life)*k;
        s.alpha=unit(Math.sin(life*Math.PI)*(.66+.26*Math.sin(t*14+phase)));
      }
      for(const {s,p,phase,n} of dust) {
        const life=(t*.079+p)%1, lane=SUNBEAMS[Math.floor(n*SUNBEAMS.length)];
        s.position.set(lane[0]+(lane[2]-lane[0])*life+Math.sin(phase+t*.35)*22,lane[1]+(lane[3]-lane[1])*life);
        s.width=s.height=1.5+3.1*n;s.alpha=(.1+.36*n)*Math.sin(life*Math.PI);
      }
    },
  };
}

export async function makeAtmosphereRenderer(mobile) {
  const app=new Application();
  const w=mobile?640:960, h=w*SCENE_HEIGHT/SCENE_WIDTH;
  await app.init({width:w,height:h,backgroundAlpha:0,resolution:1,antialias:false,
    preference:'webgl',powerPreference:'low-power',autoStart:false,sharedTicker:false});
  app.stage.scale.set(w/SCENE_WIDTH,h/SCENE_HEIGHT);
  app.stage.eventMode='none';
  const fx=makeScene(app,mobile);
  return {
    canvas:app.canvas,
    render(t) {fx.frame(t);app.render();},
    destroy() {
      app.destroy({removeView:true},{children:true});
      for(const tex of fx.textures) tex.destroy(true);
    },
  };
}
