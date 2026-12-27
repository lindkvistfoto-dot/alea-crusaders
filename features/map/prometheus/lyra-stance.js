// Lyra 40 and the 131 preparation have different rest poses and bone
// formats. Solve in the current pose, in board metres (Y up, Z forward).
// Preserve the authored side step, ankle roll and airborne clearance.
const span=(a,b)=>Math.hypot(a[1]-b[1],a[2]-b[2]);
export function support(ground,hip,knee,ankle){
  const rise=ground.foot(ankle[0],ankle[2],0,.18,.067,.053);
  const thigh=span(hip,knee),calf=span(knee,ankle);
  const reach=Math.sqrt(Math.max(0,(thigh+calf)**2-(hip[2]-ankle[2])**2));
  return {hip,knee,ankle,thigh,calf,rise,drop:Math.min(0,ankle[1]+rise+reach-hip[1])};
}

// An X rotation about [y,z] followed by translation, expressed about
// the board origin so the two palette formats can use the same result.
function pivot(angle,[,y,z],dy,dz){
  const s=Math.sin(angle),d=1-Math.cos(angle);
  return [angle,dy+d*y+s*z,dz+d*z-s*y];
}
const tilt=(a,b)=>Math.atan2(b[2]-a[2],b[1]-a[1]);
export function bend({hip,knee,ankle,thigh,calf,rise},drop){
  const h=[0,hip[1]+drop,hip[2]],a=[0,ankle[1]+rise,ankle[2]];
  const d=span(h,a),along=(d*d+thigh*thigh-calf*calf)/(2*d);
  const out=Math.sqrt(Math.max(0,thigh*thigh-along*along));
  const y=(a[1]-h[1])/d,z=(a[2]-h[2])/d;
  const k=[0,h[1]+along*y+out*z,h[2]+along*z-out*y];
  return {
    upper:pivot(tilt(h,k)-tilt(hip,knee),hip,drop,0),
    lower:pivot(tilt(k,a)-tilt(knee,ankle),knee,k[1]-knee[1],k[2]-knee[2]),
    boot:[0,rise,0]
  };
}
