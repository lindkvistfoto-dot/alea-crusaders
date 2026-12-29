// Animate the lens itself. One frame still has one camera, shared by the
// scene, SVG, visibility mask and inverse pointer ray. Store only numbers
// and lens metadata here, never a scene, token, or animation clock.
const mix=(a,b,t)=>a+(b-a)*t;
const shortest=(a,b)=>Math.atan2(b.tx*a.tz-b.tz*a.tx,b.tz*a.tz+b.tx*a.tx);
const height=cam=>cam.ortho?cam.ch/cam.k:cam.D*cam.ch/cam.F;
const opening=cam=>cam.ortho?0:cam.ch/cam.F;

export function blend(a,b,t,arc){
  const pitch=mix(Math.atan2(a.s,a.c),Math.atan2(b.s,b.c),t);
  const yaw=Math.atan2(a.tx,a.tz)+arc*t;
  const start=height(a),end=height(b),span=start*Math.pow(end/start,t);
  // Match travel to zoom so a distant subject approaches the centre
  // monotonically rather than leaving the frame halfway to a close-up.
  const pan=Math.abs(end-start)<1e-8?t:(span-start)/(end-start);
  const cx=mix(a.cx,b.cx,pan),cy=mix(a.cy,b.cy,pan);
  const {cw,ch,r,k}=b;
  const px=b.px+(cx-b.cx)*k/r,py=b.py+(cy-b.cy)*k/r;
  // Interpolate tan(fov/2). Zero corresponds to parallel rays, so no
  // discontinuity as orthographic mode gives way to perspective. Limit
  // the virtual camera distance to protect float precision near zero.
  const slope=mix(opening(a),opening(b),t),ortho=slope===0;
  const D=ortho?b.D:Math.max(4.1,span/Math.max(.001,slope));
  const F=D*ch/span;
  const clipNear=Math.max(.12,.5*D-2*span-4);
  const near=a.near||b.near;
  return {...b,cx,cy,px,py,ortho,near,clipNear,
    face:a.face&&t<.12||b.face&&t>.88,mid:mix(a.mid,b.mid,t),
    tx:Math.sin(yaw),tz:Math.cos(yaw),s:Math.sin(pitch),c:Math.cos(pitch),
    D,F,fov:360/Math.PI*Math.atan(span/(2*D)),zoomTarget:near?undefined:b};
}

export function cameraTransition(){
  const preference=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let last,goal,from,start,duration,arc;
  function begin(lens,now,ms){
    from=last;start=now;duration=ms;arc=shortest(from,lens);
  }
  function reset(){
    last=goal=from=null;
  }
  function frame(rect,now,instant=false,glide=false){
    const lens=rect?.cam;
    if(!lens||!Number.isFinite(now)){reset();return rect;}
    const snap=instant||preference?.matches||!goal||goal.cw!==lens.cw||goal.ch!==lens.ch||
      goal.r!==lens.r;
    const zoom=goal&&(goal.k!==lens.k||goal.viewWidth!==lens.viewWidth);
    if(snap)from=null;
    else if(glide&&!lens.near&&(zoom||goal.cx!==lens.cx||goal.cy!==lens.cy)){
      begin(lens,now,1080);
    }else if(zoom)from=null;
    else if(lens.mode!==goal.mode){
      begin(lens,now,last.near||lens.near?1180:920);
    }else if(lens.near){
      // A living portrait follows the actor. Carry the initial turn through
      // the antipode instead of reversing by a full turn when facing changes.
      if(from)arc+=shortest(goal,lens);
    }else{
      const turn=Math.abs(shortest(goal,lens));
      // Large deliberate button steps glide. The continuous slider, a
      // pan, pinch or a change of viewport always takes priority.
      if(goal.cx!==lens.cx||goal.cy!==lens.cy)from=null;
      else if(Math.abs(turn-Math.PI/3)<1e-6){
        begin(lens,now,720);
      }else if(turn>1e-6)from=null;
    }
    goal=lens;
    if(!from||now-start>=duration||now<start){
      from=null;last=lens;return rect;
    }
    const p=(now-start)/duration;
    const cam=last=blend(from,lens,p*p*(3-2*p),arc);
    // The SVG already owns the destination viewBox. Animate the projected
    // scale and origin together, including the inverse ray for input.
    if(!cam.near){
      cam.shiftX=cam.cx-lens.cx;cam.shiftY=cam.cy-lens.cy;
      if(cam.ortho&&from.k!==lens.k){
        cam.groundK=lens.k;
        cam.k=cam.F/cam.D;
      }
    }
    const h=height(cam)*cam.r;
    return {...rect,cam,cx:cam.cx,cy:cam.cy,width:h*cam.cw/cam.ch,height:h};
  }
  return {frame,reset,get active(){return !!from;}};
}
