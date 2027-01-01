// Camera 2 owns its lens, never the pose or the clock. Positions are in
// board units, heights in hex radii and contact times in rig units.
import {DROP,IMPACT,END} from './coin.js';
import {directLens,coinRecoil} from './second-direction.js';

export const subjectHeights={evalin:1.22,astrid:1.95,guard:1.95,lyra:1.95,grave:3.3,fire:3.1};
const height=p=>(subjectHeights[p.model]||1.95)*(p.scale||1);
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const mix=(a,b,t)=>a+(b-a)*t;
const shortest=a=>Math.atan2(Math.sin(a),Math.cos(a));
const portraitYaw=a=>(a.angle||0)+.29;
// The asymptotic turn ends within a hundredth of a degree. Snap the
// remaining fraction so an idle frame never finishes a visible rotation.
const aligned=.0001;

export function secondLens(){
  let subject,partner,last,yaw,wide;
  function reset(){
    subject=partner=last=yaw=wide=undefined;
  }
  // Read before scheduling. Only the single-subject lens interpolates
  // after a walk. A change of cast is a cut, never a delayed transition.
  function settling([a,b]){
    return !b&&subject===a.id&&partner==null&&last!=null&&
      (wide>0||Math.abs(shortest(portraitYaw(a)-yaw))>aligned);
  }
  function frame(rect,actors,cue,now,inspect,reduced,shot){
    const [a,b]=actors;
    const cam=rect.cam;
    const {cw,ch,r}=cam;
    const target=b?.target?b:a.target?a:null;
    const time=target?.t??cue?.t;
    const down=!inspect&&!reduced&&target?.kind==='down'&&Number.isFinite(time);
    const elapsed=now-last;
    const cut=subject!==a.id||partner!==b?.id||!(elapsed>=0&&elapsed<350);
    subject=a.id;partner=b?.id;last=now;
    let span,heading,horizon=.3;
    if(b){
      // Use the two feet as stable framing anchors. Weapon recoil and
      // shield offsets belong to the models, not the camera track.
      const distance=Math.hypot(b.x-a.x,b.y-a.y)/r;
      const top=Math.max(height(a)+(a.lift||0),height(b)+(b.lift||0));
      const t=time-(target?.beat??cue?.beat);
      let push=0,fall=0,bias=0;
      if(!reduced&&t>=0){
        // Wait for the authored beat. A parry favours the space between
        // both weapons. Stay on a knockout longer as the defender falls.
        if(target?.kind==='parry')push=smooth(t/.18)*(1-smooth((t-.23)/.55))*.7;
        if(target?.kind==='hit'||target?.kind==='down'){
          push=smooth(t/.29)*(1-smooth((t-.43)/.75));
          if(down)fall=smooth((t-.3)/1.1);
          bias=(target===b?1:-1)*Math.min(.065,.13/Math.max(1,distance))*(push+fall);
        }
      }
      cam.cx+=(b.x-a.x)*bias;cam.cy+=(b.y-a.y)*bias;
      const zone=target?.cameraZone;
      const aim=zone==='head' ? .04 : zone==='left_leg'||zone==='right_leg' ? -.04 : 0;
      cam.mid=top*(.514-.044*fall+aim*push);
      // A low reverse angle shows both profiles and the setting. Limit
      // the offset on long casts so neither end grows out of frame.
      heading=Math.atan2(cam.tx,cam.tz)+(.12-.15*push-.23*fall)*Math.min(1,2.1/Math.max(1,distance));
      horizon-=.095*fall;
      const width=distance+Math.max(1.7,top*.75);
      span=Math.max(top*(1.46-.14*push),width*ch/cw);
      // Open the frame for the plume, returning to the same framing
      // before a defeated companion hands off to the token.
      if(target?.model==='fire'&&target.impact&&!reduced&&!inspect&&t>=0){
        const end=target.impact.lethal?.48:.86;
        const flare=smooth(t/.17)*smooth((end-t)/(end-.19));
        span*=1+.105*target.impact.power*flare;
      }
      wide=1;
    }else{
      const moving=a.travel||a.cue?.travel||a.data?.walk||a.moving&&a.visual?.dataset?.icarus!=='air';
      const goal=inspect||moving||a.active||down?1:0;
      // Track the actual board position, smoothing only the angle and
      // lens. A hex corner must not introduce a second movement path.
      if(cut||reduced||inspect)wide=goal;
      else wide=Math.max(0,Math.min(1,wide+(goal?elapsed/170:-elapsed/270)));
      const full=smooth(wide),top=height(a);
      cam.face=full===0;
      const lift=a.lift||0;
      let mid=a.model==='fire'?top*.56+lift:cam.mid;
      let portrait=a.model==='fire'?top*.71:ch*cam.D/cam.F*1.17;
      // A closer companion portrait. Lyra has room above her head,
      // Evalin below the beak. Preserve the staff grip, feather crest
      // and the narrow-window width fit. Leave action framing alone.
      if((a.model==='lyra'||a.model==='evalin')&&!inspect&&!a.data?.failure){
        const tight=Math.min(portrait,Math.max(ch*cam.D/cam.F*1.10,1.22*ch/cw));
        mid+=(portrait-tight)*(a.model==='lyra'?-.4:.5);
        portrait=tight;
      }
      cam.mid=mix(mid,top*.5+lift,full);
      span=mix(portrait,Math.max(top*1.31,2.4*ch/cw),full);
      heading=inspect?(a.angle||0)+.19:portraitYaw(a)+.37*full;
      if(a.data?.failure&&!inspect&&!reduced){
        // Keep the hand, floor and falling embers in the same take.
        const {t,kind}=a.data.failure;
        const focus=smooth((t+.26)/.29)*smooth((1.24-t)/.41);
        const room=kind==='orb'?2.78:3.04;
        span=mix(span,Math.max(room,room*ch/cw),focus);
        const ahead=focus*(kind==='wall'?.39:kind==='spirit'?.3:.12)*r;
        cam.cx+=ahead*Math.sin(a.angle||0);cam.cy+=ahead*Math.cos(a.angle||0);
        cam.mid=mix(cam.mid,.98+lift,focus);
        heading+=focus*(kind==='wall'?-.31:.27);
        cam.face=false;
      }
      if(reduced&&!cut&&moving)heading=yaw;
    }
    // Smooth only within one shot, never across a change of subjects.
    if(cut||reduced||inspect||b)yaw=heading;
    else{
      const turn=shortest(heading-yaw)*(1-Math.exp(-elapsed/82));
      const limit=.0045*elapsed;
      yaw+=Math.max(-limit,Math.min(limit,turn));
      if(Math.abs(shortest(heading-yaw))<=aligned)yaw=heading;
    }
    let pitch=Math.atan((.5-horizon)*span/cam.D);
    let shotYaw=yaw;
    if(shot&&!inspect&&!reduced){
      const base={yaw,span,pitch};
      directLens(shot,cam,actors,base);
      shotYaw=base.yaw;span=base.span;pitch=base.pitch;
      if(base.blade)rect.blade=base.blade;
      rect.shot=shot.phase;
    }
    if(down&&rect.coin&&time>=DROP){
      // ARCACE CINEMA. Cut on the first frame of the drop, after the
      // guard has fallen. Never race across a ranged duel to get there.
      // Keep the attacker on the same side of the screen and arc inward
      // as the disc descends. Only the rig clock advances the shot.
      const flight=IMPACT-DROP;
      const arc=smooth((time-DROP)/flight);
      const descend=smooth((time-DROP-.18*flight)/(.82*flight));
      const settle=smooth((time-IMPACT)/(END-IMPACT));
      const landing=Math.max(2.1,2.1*ch/cw)+.65*(1-settle);
      const axis=b?Math.atan2(cam.tx,cam.tz):heading;
      shotYaw=axis+(target===a?-1:1)*(.51-.28*arc);
      cam.cx=target.x;cam.cy=target.y;
      cam.mid=1.93*(1-descend**1.5)+(shot?coinRecoil(time):0);
      cam.D=9-1.2*arc-1.3*settle;
      pitch=.27+.66*descend;
      span=mix(4.8,landing,descend);
    }
    cam.tx=Math.sin(shotYaw);cam.tz=Math.cos(shotYaw);
    // Lead a carried spear across the image plane. The walking envelope
    // is in rig metres (shoulder offset and reach), independent of stride
    // oscillations. Keep the same angular size and the same floor line.
    if(!b&&!inspect&&!shot&&!down&&a.model==='evalin'&&a.data?.armed&&a.gait?.carry>0){
      const turn=shotYaw-(a.angle||0),hand=a.data.mirror?.20:-.20;
      const lead=.32*(hand*Math.cos(turn)-1.32*Math.sin(turn))*a.gait.carry*r;
      cam.cx+=lead*cam.tz;
      cam.cy-=lead*cam.tx;
    }
    cam.s=Math.sin(pitch);cam.c=Math.cos(pitch);
    cam.F=cam.D*ch/span;
    cam.fov=360/Math.PI*Math.atan(span/(2*cam.D));
    // Keep projection, floor and particle origins on the same lens.
    cam.px+=(cam.cx-rect.cx)*cam.k/r;cam.py+=(cam.cy-rect.cy)*cam.k/r;
    rect.cx=cam.cx;rect.cy=cam.cy;
    rect.height=r*span;rect.width=rect.height*cw/ch;
    return rect;
  }
  return {frame,settling,reset};
}
