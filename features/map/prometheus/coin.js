// The rig clock advances 1.65 units per second. The last ground pose
// completes at 2.58. Leave a beat before the drop and hold on the seal.
export const DROP=2.97, IMPACT=3.96, END=5.28;
// The authored ARCANE WebP is 550 square with a 405 px wide bronze rim.
// Centre the actual rim and leave room for the fallen guard at the rim.
export const ART_WIDTH=.87*Math.sqrt(3)*550/405;
// Times in rig units relative to impact. Only the last pose persists.
export const KICK_FRAMES=[0,.055,.11,.165,.22,.33,.44];
export const OFFSET_X=3.5/550, OFFSET_Y=3/550;
const unit=x=>Math.max(0,Math.min(x,1));
const smooth=x=>unit(x)**2*(3-2*unit(x));

export function coinPose(t){
  if(t<DROP)return null;
  const a=unit((t-DROP)/(IMPACT-DROP)),h=1-a*a,dt=t-IMPACT;
  // High above the map the disc passes near the lens. Project it along
  // the screen's vertical axis and open out its face as it approaches.
  const scale=1+1.12*h*h;
  return {
    height:3.24*h,angle:-.46*h,scale,tilt:1-.37*h,
    alpha:smooth(a/.18),shadow:.12+.60*a*a*a,spread:1.55-.61*a,
    wave:1+.64*(1-(1-unit(dt/.74))**2),
    glow:dt<0?0:(1-smooth(dt/.74))*.96
  };
}
