import {Point,UniformGroup} from 'pixi.js';
import {PostEffect} from '@pixi/3d';
import {optics} from './optics.js';

export const profiles=['broadcast','cinematic','replay','compare'];
export function selectProfile(name) {
  return profiles.includes(name)?name:'broadcast';
}
export const columnsFor=name=>name==='compare'?3:1;

// The camera sees one panel. The shared colour and depth buffers span the
// output, providing horizontal supersampling in the three-up view. Neither
// the number of scene draws nor the shader program changes with the profile.
export function sizePicture(view,width,height,name){
  const count=columnsFor(name);
  view.setSize(width/count,height);
  view.scale.x=count;
}

const vector=()=>({value:new Float32Array(4),type:'vec4<f32>'});
export class CameraPrint extends PostEffect {
  constructor(){
    // Work on encoded colour so the fallback needs no float render target.
    super({stage:'afterToneMapping'});
    this.fragment=fragment;
    this.point=new Point();
    this.uniforms=new UniformGroup({uProfile:vector(),uOptics:vector(),uBall:vector(),uTele:{value:0,type:'f32'}});
  }
  frame(view,name,key,time,speed,ball,auto){
    const lens=optics(key,time,speed,view.camera.position,ball.position,auto);
    const {uProfile:p,uOptics:o,uBall:b}=this.uniforms.uniforms;
    p[0]=profiles.indexOf(name);
    p[1]=columnsFor(name);
    p[2]=Math.floor(time*60+.0001);
    // Keep an aerial establishing shot legible even with the cinema lens.
    p[3]=key==='high'||key==='free' ? .18 : key==='home' ? .47 : key==='plate' ? .75 : 1;
    o[0]=lens.focus; o[1]=lens.range; o[2]=lens.motionX; o[3]=lens.motionY;
    const point=ball.visible && view.worldToScreen(ball.position,this.point);
    b[0]=point?point.x/(view.width*p[1]):-2;
    b[1]=point?point.y/view.height:-2;
    b[2]=view.width/view.height;
    b[3]=Math.max(.006,4/view.height);
    this.uniforms.uniforms.uTele=key==='center'?1:0;
    this.uniforms.update();
  }
}

// The same 16-point spiral for both renderers. Only defocused pixels pay
// for the disc gather. Reject samples across depth discontinuities so that
// a distant stand cannot bleed into a player's outline.
const fragment={
gl:`
vec3 dvGrade(vec3 c, float mode, vec2 at, vec2 pixels) {
  float y=dot(c,vec3(.2126,.7152,.0722));
  float r=dot(at-.5,at-.5);
  if(mode<.5) {
    return mix(vec3(y),c,1.055)*1.025-.01;
  }
  if(mode<1.5) {
    vec3 film=mix(vec3(y),c,.91);
    film+=.26*film*(1.-film)*(2.*film-1.);
    film=film*vec3(1.125,1.012,.875)+vec3(.007,.012,.026);
    film-=.55*max(film-.82,vec3(0.));
    float grain=fract(52.982*fract(dot(pixels+uProfile.z,vec2(.06711,.00584))))-.5;
    return film*(1.-.33*r)+grain*.019;
  }
  vec3 replay=mix(vec3(y),c,1.075);
  replay=(replay-.42)*1.115+.42;
  return replay*vec3(.93,1.012,1.09)+vec3(.003,.008,.016);
}
vec4 effect(vec2 uv) {
  float count=uProfile.y;
  float mode=count>1.?min(2.,floor(uv.x*count)):uProfile.x;
  vec2 p=vec2(fract(uv.x*count),uv.y);
  vec2 stepUV=vec2(1./uBall.z,1.);
  float flip=-sign(projectionScale().y);
  vec2 at=vec2(p.x,.5+flip*(p.y-.5));
  vec3 c=sampleColor(p).rgb;
  if(count>1.) {
    vec2 h=vec2(inputTexel().x,0.);
    c=(c+sampleColor(p-h).rgb+sampleColor(p+h).rgb)/3.;
  }
  if(mode>.5) {
    float z=linearDepth(sampleDepth(p));
    float range=uOptics.y;
    bool cine=mode<1.5;
    float falloff=max(1.,range*3.);
    float blur=smoothstep(range,range+falloff,abs(z-uOptics.x))*uProfile.w;
    float mask=smoothstep(uBall.w,2.*uBall.w,length((at-uBall.xy)/stepUV));
    float radius=blur*mask*(cine?.0076:.0026);
    vec2 trail=uOptics.zw*vec2(1.,flip)*mask*(cine?1.:.34);
    if(radius>viewTexel().y*.38) {
      vec3 sum=c;
      float weight=1.;
      // Vary the aperture orientation per pixel, stable on repeated frames.
      float angle=6.283185*fract(52.982*fract(dot(floor(at/viewTexel()),vec2(.06711,.00584))));
      vec2 ray=vec2(cos(angle),sin(angle));
      for(int i=0;i<16;i++){
        float f=(float(i)+.5)/16.;
        vec2 tap=p+ray*sqrt(f)*stepUV*radius+trail*(2.*f-1.);
        float other=linearDepth(sampleDepth(tap));
        float w=1.-smoothstep(.06*z+.02,.18*z+.06,abs(other-z));
        // Through the long centre-field lens a blurred bat can be many
        // metres in front of an equally blurred board. Blend that silhouette
        // only if both samples are well beyond the same side of the focal band.
        if(uTele>.5){
          float side=sign(z-uOptics.x)*(other-uOptics.x);
          w=max(w,blur*smoothstep(range,range+falloff,side));
        }
        sum+=sampleColor(tap).rgb*w;
        weight+=w;
        ray=vec2(-.73737*ray.x-.67549*ray.y,.67549*ray.x-.73737*ray.y);
      }
      c=sum/weight;
    } else if(dot(trail,trail)>0.00000001) {
      c=.5*c+.25*(sampleColor(p+trail).rgb+sampleColor(p-trail).rgb);
    }
    vec2 d=stepUV*max(.002,viewTexel().y);
    vec3 local=.25*(sampleColor(p+d).rgb+sampleColor(p-d).rgb+
      sampleColor(p+vec2(d.x,-d.y)).rgb+sampleColor(p+vec2(-d.x,d.y)).rgb);
    if(cine) c+=.16*max(local-.73,vec3(0.));
    else c+=.24*(1.-blur)*clamp(c-local,vec3(-.14),vec3(.14));
  }
  return vec4(clamp(dvGrade(c,mode,at,floor(uv/viewTexel())),0.,1.),1.);
}
`,
gpu:`
fn dvGrade(c:vec3f, mode:f32, at:vec2f, pixels:vec2f) -> vec3f {
  let y=dot(c,vec3f(.2126,.7152,.0722));
  let r=dot(at-.5,at-.5);
  if(mode<.5) {
    return mix(vec3f(y),c,1.055)*1.025-.01;
  }
  if(mode<1.5) {
    var film=mix(vec3f(y),c,.91);
    film+=.26*film*(1.-film)*(2.*film-1.);
    film=film*vec3f(1.125,1.012,.875)+vec3f(.007,.012,.026);
    film-=.55*max(film-.82,vec3f(0.));
    let grain=fract(52.982*fract(dot(pixels+fx.uProfile.z,vec2f(.06711,.00584))))-.5;
    return film*(1.-.33*r)+grain*.019;
  }
  var replay=mix(vec3f(y),c,1.075);
  replay=(replay-.42)*1.115+.42;
  return replay*vec3f(.93,1.012,1.09)+vec3f(.003,.008,.016);
}
fn effect(uv:vec2f) -> vec4f {
  let count=fx.uProfile.y;
  let mode=select(fx.uProfile.x,min(2.,floor(uv.x*count)),count>1.);
  let p=vec2f(fract(uv.x*count),uv.y);
  let stepUV=vec2f(1./fx.uBall.z,1.);
  let flip=-sign(projectionScale().y);
  let at=vec2f(p.x,.5+flip*(p.y-.5));
  var c=sampleColor(p).rgb;
  if(count>1.) {
    let h=vec2f(inputTexel().x,0.);
    c=(c+sampleColor(p-h).rgb+sampleColor(p+h).rgb)/3.;
  }
  if(mode>.5) {
    let z=linearDepth(sampleDepth(p));
    let range=fx.uOptics.y;
    let cine=mode<1.5;
    let falloff=max(1.,range*3.);
    let blur=smoothstep(range,range+falloff,abs(z-fx.uOptics.x))*fx.uProfile.w;
    let mask=smoothstep(fx.uBall.w,2.*fx.uBall.w,length((at-fx.uBall.xy)/stepUV));
    let radius=blur*mask*select(.0026,.0076,cine);
    let trail=fx.uOptics.zw*vec2f(1.,flip)*mask*select(.34,1.,cine);
    if(radius>viewTexel().y*.38) {
      var sum=c;
      var weight=1.;
      let angle=6.283185*fract(52.982*fract(dot(floor(at/viewTexel()),vec2f(.06711,.00584))));
      var ray=vec2f(cos(angle),sin(angle));
      for(var i=0;i<16;i++){
        let f=(f32(i)+.5)/16.;
        let tap=p+ray*sqrt(f)*stepUV*radius+trail*(2.*f-1.);
        let other=linearDepth(sampleDepth(tap));
        var w=1.-smoothstep(.06*z+.02,.18*z+.06,abs(other-z));
        if(fx.uTele>.5){
          let side=sign(z-fx.uOptics.x)*(other-fx.uOptics.x);
          w=max(w,blur*smoothstep(range,range+falloff,side));
        }
        sum+=sampleColor(tap).rgb*w;
        weight+=w;
        ray=vec2f(-.73737*ray.x-.67549*ray.y,.67549*ray.x-.73737*ray.y);
      }
      c=sum/weight;
    } else if(dot(trail,trail)>0.00000001) {
      c=.5*c+.25*(sampleColor(p+trail).rgb+sampleColor(p-trail).rgb);
    }
    let d=stepUV*max(.002,viewTexel().y);
    let local=.25*(sampleColor(p+d).rgb+sampleColor(p-d).rgb+
      sampleColor(p+vec2f(d.x,-d.y)).rgb+sampleColor(p+vec2f(-d.x,d.y)).rgb);
    if(cine) {c+=.16*max(local-.73,vec3f(0.));}
    else {c+=.24*(1.-blur)*clamp(c-local,vec3f(-.14),vec3f(.14));}
  }
  return vec4f(clamp(dvGrade(c,mode,at,floor(uv/viewTexel())),vec3f(0.),vec3f(1.)),1.);
}
`,
};
