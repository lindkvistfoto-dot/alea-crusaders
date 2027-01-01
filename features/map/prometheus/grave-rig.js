// PROMETHEUS 36.2 / Den bundne. The original 144-joint movement and chain solver.
// Common driver. Coordinates in metres, Z up. Matrices row major.
const durations=[5,4,4,3.2,3.5,2.4,8.8,3.5,2.2,2.3,2.7,2.6,2.2,2.8,3.6,7.8]
export const chainFrames=id=>Math.round(durations[id]*60)+1
export const chainStride=spec=>spec.chains.reduce((n,[,,ids])=>n+3*ids.length,0)

// The motion tracks depend only on this rig revision. Release poses, current
// time and actor-specific adjustments always stay local to the consumer.
export function graveRig(spec,tracks=[]){
 const {bones:B,tips}=spec,{PI,sin,cos,min,max,hypot,sqrt,exp,abs}=Math;
 const tau=PI*2,clamp=x=>max(0,min(1,x)),S=(x,a,b)=>{let u=clamp((x-a)/(b-a));return u*u*(3-2*u)},arc=(x,a,b,c,d)=>S(x,a,b)*(1-S(x,c,d)),mix=(a,b,u)=>a+(b-a)*u;
 const names=Object.fromEntries(B.map((b,i)=>[b.key,i]));
 const sum=(a,b,k=1)=>a.map((v,i)=>v+k*b[i]),diff=(a,b)=>sum(a,b,-1),times=(v,k)=>v.map(x=>x*k);
 const norm=v=>times(v,1/max(1e-10,hypot(...v))),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
 const I=[1,0,0,0,1,0,0,0,1],X=[1,0,0],Y=[0,1,0],Z=[0,0,1];
 const mv=(r,[x,y,z])=>[r[0]*x+r[1]*y+r[2]*z,r[3]*x+r[4]*y+r[5]*z,r[6]*x+r[7]*y+r[8]*z];
 const transpose=r=>[r[0],r[3],r[6],r[1],r[4],r[7],r[2],r[5],r[8]];
 const mul=(a,b)=>{let r=[];for(let i=0;i<9;i+=3)for(let j=0;j<3;j++)r.push(a[i]*b[j]+a[i+1]*b[j+3]+a[i+2]*b[j+6]);return r};
 const rot=(z=0,x=0,y=0)=>{
    let a=cos(z),b=sin(z),c=cos(x),d=sin(x),e=cos(y),f=sin(y);
    return [a*e-b*d*f,-b*c,a*f+b*d*e,b*e+a*d*f,a*c,b*f-a*d*e,-c*f,d,c*e]
 };
 const orient=(dir,side)=>{const z=times(norm(dir),-1),y=norm(cross(z,side)),x=cross(y,z);return transpose([...x,...y,...z])};
 const clips=['Väntan','Vittring','Förföljelse','Kloslag','Vrål','Träff','Ur graven','Fördrivning','Högerklo','Vänstersvep','Dubbelattack','Miss','Lätt skada','Svår skada','Nära döden','Nedkämpad'].map((name,id)=>({name,id,len:durations[id]}))
 const restHeight=2.4506056437686103
 // Approved scale in metres, measured on the first frame of Väntan.
 const height=3.25,factor=height/restHeight
 const loc=B.map(b=>b.parent<0?b.origin:diff(b.origin,B[b.parent].origin))
 const dynamic=B.map(b=>b.name.startsWith('Iron.'))
 // Resolve an analytical two-bone arm against a fixed hand target, then release to FK.
 const steer=(a,b)=>{
   let A=norm(a),D=norm(b),q=cross(A,D),[x,y,z]=q,w=1+dot(A,D)
   if(w<1.e-6)return rot(PI)
   return [1-(y*y+z*z)/w,x*y/w-z,x*z/w+y,x*y/w+z,1-(x*x+z*z)/w,y*z/w-x,x*z/w-y,y*z/w+x,1-(x*x+y*y)/w]
 }
 function blendAxes(A,D,v){
   if(v<=0)return A;if(v>=1)return D
   let x=norm(sum(A.slice(0,3),diff(D.slice(0,3),A.slice(0,3)),v))
   let z=norm(cross(x,sum(A.slice(3,6),diff(D.slice(3,6),A.slice(3,6)),v)))
   return [...x,...cross(z,x),...z]
 }
 function pull(s,t,shoulder){
  const suffix=s===1?'.R':'.L'
  const beat=s===1?0:1.027, h=t-beat,release=S(t,5.51+beat*.232,6.53+beat*.243)
  const hit=S(h,1.376,1.946),pop=S(h,.91,1.381),grip=S(h,1.513,1.942)
  let wrist=[s*(.343+.233*hit+.037*pop+.073*release),.245+.361*hit+.045*(s<0)+.032*release,
    -.737+1.076*pop-.021*hit+.092*arc(h,1.17,1.47,1.53,1.94)+.787*release]
  const u=diff(wrist,shoulder),axis=norm(u),e=names['Ulna'+suffix],hand=names['Hand'+suffix]
  let L=hypot(...loc[e]),M=hypot(...loc[hand]),d=min(L+M-.0005,max(.136,hypot(...u)))
  let z=(d*d+L*L-M*M)/(2*d),pole=[s,-.425,.19]
  let bend=norm(sum(pole,axis,-dot(axis,pole)))
  let upper=sum(times(axis,z),bend,sqrt(max(0,L*L-z*z))),lower=diff(times(axis,d),upper)
  let turn=rot(-.089*s-.163*s*(1-hit),1.503-1.446*hit+.21*release,.039*s*(1-grip))
  return {upper:steer(loc[e],upper),lower:steer(loc[hand],lower),turn,grip,release,wrist,h}
 }
 function plant(name,contact){
   const suffix=name.slice(-2),k=+name[1],l=names['D'+k+'0'+suffix],end='D'+k+'2'+suffix
   const hand=contact.turn,a=loc[l],b=diff(tips[end],B[l].origin)
   const z0=contact.wrist[2]+mv(hand,a)[2]
   let lo=-.96,hi=.99
   for(let j=0;j<20;j++){
     let r=(lo+hi)*.5
     if(z0+mv(hand,mv(rot(0,r),b))[2]>.002/factor)hi=r;else lo=r
   }
   return rot(0,(lo+hi)/2)
 }
 // World-space wrist curves. The torque starts at the waist, the hand leads
 // the elbow through the strike and the fingers close after contact.
 const beats=[,,,,,,,,.9,1,1.2,1.0,1.0,1.1,,1.1]
 function combat(id,t){
   let beat=beats[id],u=t-(beat||0),swing=id>=8&&id<=11,twice=id===10,miss=id===11
   const dead=id===15,weak=id===14,side=id===9?-1:1,damage=id===12||id===13||dead
   const l=damage?(id===12?.38:1):0,slow=twice?1.19:1
   const strike=swing?arc(u/slow,-.326,-.023,.113,.817):0
   let wind=swing?arc(u/slow,-.827,-.377,-.292,-.038):0
   let overshoot=swing?arc(u,.013,miss?.267:.177,miss?.51:.26,miss?1.31:.887):0
   let shock=l*arc(u,0,.137,.203,.519)
   let stagger=l*arc(u,.104,.394,.578,dead?1.068:1.481)
   let weary=weak?1:id===13?S(u,.59,1.41):dead?1-S(u,-.151,.213):0
   let jerk=weary*(Math.pow(Math.cos(2*Math.PI*t/3.6),16)*sin(t*19)+.58*sin(5.237*t))
   let scream=dead?arc(u,.18,.533,1.165,1.814):0,collapse=dead?S(u,1.28,2.52):0
   let cower=dead?arc(u,1.115,1.782,2.11,3.072):0
   let action=dead?S(u,1.302,1.961):0
   return {id,t,beat,u,swing,twice,miss,side,damage,dead,weak,slow,strike,wind,overshoot,shock,stagger,weary,jerk,scream,collapse,cower,action}
 }
 function armGoal(s,c,shoulder){
   let {id,t,side,swing,twice,miss,u,slow,wind,strike,overshoot,dead,action}=c
   let suffix=s===1?'.R':'.L'
   let wrist,turn,grip=0,w=0,fold=0
   if(swing&&(s===side||twice)){
      let d=u/slow-(twice&&s<0?.032:0),fade=miss?1.364:.935
      w=arc(d,-.82,-.412,miss?.478:.233,fade)
      let finish=S(d,.014,miss?.25:.164),sweep=S(d,-.298,-.012)
      const interpolate=(a,b,k)=>a.map((n,i)=>mix(n,b[i],k))
      let back=twice?[s*1.12,.245,2.101]:s>0?[1.155,.162,2.128]:[-1.331,.132,1.286]
      let mark=twice?[s*.319,.989,1.531]:miss?[.656,1.205,1.634]:s>0?[.101,.957,1.607]:[-.541,1.151,1.402]
      let pass=twice?[s*.501,.873,.958]:miss?[.217,1.275,.838]:s>0?[-.238,.751,1.148]:[.246,1.065,1.176]
      // Keep the arc high, then steer the extended claw down to the actual
      // shield plane. The fingers grow with the hand. The target stays fixed.
      const extra=factor-1
      mark=[(mark[0]+s*extra*(twice?.155:.267))/factor,(mark[1]+(s>0&&!miss?.149:.184)-extra*.406)/factor,(mark[2]+extra*.096)/factor]
      pass=[pass[0]/factor,(pass[1]+.20-extra*.281)/factor,(pass[2]+extra*.12)/factor]
      wrist=interpolate(interpolate(back,mark,sweep),pass,finish)
      wrist[1]+=.088*sin(PI*sweep)+.04*sin(PI*finish)
      const up=twice?.281:s>0?.77:.267
      turn=rot(s*((twice?.373:s>0?.558:.73)*sweep+.291*finish-.11*(1-sweep)),mix(up,.097,sweep)-.51*finish,.167*s+.21*s*finish)
      fold=.33*finish-.112*sweep
   }else if(dead){
      const late=s>0?0:-.701,h=t+late*-1
      w=action
      let catchFloor=S(t,2.705,3.437),drag=S(h,3.739,4.818),last=S(h,4.832,5.267)
      wrist=[s*(1.021-.373*catchFloor-.243*drag-.123*last),.355+.393*catchFloor-.342*drag-.23*last,
          1.373-1.055*catchFloor+.11*arc(h,4.114,4.528,4.591,4.883)-1.44*last]
      turn=rot(-s*.193+.19*s*drag,.057+.758*(1-catchFloor)+.183*drag+.791*last,.074*s*(1-catchFloor))
      grip=arc(h,3.221+(s<0?.7:0),3.437+(s<0?.7:0),4.007,4.563)
      fold=.455*S(h,4.218,4.878)
   }else return null
   const e=names['Ulna'+suffix],hand=names['Hand'+suffix],delta=diff(wrist,shoulder),axis=norm(delta)
   let L=hypot(...loc[e]),M=hypot(...loc[hand]),d=min(L+M-.0005,max(.136,hypot(...delta)))
   let z=(d*d+L*L-M*M)/(2*d),pole=[s,-.346,dead?.33:-.348]
   let bend=norm(sum(pole,axis,-dot(axis,pole))),upper=sum(times(axis,z),bend,sqrt(max(0,L*L-z*z)))
   return {upper:steer(loc[e],upper),lower:steer(loc[hand],diff(times(axis,d),upper)),turn,grip,release:1-w,wrist,h:t,fold}
 }
 function body(id,t,params={},fast=false){
  const c=clips[id],f=clamp(t/c.len),u=tau*f,osc=sin(u),breath=sin(u+.1),sway=sin(2*u-.4)
  const g=(i,a,b,c,d)=>i===id?arc(t,a,b,c,d):0
  let sniff=g(1,.36,1.31,1.65,2.25)-.82*g(1,1.92,2.21,2.84,3.86),
  prep=g(3,.1,.79,.92,1.24),lunge=g(3,.92,1.275,1.48,2.79),rake=g(3,1.22,1.62,1.85,2.86),
  coil=g(4,.05,.58,.61,.955),roar=g(4,.51,1.04,2.04,3.39),
  hit=g(5,.12,.336,.41,1.03),reel=g(5,.34,.926,1.27,2.3),
  rise=0,fall=id===7?S(t,.57,3.23):0,
  lurk=g(6,0,.4,4.35,5.201),terror=g(7,.09,.63,1.15,2.63),move=id===2?1:0
  let dx=-move*1.72*S(f,0,1),y=.034*sway-.143*prep+.541*lunge-.24*hit+.079*roar,
  bob=.04*breath+.012*sway-.071*prep+.058*lunge+.078*roar-.093*reel+.105*rise+.174*fall
  const fight=combat(id,t)
  if(id===2){dx=.86602540378*(1-S(f,0,1))/factor;y+=-1.5*(1-S(f,0,1))/factor;bob+=.089*sin(PI*f)}
  if(id>=8){
    const {side:s,strike:k,twice,wind:w,overshoot:o,miss,shock:h,stagger:b,weary:q,jerk:j,scream:g,collapse:d,cower:l,u:v}=fight
    const turn=twice?0:s
    dx+=turn*(.097*w-.12*o)+.163*h-.173*b+.048*q+.021*j
    if(id===12||id===13)y+=(.167+Math.max(0,factor-1.252)*.956)*arc(t,.557,.952,1.103,1.417)/factor
    if(id===15)y+=(.258+Math.max(0,factor-1.211)*.404)/factor*arc(t,.684,.989,1.11,1.32)
    y+=-.173*w+(twice?.362:.286)*k+(miss?.268:.057)*o-.304*h-.144*b-.106*q-.084*g+.089*l
    bob+=-.103*w-.041*k-(miss?.243:.086)*o+.064*h-.132*b-.337*q+.032*j+.127*g
    if(id===15)bob-=1.34*d+.738*S(t,3.634,4.55)+.952*S(t,4.852,5.29)
    lunge=k;rake=o;prep=w;hit=h;roar=g+(twice?.64*k:0);terror=.511*g+.493*l;reel=b
  }
  let waking=id===6,hold=1-S(t,5.25,7.23)
  if(waking){
    // Full-sized beneath the stone. Two short shifts of weight, followed by a heave.
    bob=-2.914+.632*S(t,.5,1.291)+.063*S(t,2.02,2.71)+.698*S(t,3.03,3.839)+.496*S(t,3.72,4.667)-.082*S(t,4.667,5.101)+1.107*S(t,5.257,6.913)
      +.091*arc(t,6.1,6.87,6.97,7.849)+bob*S(t,6.5,8)
    y=-.079*hold+.088*arc(t,3.1,4,5.3,6.21)+y*(1-hold)
    dx=.046*arc(t,.7,1.2,1.6,2.44)-.036*arc(t,2.11,2.61,3.3,3.94)
    roar=arc(t,6.62,7.07,7.38,8.644)
  }
  let scale=1-.986*(id===7?S(t,1.35,3.28):0)
  let world=[],axes=[],local=[],q={}
  const triggers={lunge,rake,roar,hit,rise,fall,terror,prep,lurk,coil}
  const rotate={},put=(key,z,x,h)=>rotate[key]=rot(z,x,h)
  put('Waist',-.053*osc+.113*prep-.133*lunge-.052*hit+.05*move,-.044+.042*breath-.19*lunge+.124*hit-.414*rise-.497*fall,-.026*sway-.122*move-.054*lunge)
  put('Thorax',.082*sway-.48*prep+.412*lunge+.186*rake-.46*hit+.09*sniff-.14*roar-.29*rise+.305*terror,
      -.07+.044*breath-.169*lunge+.127*prep+.285*hit-.289*reel-.25*coil+.13*roar-.37*rise-.32*fall,.036*osc+.16*prep-.127*rake+.232*hit-.108*sniff)
  put('Neck',.15*sniff-.102*lunge,-.024*sway+.083*lunge-.113*roar-.193*lurk,.069*osc+.07*hit)
  put('Skull',.058*osc-.099*sway+.75*sniff+.328*prep-.377*lunge-.275*rake+.488*hit-.083*move+.16*lurk+(params.yaw||0),
     .003-.051*breath+.036*sin(3*u)+.311*lunge-.26*prep+.191*roar+.048*roar*sin(41*t)+.119*hit-.34*reel-.57*lurk+.38*terror-.386*fall,
     -.062+.075*sway+.214*sniff+.23*prep-.158*lunge+.218*reel+.26*lurk+.094*terror*sin(t*16))
  const gape=.508+.056*breath+.035*sin(3*u)-.25*prep+.591*lunge-.112*rake-.226*coil+.563*roar+.057*roar*sin(26*t)+.26*hit+.41*terror-.28*lurk+.135*sniff
  put('Jaw',0,-max(.07,min(1.26,gape+(params.gaze||0))),.02*sway)
  put('Sweep',.089*sway-.64*move,.087*osc+.128*lunge+.087*prep-.16*hit-.166*reel,-.119*breath-.13*move)
  put('Trail',-.192*osc,.205*sin(u-1.6)+.292*move-.24*lunge+.311*rake,-.29*sin(u-.91)-.353*move)
  for(let s of [1,-1]){
   const a=s>0?'.R':'.L',right=+(s>0)
   let air=.052*sin(u+s)+.038*sin(2*u-1.34*s)+.14*move*sin(u+s),reach=right*lunge
   put('Humerus'+a,s*(.092+.048*osc+right*(-.343*prep+.106*lunge+.62*rake)+(1-right)*(-.22*lunge-.197*prep)+.24*coil-.194*roar-.15*hit),
    .005+air+.566*reach+.251*prep*right-.127*rake-.096*lunge*(1-right)+.204*roar-.19*coil+.229*hit-.096*reel+.517*(params.arms||0),
    s*(.119+air-.531*prep*right-.676*reach+.697*rake-.278*roar+.21*coil-.068*hit+.288*reel+.133*rise-.76*(params.arms||0)-.316*terror))
   put('Ulna'+a,s*(.145+.088*sin(2*u+s)+.027*sway-.23*reach+.314*rake*right+.168*coil-.36*roar+.111*sniff),.124+.066*sin(u+2*s)+.58*prep*right+.186*reach-.481*rake*right+.421*roar-.199*reel+.272*terror+.254*lurk,.071*s)
   put('Hand'+a,s*(.065+.083*sway+.296*prep-.27*reach+.21*rake),-.14+.109*sin(2*u+.4*s)+.181*prep+.149*reach-.225*rake+.348*roar+.26*hit+.163*terror,s*(.13+.137*breath+.25*prep-.32*rake+.12*hit))
   if(fast)continue
   for(let i=0;i<5;i++){
    let curl=params.grip!==undefined?params.grip*1.28:.162+.098*sin(2*u+i*.625+s)+.061*sin(3*u+i)-.202*reach+.576*right*rake-.161*roar+.269*hit+.55*rise+.226*reel+.183*sniff+(id===0?.194*Math.max(0,sin(u*3+.42*i+s))**8:0)
    for(let k=0;k<3;k++)put('D'+i+k+a,-s*(i-2.55)*(k===0?.046:.014)*(.587+reach+.5*roar-curl),-curl*[.65,.827,.431][k],(i===0?-.51:.042)*s*curl)
   }
   for(let i=0;i<10;i++)put('Shred'+i+a,s*(.117*sin(u+i*2)+.17*move-.152*rake),.113*sin(2*u+i)+.22*lunge+.25*move+.14*roar-.253*reel,.051*s*sin(2*u+i)-.167*move)
   for(let i=0;i<15;i++)put('lock'+i+a,.141*sin(2*u+i*3)+.29*sniff+.227*prep+.262*move-.229*rake,-.114+.121*sin(3*u+i)+.049*sin(u+2*i)-.241*lunge-.40*roar+.217*hit-.219*terror,s*.044*sway)
  }
  if(id===0)rotate.Skull=mul(rotate.Skull,rot(.249*osc-.083*sin(2*u),-.053*Math.sin(3*u)))
  if(id>=8){
   let {side:s,strike:k,twice,wind:w,overshoot:o,miss,shock:h,stagger:b,weary:q,jerk:j,scream:g,collapse:d,cower:l,u:v}=fight
   let turn=twice?0:s
   let torque=turn*(-.619*w+.357*k+(miss?.85:.411)*o)
   put('Waist',.31*torque-.162*h+.219*b,-.036+.126*w-.154*k-(miss?.26:.061)*o+.226*h-.185*q+.113*g-.259*l,.028*sway+.133*b+.135*q)
   put('Thorax',.69*torque-.358*h+.399*b+.099*q+.122*j+.144*g,-.074+.128*w-.17*k-.168*o+.361*h-.209*b-.204*q+.34*g-.329*l,.19*w*turn-.187*o*turn-.239*h+.084*b-.202*q+.089*j)
   put('Neck',-.221*torque+.181*h,.103*k+.054*q+.227*g-.213*l,.133*b)
   put('Skull',-.573*torque+.064*osc+.366*h+.143*q+.152*j+(params.yaw||0),-.187*w+.226*k-.222*b+.213*q+.27*g+.092*g*sin(t*34)-.295*l+.059*j,-.124+.243*h+.114*o+.251*q+.181*j)
   put('Jaw',0,-max(.08,min(1.31,.45+.333*w+.538*k+.298*o+.477*h+.254*b+.12*q+.098*j+.81*g+.072*sin(5*u)+(params.gaze||0))),.05*j)
   for(let sgn of [1,-1]){
     let m=sgn>0?'.R':'.L'
     put('Humerus'+m,sgn*(.107-.341*k-.126*h+.157*q),.026+.077*sin(u+sgn)-.462*k+.452*h-.142*q+.25*g+.48*(params.arms||0),sgn*(.094-.294*k-.284*h+.153*b+.229*q-.46*g-.723*(params.arms||0)))
     put('Ulna'+m,sgn*.187,.142+.115*sin(u+sgn)+.188*h-.28*q+.115*j+.348*g,.055*sgn)
     put('Hand'+m,sgn*(.11+.081*osc),-.154+.14*sin(2*u)+.301*h-.326*q+.15*j+.413*g,.197*sgn)
   }
  }
  // The head follows the shorter opponent, relaxing on a roar or a fall.
  const sight=(.189)*(1-.886*roar)*(1-fight.weary*.79)*(id===6?1-hold:id===15?1-S(t,1.07,1.66):1)
  rotate.Neck=mul(rotate.Neck,rot(0,-sight*.37))
  rotate.Skull=mul(rotate.Skull,rot(0,-sight*.63))
  const arm={}
  if(waking){
    const twist=.177*arc(t,1.41,2.03,2.24,2.91)-.129*arc(t,2.71,3.18,3.42,4.17)
    rotate.Waist=blendAxes(rotate.Waist,rot(.019,-.176,-twist*.52),hold)
    rotate.Thorax=blendAxes(rotate.Thorax,rot(.036,-.32+.091*S(t,3.991,4.432),twist),hold)
    rotate.Neck=blendAxes(rotate.Neck,rot(-.114,-.244+.39*S(t,4.111,4.744),.093),hold)
    rotate.Skull=blendAxes(rotate.Skull,rot(.131-.268*S(t,4.4,5.18)+(params.yaw||0),-.27+.552*S(t,4.483,4.98),-.133+.176*S(t,4.36,5.64)),hold)
    rotate.Jaw=blendAxes(rotate.Jaw,rot(0,-.243-.343*S(t,4.61,5.42)-(params.gaze||0)),hold)
    if(!fast)for(let s of ['.L','.R'])for(let i=0;i<15;i++)rotate['lock'+i+s]=blendAxes(rotate['lock'+i+s],rot(.154*sin(4*t+i),.97+.16*sin(1.63*t+i),.036),hold)
  }
  for(let i=0;i<B.length;i++){
    const {parent,name,origin}=B[i]
    if(dynamic[i]||fast&&/^(lock|D|Shred)/.test(name))continue
    let a=rotate[name]||I,v=i?loc[i]:[dx,y,bob*scale]
    if((waking||fight.swing||fight.dead) && parent>=0){
      const suffix=name.slice(-2)
      if(name.startsWith('Humerus'))arm[suffix]=waking?pull(suffix==='.R'?1:-1,t,sum(world[parent],mv(axes[parent],v))):armGoal(suffix==='.R'?1:-1,fight,sum(world[parent],mv(axes[parent],v)))
      let k=arm[suffix]
      if(k){
        let dir=name.startsWith('Humerus')?k.upper:name.startsWith('Ulna')?k.lower:name.startsWith('Hand')?k.turn:null
        if(dir)a=blendAxes(mul(transpose(axes[parent]),dir),a,k.release)
        else if(name.startsWith('D')){
          let open=waking?rot(0,.165*sin(k.h*10+Number(name[1]))):rot(-Number(name[1]-2)*.021,-k.fold+.035*sin(k.h*12+Number(name[1])))
          let contact=k.grip>0&&name[2]==='0'?plant(name,k):I
          a=blendAxes(blendAxes(open,contact,k.grip),a,k.release)
        }
      }
    }
    axes[i]=i?mul(axes[parent],a):a
    world[i]=i?sum(world[parent],mv(axes[parent],v),scale):v
    local[i]=[...a,...v];q[name]={v:world[i],r:axes[i]}
  }
  return {id,t,fight,world,axes,local,q,scale,...triggers}
 }
 function anchor(p,a,v){return sum(p.world[a],mv(p.axes[a],diff(v,B[a].origin)),p.scale)}
 // Verlet chains, fixed step and iterative link length constraints. Warm up a full loop.
 const stride=chainStride(spec)
 function sim(id){
  const fps=60,total=chainFrames(id)-1,chains=spec.chains
  // Preserve JS double precision and transfer a single buffer per clip.
  const steps=new Float64Array((total+1)*stride)
  let offset=0
  const tip=(p,i)=>anchor(p,chains[i][0],chains[i][1])
  let last=chains.map(()=>[]),now=chains.map(()=>[])
  for(let f=id<6?-total:-36;f<=total;f++){
   let p=body(id,(f<0?(id<6?total+f:0):f)/fps,{},true)
   chains.forEach(([j,v,ids,length],c)=>{
    let a=tip(p,c),pts=now[c],old=last[c],d=length*p.scale
    if(!pts.length)for(let k=0;k<=ids.length;k++){pts.push(sum(a,[.07,.05,-1],k*d));old.push([...pts[k]])}
    for(let k=1;k<pts.length;k++){
     let x=pts[k],v=old[k]
     for(let l=0;l<3;l++){let t=x[l];x[l]+=.953*(t-v[l])+(l===2?-.002722:0);v[l]=t}
    }
    for(let n=0;n<11;n++){
     pts[0]=[...a]
     for(let k=1;k<pts.length;k++){
      let u=pts[k-1],v=pts[k],x=v[0]-u[0],y=v[1]-u[1],z=v[2]-u[2],m=(1-d/max(.000001,Math.sqrt(x*x+y*y+z*z)))*(k===1?1:.5)
      v[0]-=x*m;v[1]-=y*m;v[2]-=z*m
      if(k>1){u[0]+=x*m;u[1]+=y*m;u[2]+=z*m}
      v[2]=max(id===6?min(.011,a[2]-.064):.012*p.scale,v[2])
     }
    }
    if(f>=0)for(let k=1;k<pts.length;k++){
     steps.set(norm(diff(pts[k],pts[k-1])),offset)
     offset+=3
    }
   })
  }
  return steps
 }
 function prepare(id){return tracks[id]??=sim(id)}
 function sourcePose(id,t,params={}){
  const p=body(id,t,params),data=prepare(id),last=chainFrames(id)-1
  const tm=min(t*60,last),f=Math.floor(tm),ff=min(last,f+1)
  let offset=0
  spec.chains.forEach(([j,v,ids,len])=>{
    let a=anchor(p,j,v)
    ids.forEach(i=>{
     const lo=f*stride+offset,hi=ff*stride+offset
     let d=norm([mix(data[lo],data[hi],tm-f),mix(data[lo+1],data[hi+1],tm-f),mix(data[lo+2],data[hi+2],tm-f)])
     if(id<6&&tm>last-20){
      const start=[data[offset],data[offset+1],data[offset+2]]
      d=norm(sum(d,diff(start,d),S(tm,last-20,last)))
     }
     offset+=3
     if(params.arms!==undefined)d=norm(sum(d,[0,0,-.8*params.arms]))
     let z=times(d,-1),h=1/(1+max(-.99999,z[2])),[x,y]=z
     let r=[1-x*x*h,-x*y*h,x,-x*y*h,1-y*y*h,y,-x,-y,z[2]]
     if(z[2]<-.99999)r=orient(d,X)
     let step=times(d,p.scale*len)
     p.world[i]=sum(a,step,.5);p.axes[i]=r;a=sum(a,step)
     p.local[i]=[...r,...times(diff(p.world[i],p.world[0]),1/p.scale)]
    })
  })
  if(id===15)drop(p)
  return p
 }
 // Release each length of iron on a separate beat. Bake its fall and the
 // successive ground contacts into the individual link transforms.
 const release=[]
 function drop(p){
   spec.chains.forEach(([j,v,ids,len],k)=>{
     let at=2.017+k*.099, time=p.t-at
     if(time<=0)return
     if(!release[k])release[k]=sourcePose(15,at)
     let ref=release[k],sg=k<2?-1:1
     ids.forEach((i,n)=>{
       const pt=ref.world[i],floor=.019+.007*(n%2),dt=sqrt(2*max(.001,pt[2]-floor)/9.81),air=min(time,dt),bounce=min(.281*dt,max(0,time-dt))
       const slide=air+.66*bounce,dir=norm([sg*.6,-.18-(k%2)*.6,0])
       let w=sum(pt,dir,(.321+.076*k)*slide),x=S(time,dt*.57,dt*1.14)
       w[2]=max(floor,pt[2]-4.905*air*air)+4.905*bounce*(.281*dt-bounce)
       let target=[sg*(.741+(k%2)*.449+.037*sin(n*.467)),.576-.059*n-.621*(k%2),floor]
       w=w.map((v,l)=>l===2?v:mix(v,target[l],S(time,0,dt*1.17)))
       const a=blendAxes(ref.axes[i],rot(.081*sin(n),-PI/2,(n%2)*PI/2),x)
       p.world[i]=w;p.axes[i]=a;p.local[i]=[...a,...diff(w,p.world[0])]
     })
   })
 }
 function pose(id,t,params={}){
   const p=sourcePose(id,t,params)
   p.motionScale=p.scale;p.scale*=factor;p.factor=factor;p.height=height
   for(let j=0;j<B.length;j++){
     for(let k=0;k<3;k++){
       p.world[j][k]*=factor
       p.local[j][k+9]*=factor
     }
   }
   return p
 }
 return {pose,height,bones:B,clips,names,prepare};
}
