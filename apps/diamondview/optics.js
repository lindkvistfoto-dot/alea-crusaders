import {RUBBER, SIDE} from './field.js';
import {clock} from './game.js';

const mix = (a,b,k) => a+(b-a)*k;
function ease(t,start,end) {
  const u=Math.max(0,Math.min(1,(t-start)/(end-start)));
  return u*u*(3-2*u);
}
function windowWeight(t,start,end,fade) {
  return ease(t,start,start+fade)*ease(-t,-end,-end+fade);
}

/**
 * Evaluate the lens at the same play time as the rig, even on a seek.
 * key is the resolved camera. position and ball are world positions in metres.
 * Distance to the subject approximates axial depth near the optical axis.
 * range is the half-width of the sharp plane in metres. Motion is the trail
 * in normalized screen coordinates (positive y down), scaled by playback rate.
 */
export function optics(key,t,speed,position,ball,auto) {
  const distance=(x,y,z)=>Math.hypot(position.x-x,position.y-y,position.z-z);
  const ballDepth=distance(ball.x,ball.y,ball.z);
  let focus,range;
  switch(key){
    case 'center': {
      // Start on the pitcher and land on the barrel at contact. Bound the
      // smooth pull by the real pitch so the ball stays inside the sharp band.
      // Widen just after contact to cover the rebound before the next cut.
      range=1.65+1.15*ease(t,clock.hit,clock.hit+.07);
      const pitch=distance(0,1.55,-RUBBER), plate=distance(0,1,-.48);
      focus=mix(pitch,plate,ease(t,clock.pitch,clock.hit));
      if(t>=clock.pitch && t<=clock.hit)
        focus=Math.min(ballDepth+range,Math.max(ballDepth-range,focus));
      break;
    }
    case 'second':
      // Follow pickup and feed. Hold on the pivot as the throw leaves frame.
      focus=mix(distance(0,1,-2*SIDE),ballDepth,windowWeight(t,clock.field-.75,clock.pivot,.32));
      range=2.2;
      break;
    case 'first':
      // The relay approaches nearly along the lens axis. Pull through the
      // throw all the way to the first baseman's glove.
      focus=mix(distance(SIDE-.59,1,-SIDE),ballDepth,ease(t,clock.pivot-.24,clock.pivot));
      range=1.55;
      break;
    case 'plate':
      focus=distance(0,.5,0);
      range=1.15;
      break;
    case 'home':
      focus=mix(distance(0,1,-RUBBER),ballDepth,windowWeight(t,clock.pitch-.4,clock.first+.55,.4));
      range=5;
      break;
    default: // High and orbit views need a deep field to read the diamond.
      focus=Math.max(.15,distance(0,1,-25));
      range=key==='high'?24:16;
  }
  // Shutter trails for the three directed pans in camera.js. Ease them off
  // at both ends of each move, so a cut never smears the preceding shot.
  let motionX=0,motionY=0;
  if(auto && speed>0) {
    if(key==='home' && t>5.29 && t<6.46) {
      const k=speed*windowWeight(t,5.29,6.46,.11);
      motionX=-.00115*k; motionY=-.0024*k;
    } else if(key==='second' && t>6.46 && t<8.06) {
      const k=speed*windowWeight(t,6.46,8.06,.12);
      motionX=.00095*k; motionY=-.00078*k;
    } else if(key==='first' && t>8.63 && t<9.95) {
      const k=speed*windowWeight(t,8.63,9.95,.12);
      motionX=.00135*k; motionY=.00036*k;
    }
  }
  return {focus,range,motionX,motionY};
}
