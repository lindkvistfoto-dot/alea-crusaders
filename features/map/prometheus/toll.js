// A single bronze bell, voiced locally once while the rig warms up.
// Mono at the same sample rate as the ALEA procedural sound bus.
export function toll(){
  const rate=24000,n=rate*5,s=new Float32Array(n);
  const rad=2*Math.PI/rate;
  // Hum, prime, minor third, fifth, nominal, then shorter upper modes.
  // Unequal paired modes beat slowly as the strike dies away.
  const modes=[
    [73.18,.74,2.1, .34],[146.82,.81,1.66,.59],[175.62,.49,1.24,.91],
    [219.08,.32,1.22,1.20],[293.66,.93,1.55,1.07],[391.25,.25,.91,1.53],
    [438.90,.23,.77,1.91],[598.55,.48,.78,2.57],[779.71,.19,.59,2.19],
    [872.72,.24,.49,3.8],[1113.6,.15,.37,4.6],[1427.5,.18,.27,6.2],
    [1848.1,.105,.15,9.3],[2411.25,.14,.12,10.3],[3202.7,.064,.057,12]
  ];
  for(const [hz,level,decay,beat] of modes){
    for(const side of [-1,1]){
      const w=rad*(hz+side*beat*.5),d=Math.exp(-1/(rate*decay));
      const a=2*d*Math.cos(w),b=d*d;
      const phase=hz*.147+side*.39,amp=(side<0?.65:.35)*level;
      let y=amp*Math.sin(phase),z=amp*Math.sin(phase-w)/d;
      const limit=Math.min(n,Math.ceil(rate*decay*8));
      for(let i=0;i<limit;i++){
        const next=a*y-b*z;z=y;y=next;s[i]+=y;
      }
    }
  }
  let seed=79,low=0;
  for(let i=0;i<n;i++){
    const t=i/rate;
    s[i]*=1-Math.exp(-t*225);
    if(t<.75){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const noise=seed/2147483648-1;low+=.29*(noise-low);
      const body=Math.sin(2*Math.PI*(48*t+3.1*(1-Math.exp(-30*t))));
      const clapper=low*3.1*Math.exp(-32*t)+noise*.83*Math.exp(-96*t);
      s[i]+=(body*2.35*Math.exp(-10*t)+clapper)*(1-Math.exp(-t*1700));
    }
  }
  // Diffuse the tail with short, non-coincident reflections.
  for(const delay of [731,1069,1627,2143,3079]){
    for(let i=delay;i<n;i++)s[i]+=.135*s[i-delay];
  }
  for(let i=0;i<n;i++){
    const fade=Math.min(1,(n-i)/(rate*.84));
    s[i]=Math.tanh(.39*s[i])*.955*fade*fade;
  }
  return s;
}
