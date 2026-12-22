import {Container,Sprite,Texture} from 'pixi.js';
import {project} from './pixi-camera.js';
import {BloomEffect,FxaaEffect,SsaoEffect,DepthOfFieldEffect} from '@pixi/3d/extras';
import {lighting,emission} from './pixi-light.js';

// Same HDR passes and sampling grid as Bystrid 05. Do not rebuild passes
// per attack. Only the lens state changes when switching cameras.
export function film(view,profile){
  const full=profile.shadows==='ultra';
  const light=lighting(view,full?'film':profile.shadows?'real':'base');
  if(!profile.shadows)return light;
  const ao=new SsaoEffect({radius:.195,maxDistance:.19,intensity:.94,power:1.28,bias:.012,
    samples:full?32:12,resolution:full?1:.5,blurStep:1.3});
  const dof=full&&new DepthOfFieldEffect({focusDistance:7.8,focusRange:1.42,focusFalloff:2.6,maxBlur:9,quality:'high'});
  view.passes=[ao,...(dof?[dof]:[]),new BloomEffect({threshold:.87,intensity:.385,radius:.69,levels:5}),
    new FxaaEffect({edgeThreshold:.11,edgeSharpness:6})];
  return (now,items,rect)=>{
    const cam=rect.cam;
    ao.enabled=!!cam&&!cam.ortho;
    if(dof){
      dof.enabled=!!cam?.near;
      if(dof.enabled){
        dof.focusDistance=cam.D;
        dof.focusRange=cam.face?.65:2.1;
        dof.maxBlur=Math.max(2,Math.min(17,rect.h*.012));
      }
    }
    light(now,items,rect);
  };
}

// Pixi caches batch bind groups by texture UID for the module lifetime.
// Share two immutable 128px sources across scene restarts. Each renderer
// frees its own device textures on destroy. Neither source holds game data.
const gradients={};
function gradient(stops){
  const c=document.createElement('canvas');c.width=c.height=128;
  const g=c.getContext('2d'),v=g.createRadialGradient(64,64,0,64,64,64);
  stops.forEach((a,i)=>v.addColorStop(i/(stops.length-1),'rgba(255,255,255,'+a+')'));
  g.fillStyle=v;g.fillRect(0,0,128,128);
  return Texture.from(c);
}

// Labb 05 contact shadows below the meshes and a short spark spray in
// front of them. Both use the live camera and the confirmed contact time.
// Only two shared textures are needed regardless of the cast size.
export function stageEffects(stage,view,profile={}){
  const shade=new Container(),spill=new Container(),sparks=new Container();
  stage.addChild(shade,spill,view,sparks);
  function pool(layer,stops,mode){
    const texture=gradients[mode]??=gradient(stops);
    let used=0;
    function put(x,y,w,h,tint,alpha,rotation=0){
      if(!(alpha>=.006))return;
      const item=layer.children[used++]||layer.addChild(new Sprite(texture));
      item.anchor.set(.5);item.blendMode=mode;item.visible=true;
      item.position.set(x,y);item.width=w;item.height=h;
      item.tint=tint;item.alpha=alpha;item.rotation=rotation;
    }
    function finish(){
      for(let i=used;i<layer.children.length;i++)layer.children[i].visible=false;
      used=0;
    }
    return {put,finish};
  }
  const floor=pool(shade,[1,.75,.32,.08,0],'normal');
  const flash=pool(sparks,[1,.56,.15,.035,0],'add');
  const cinematic=profile.shadows==='ultra';
  const glow=cinematic?pool(spill,[1,.56,.15,.035,0],'add'):null;
  // Deterministic phase offsets in world space. A camera switch must never
  // reseed embers or replay an explosion.
  const noise=Float32Array.from({length:256},(_,i)=>{
    const x=Math.sin(311.17*i+5.23)*4096;
    return x-Math.floor(x);
  });
  function paint(items,rect){
    const {cam,w,h,r,cx,cy,width}=rect;
    for(const p of items){
      if(cam?.face||!p.shown)continue;
      const x=(p.x+(p.dx||0)-cx)/r,z=(p.y+(p.dy||0)-cy)/r;
      const unit=cam?.ortho?h*cam.k/cam.ch:cam?
        h*cam.F/cam.ch/(cam.D+cam.mid*cam.s-(x*cam.tx+z*cam.tz)*cam.c):w*r/width;
      if(!(unit>0))continue;
      function screen(x,y,z){
        if(!cam)return [w/2+x*unit,h/2+(.984807753*z-.173648178*y)*unit];
        const [u,v]=project(cam,x,y,z);
        return [w*u/cam.cw,h*v/cam.ch];
      }
      function at(dx,y,dz){
        if(!cam)return [w/2+(x+dx)*unit,h/2+(z+dz-.173648*y)*unit];
        const [u,v]=project(cam,x+dx,y,z+dz);
        return [w*u/cam.cw,h*v/cam.ch];
      }
      const size=unit*(p.scale||1)*(p.model==='grave'?1.5:1);
      const alpha=p.model==='fire'?.22:p.visual?.dataset?.icarus==='air'?0:.83;
      floor.put(...at(0,0,0),size*1.73,size*(cam?.s||.985)*1.18,0x03050a,alpha);
      const source=cinematic&&emission(p,rect);
      if(source){
        const hot=!!p.marker.fire,k=p.scale||1,time=(hot?p.marker.fire.time:p.data.t)||0;
        const strength=Math.min(1,source.power/(hot?3:1.4));
        const [u,v]=screen(source.x,0,source.z);
        // Keep the flame bed and palm spill beneath the bodies.
        const span=unit*k*(hot?2.45:1.34);
        glow.put(u,v,span,span*(cam?.s||.985),source.color,strength*(hot?.41:.21));
        // Rising embers and converging magic motes, sourced from this pose.
        for(let i=0;i<(hot?89:48);i++){
          const age=(time*(2+i%4)/3+noise[i])%1;
          const spin=noise[i+90]*6.283185+age*2.9;
          const radius=k*(hot?.24+.37*noise[i+153]+age*.083:.33*(1-age));
          const [sx,sy]=screen(source.x+Math.cos(spin)*radius,
            source.y+(hot?k*(age*2.17-.84):.48*(age-1)),source.z+Math.sin(spin)*radius);
          const power=Math.sin(age*Math.PI)*strength;
          const color=hot?(i%3===0?0xffdd94:i%3===1?0xff8127:0xff4309):source.color;
          const length=Math.max(1,unit*k*(.017+.049*noise[i+24]));
          flash.put(sx,sy,length,Math.max(1,length*(hot?.37:1)),color,power,-1.34+.5*Math.cos(spin*2+age));
          if(i%3===0)flash.put(sx,sy,.11*unit*k,.11*unit*k,color,.34*power);
        }
      }
      const t=p.t-p.beat;
      if(!p.target||p.kind==='miss'||!(t>=0&&t<.41))continue;
      const contact=p.contact;
      const [u,v]=contact?screen(contact.x,contact.y,contact.z):
        at(.42*Math.sin(p.angle),1.25,.42*Math.cos(p.angle));
      const a=1-t/.41,color=p.kind==='parry'?0xffd798:0xffae50;
      flash.put(u,v,1.14*unit,1.14*unit,color,.7*a**3);
      flash.put(u,v,.43*unit,.43*unit,0xfffcdd,a**6);
      for(let i=0;i<32;i++){
        const angle=i*2.399963,reach=unit*t*(.6+(17*i%31)/15);
        const length=unit*(.057+.185*a);
        flash.put(u+reach*Math.cos(angle),v+reach*Math.sin(angle)+unit*2.35*t*t,
          length,.19*length,color,a,angle);
      }
    }
    floor.finish();glow?.finish();flash.finish();
  }
  return paint;
}
