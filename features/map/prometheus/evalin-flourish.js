// Evalin's challenge. Local axes match the 42 rig (+Y forward, Z up).
// Distances in metres, rotation in radians. All channels are functions of
// the same absolute clock, including the regrips, so seeking needs no history.
export const spearFlourishDuration=3.6;
const {sin,cos,PI,exp}=Math;
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>clamp(t)**2*(3-2*clamp(t));
const mix=(a,b,t)=>a+(b-a)*t;
const blend=(a,b,t)=>a.map((v,k)=>mix(v,b[k],t));
const unit=p=>{const n=Math.hypot(...p);return p.map(x=>x/n);};

// Angular speed rises from the off-side draw, peaks on the second turn,
// then decelerates into a double catch. Hermite endpoints in half-turns.
const beats=[
  [0,-.058,0],[.38,-.29,0],[.86,.5,2.50],[1.21,1.5,3.2],
  [1.50,2.5,3.65],[1.76,3.5,3.8],[2.05,4.5,3.13],[2.40,5.5,2.65],[2.86,6.5,0]
];
function phase(t){
  for(let i=1;i<beats.length;i++){
    const [b,q,v]=beats[i];
    if(t>b)continue;
    const [a,p,u]=beats[i-1],s=(t-a)/(b-a);
    return PI*(mix(p,q,ease(s))+(b-a)*s*(1-s)*((1-s)*u-s*v));
  }
  return PI*6.5;
}

export function spearFlourish(time){
  const t=Number.isFinite(time)?Math.max(0,Math.min(spearFlourishDuration,time)):0;
  const ramp=(a,b)=>ease((t-a)/(b-a));
  const draw=ramp(.05,.4)-ramp(.4,.78),wheel=ramp(.36,.8)-ramp(2.48,2.86);
  const tilt=ramp(.35,.8)-ramp(.84,1.32);
  const set=ramp(2.76,3.12);
  const step=ramp(2.65,3.03),sink=ramp(2.87,3.075)-ramp(3.075,3.36);
  const brace=ramp(.23,.48),load=ramp(.26,.64);
  const shock=delay=>{
    const dt=t-3.015-delay;
    return dt<0?0:sin(24*dt)*exp(-9*dt);
  };
  const theta=phase(t),c=cos(theta),s=sin(theta);
  const sweep=wheel*cos(phase(t+.066)),sway=wheel*cos(phase(t-.038));
  const look=wheel*sin((t-.72)*4);
  const weight=ramp(.015,.39);
  // A full windmill in front of the bill. Tip the plane towards first
  // one shoulder then the other; let the point drive forward at the lock.
  const skew=.095*look-.09*sweep;
  const D=unit(blend([s,s*skew+c*(.33*(1-load)+.06*look),c],
    [.68,.74,.46-.065*sink+.031*shock(0)],set));
  const center=blend(blend([-.189,.17,-.062],[-.078*c,.331+wheel*(.014+.046*c*c),
    .048+.027*look+.043*tilt],load),[-.117,.266,-.031+.037*shock(.03)],set);
  // Axis distance measured on the original oak shaft. Slide from the
  // carrying grip to its balance point, then separate the hands for reach.
  const station=.284+.296*ramp(.12,.59)-.073*set;
  const radius=.07+.157*set;
  const hands=[1,-1].map(side=>{
    // Opposite palms exchange the shaft at each horizontal crossing.
    // While one bears the load the other unwraps, avoiding 360° wrist twists.
    const free=side>0?1-load+load*ease((c-.075)/.9):load*ease((-c-.075)/.9);
    const grip=1-free;
    const along=side*radius*s;
    const contact=center.map((a,i)=>a+D[i]*along);
    const off=[side*(.208+.063*draw),.136+.089*wheel,-.054+.069*draw+.042*s*side];
    const palm=blend(contact,off,free);
    // Reverse the vertical wrist arc only once it has let go. The
    // rounded ramp keeps the release tangent to the shaft at the catch.
    const release=Math.max(0,side*c-.075);
    const across=unit([-side*D[0],-side*D[1]*(1-.72*free)+.3*free,
      -side*D[2]+2.4*release*release/(release+.11)]);
    return {grip,palm,across,at:station+along};
  });
  return {time:t,weight,theta,D,hands,support:load*ease((.075-c)/.15),
    roll:.116*draw-.074*sway-.126*set-.06*sink,
    hip:.195*draw-.096*sweep+.33*set,
    twist:.43*draw-.19*sweep+.385*set+.114*sink,
    fold:.16*draw-.047*wheel+.128*set+.11*sink,
    delta:[.039*draw-.025*sway+.014*set,-.041*draw+.017*wheel+.092*set,
      -.088*draw+.013*wheel-.084*set-.047*sink-.013*shock(0)],
    // Back foot opens first. The forward web plants once for the finish.
    feet:[[.056*brace,-.032*brace,.068*sin(PI*brace),-.18*brace],
      [-.083*step,.137*step,.109*sin(PI*step),-.383*step]],
    head:-.21*draw-.092*look-.27*set,
    nod:.11*draw+.087*wheel-.022*set-.11*sink+.052*shock(.045),
    jaw:.12*draw+.23*(ramp(2.83,3.02)-ramp(3.08,3.32)),
    wake:.21*wheel*sin(phase(t-.092))-.24*draw+.31*shock(.056),
    lift:.15*wheel+.24*sin(PI*step)+.22*shock(.11),
    focus:ramp(.08,.42)
  };
}
