import {castParticles} from './fire-cast.js';
import {burst} from './fire-impact.js';
import {mobileBoard} from './quality.js';
import {tileSource} from './tile-source.js';
import {Container,Sprite,Texture} from 'pixi.js';
import {pulse,waveEnd,impactRings} from '../hex-presentation.js';
import {IMPACT} from './coin.js';
import {SPEED} from './life.js';
import {project} from './pixi-camera.js';
import {BloomEffect,FxaaEffect,SsaoEffect,DepthOfFieldEffect} from '@pixi/3d/extras';
import {OrthoOcclusion} from './ortho-occlusion.js';
import {HdrGuard,mobileHDR} from './hdr-guard.js';
import {lighting,emission} from './pixi-light.js';
import {hitCaption} from './second-hit-caption.js';

// Same HDR passes and sampling grid as Bystrid 05. Do not rebuild passes
// per attack. Only the lens state changes when switching cameras.
export function film(view,profile,diagnostic){
  // PROTEUS 133 keeps the sun and emissive light, using the Realism
  // occlusion budget without a second 4096² shadow map for a held spell.
  const full=profile.shadows==='ultra'&&(!profile.board151||profile.camera2);
  const light=diagnostic==='noLighting'?()=>{}:lighting(view,full?'film':profile.shadows?'real':'base',profile,diagnostic);
  if(!profile.shadows)return light;
  if(diagnostic==='noEffects'){
    view.passes=(profile.hdrGuard??mobileHDR())?[new HdrGuard()]:[];
    return light;
  }
  const ao=new SsaoEffect({radius:.195,maxDistance:.19,intensity:.94,power:1.28,bias:.012,
    samples:full?32:12,resolution:full?1:.5,blurStep:1.3});
  const guard=(profile.hdrGuard??mobileHDR())&&new HdrGuard();
  const fused=!!guard&&mobileBoard(profile);
  const mapAO=!profile.camera2&&new OrthoOcclusion(full,fused);
  // Both close-ups use the existing light depth pass, even with MAX heroes.
  const dof=(full||profile.camera2)&&new DepthOfFieldEffect({focusDistance:7.8,focusRange:1.42,
    focusFalloff:2.6,maxBlur:9,quality:full&&!profile.camera2?'high':'low'});
  view.passes=[ao,...(dof?[dof]:[]),...(mapAO?[mapAO]:[]),
    ...(guard?[guard]:[]),
    new BloomEffect({threshold:.87,intensity:.385,radius:.69,levels:5}),
    new FxaaEffect({edgeThreshold:.11,edgeSharpness:6})];
  return (now,items,rect,sample,surface,figureActor)=>{
    const cam=rect.cam;
    ao.enabled=!!cam&&!cam.ortho;
    // createScene also uses an orthographic camera for an unframed board.
    if(mapAO){
      mapAO.enabled=!ao.enabled;
      // The map checks HDR inside its occlusion pass. Perspective lenses
      // still need the standalone check after SSAO and depth of field.
      if(fused)guard.enabled=ao.enabled;
    }
    if(dof){
      dof.enabled=!!cam?.near&&(!profile.camera2||
        !!rect.supportFocus&&(!!rect.roomBounds||items.length>rect.principals));
      if(dof.enabled){
        dof.focusDistance=rect.focusDistance??cam.D;
        dof.focusRange=rect.supportFocus||(cam.face?.65:2.1);
        dof.maxBlur=Math.max(2,Math.min(17,(sample?.raster?.[1]??rect.h)*(profile.camera2?.008:.012)));
      }
    }
    light(now,items,rect,sample,surface,figureActor);
  };
}

// Pixi caches batch bind groups by texture UID for the module lifetime.
// Share two immutable 128px sources across scene restarts. Each renderer
// frees its own device textures on destroy. Neither source holds game data.
const gradients={};
function gradient(stops){
  const c=document.createElement('canvas');c.width=c.height=128;
  const g=c.getContext('2d',{willReadFrequently:true}),v=g.createRadialGradient(64,64,0,64,64,64);
  stops.forEach((a,i)=>v.addColorStop(i/(stops.length-1),'rgba(255,255,255,'+a+')'));
  g.fillStyle=v;g.fillRect(0,0,128,128);
  if(!g.getImageData)return Texture.from(c);
  return new Texture({source:tileSource(c,'PROMETHEUS · glow')});
}

// The floor below the close-up uses the board's pulse timing, not a
// new emitter. Project only the hex edges which enter this lens.
const rings=impactRings([{q:0,r:0}],2);
const corners=Array.from({length:6},(_,i)=>[Math.sin(i*Math.PI/3)*.96,Math.cos(i*Math.PI/3)*.96]);
function bronze({cam,w,h,r,cx,cy,coin},floor,glow){
  const {pose}=coin;
  const x=(coin.x-cx)/r,z=(coin.y-cy)/r;
  const scale=h/cam.ch;
  const unit=scale*cam.F/(cam.D+cam.mid*cam.s-(x*cam.tx+z*cam.tz)*cam.c);
  const [u,v]=project(cam,x,0,z);
  floor.put(u*scale,v*scale,2.4*unit,2.4*unit*cam.s,0x130c06,pose.shadow);
  const ms=(coin.t-IMPACT)*1000/SPEED;
  if(ms<0||ms>=waveEnd||coin.glow===0)return;
  for(let i=0;i<rings.length;i++){
    const power=pulse(i,ms,coin.glow);
    if(power<.008)continue;
    if(!i)glow.put(u*scale,v*scale,3.8*unit,3.8*unit*cam.s,0xff9834,power);
    for(const cell of rings[i]){
      const a=x+(cell.q+cell.r/2)*Math.sqrt(3),b=z+1.5*cell.r;
      let [px,py]=project(cam,a+corners[5][0],0,b+corners[5][1]);
      for(const [dx,dz] of corners){
        const [qx,qy]=project(cam,a+dx,0,b+dz);
        const mx=(px+qx)*scale*.5,my=(py+qy)*scale*.5;
        if(mx>-unit&&mx<w+unit&&my>-unit&&my<h+unit){
          const angle=Math.atan2(qy-py,qx-px),width=Math.hypot(qx-px,qy-py)*scale;
          glow.put(mx,my,width*1.7,unit*.11,0xff922c,power,angle);
          glow.put(mx,my,width*1.6,Math.max(3,unit*.032),0xffda83,power,angle);
        }
        px=qx;py=qy;
      }
    }
  }
}

// Labb 05 contact shadows below the meshes and a short spark spray in
// front of them. Both use the live camera and the confirmed contact time.
// Only two shared textures are needed regardless of the cast size.
export function stageEffects(stage,view,profile={},renderer){
  const shade=new Container(),spill=new Container(),sparks=new Container();
  stage.addChild(shade,spill,view,sparks);
  const caption=profile.camera2&&hitCaption(stage);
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
  const fragments=new Container();
  stage.addChild(fragments);
  const debris=pool(fragments,[1,.75,.32,.08,0],'normal');
  const flash=pool(sparks,[1,.56,.15,.035,0],'add');
  if(renderer?.gpu?.device){
    for(const texture of [gradients.normal,gradients.add]){
      try{renderer.texture.initSource(texture.source);}catch{/* Deferred to Pixi on first use. */}
    }
  }
  const cinematic=profile.shadows==='ultra'||profile.camera2;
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
      // At eye level the plane is almost edge-on. Keep a second narrow
      // contact core at the feet and let it go as the actor lifts off.
      if(profile.camera2){
        const grounded=alpha*Math.max(0,1-(p.lift||0)*2);
        const flat=Math.max(.083,cam.s);
        floor.put(...at(0,p.terrainY||0,0),size*1.75,size*flat*1.17,0x110e11,grounded*.84);
        floor.put(...at(0,p.terrainY||0,0),size*.88,size*flat*.68,0x05050a,grounded*.82);
      }else floor.put(...at(0,p.terrainY||0,0),size*1.73,size*(cam?.s||.985)*1.18,0x03050a,alpha);
      if(p.data?.failure&&!p.background){
        castParticles(p,screen,unit,flash,debris,x,cam?z:z/.984807753);
      }
      const source=cinematic&&emission(p,rect);
      if(source){
        const hot=!!p.marker.fire,k=p.scale||1,time=(hot?p.marker.fire.time:p.data.t)||0;
        const strength=Math.min(1,source.power/(hot?3:1.4));
        const [u,v]=screen(source.x,p.terrainY||0,source.z);
        // Keep the flame bed and palm spill beneath the bodies.
        const span=unit*k*(hot?2.45:1.34);
        glow.put(u,v,span,span*(cam?.s||.985),source.color,strength*(hot?.41:.21));
        // Rising embers and converging magic motes, sourced from this pose.
        const embers=p.marker.preparation||p.data?.failure?0:profile.camera2?(rect.cameraStill?0:hot?18:10):hot?89:48;
        for(let i=0;i<embers;i++){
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
      if(p.impact&&p.target&&!p.background&&p.model==='fire'){
        burst(p,screen,size,flash);
        continue;
      }
      const t=p.t-p.beat;
      if(p.model==='guard'&&p.contact&&p.target&&!p.background&&p.impact?.power>.2&&t>=0&&t<.41){
        const {x,y,z}=p.contact;
        for(let i=0;i<7;i++){
          const a=i*2.4,r=t*p.impact.power;
          const [sx,sy]=screen(x+r*Math.sin(a),y+t*(.9+.7*Math.sin(3*a)-3.4*t),z+r*Math.cos(a));
          debris.put(sx,sy,.074*unit,.029*unit,i%2?0x997857:0xffedc4,1-(t/.41)**2,a+t*18);
        }
      }
      if(!p.target||p.background||p.kind==='miss'||!(t>=0&&t<.41))continue;
      const contact=p.contact;
      const [u,v]=contact?screen(contact.x,contact.y,contact.z):
        at(.42*Math.sin(p.angle),1.25+(p.terrainY||0),.42*Math.cos(p.angle));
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
    if(profile.camera2&&rect.projectile){
      const {point,tail,scale}=rect.projectile;
      const [x,y]=project(cam,...point),[tx,ty]=project(cam,...tail);
      const size=scale*h*cam.F/(cam.ch*cam.D);
      for(let i=5;i>=0;i--){
        const k=i/5,px=(x+(tx-x)*k)*w/cam.cw,py=(y+(ty-y)*k)*h/cam.ch;
        const span=size*(1-.76*k);
        flash.put(px,py,span,span,0xff530c,.61-.34*k);
        flash.put(px,py,span*.42,span*.42,0xffd758,.85-.57*k);
      }
      flash.put(x*w/cam.cw,y*h/cam.ch,size*.24,size*.24,0xfff6d5,.98);
    }
    if(profile.camera2&&rect.coin?.pose)bronze(rect,floor,glow);
    if(rect.wound&&items[1]?.contact?.zone===rect.wound.key){
      // One short amber pulse from the live joint, with the same sprite
      // pool as the blade contact. No second weapon impact or sound cue.
      const {x,y,z}=items[1].contact;
      const [px,py]=project(cam,x,y,z),u=px*w/cam.cw,v=py*h/cam.ch;
      const t=rect.wound.progress;
      const burst=Math.max(0,1-Math.abs(t-.22)/.17)**2;
      flash.put(u,v,.66*h,.66*h,0xff7320,.32*burst);
      flash.put(u,v,.23*h,.23*h,0xffde81,.66*burst);
      for(let i=0;i<26;i++){
        const dt=t-.16-.13*noise[i],life=dt/(.22+noise[i+60]*.31);
        if(!(life>=0&&life<1))continue;
        const angle=i*2.399963,reach=h*(.04+dt*(.29+noise[i+28]*.66));
        const glow=1-life;
        flash.put(u+Math.cos(angle)*reach,v+Math.sin(angle)*reach-h*dt*.16,
          h*(.033*glow+.008),h*.008,i%3?0xffbe53:0xfff0a3,glow,angle);
      }
    }
    if(caption)caption(rect);
    debris.finish();floor.finish();glow?.finish();flash.finish();
  }
  return paint;
}
