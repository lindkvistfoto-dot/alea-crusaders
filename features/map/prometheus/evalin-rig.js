import {canUseMotion} from './hero-moves.js';
import {combatStep} from './combat-walk.js';
import {spearFlourish} from './evalin-flourish.js';

// Forward distance and lateral positions across the fanned toes of the
// 136 web, in bind metres from the ankle. The narrow heel has no web.
const web=[
  [.013,.04],[.05,-.04,.04,.078],[.08,-.06,.044,.08,.105],
  [.106,-.071,-.042,.045,.08,.112],[.134,-.065,-.035,.04,.067],[.154,.024,.039]
];
function webSupport(ground,[x,z],side,r){
  let top=ground.foot(x,z,0,.112,.033,.026);
  for(const row of web)for(let k=1;k<row.length;k++){
    const w=row[k]*side,forward=row[0];
    const u=x+w*r[0][0]+forward*r[1][0],v=z+w*r[0][1]+forward*r[1][1];
    top=Math.max(top,ground.height(u,v));
  }
  return top;
}

// PROMETHEUS 42 • Evalin Hugger. Bystrid 33.5 skeleton and score.
// Solve joints in metres, with the map token as the sole world-space root.
export function evalinRig(bones){
 const keys=Object.fromEntries(bones.map((b,i)=>[b.name,i]));
 const palette=new Float32Array(bones.length*12),config={};
 const {sin,cos,hypot,sqrt,min,max,PI:P}=Math,T=2*P;
 const clamp=u=>min(1,max(0,u)),ease=u=>clamp(u)**2*(3-2*clamp(u)),lerp=(x,y,u)=>x+(y-x)*u;
 const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],id=[X,Y,Z];
 // Reflect local forward to screen down, retaining right-hand -X.
 const mapAxes=[X,[0,-1,0],Z];
 const add=(a,b,t=1)=>[a[0]+b[0]*t,a[1]+b[1]*t,a[2]+b[2]*t],sub=(a,b)=>add(a,b,-1),mul=(a,k)=>a.map(n=>n*k);
 const unit=a=>mul(a,1/(hypot(...a)||1)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],mix=(a,b,q)=>a.map((x,j)=>lerp(x,b[j],q));
 const rotate=(m,p)=>[0,1,2].map(i=>m[0][i]*p[0]+m[1][i]*p[1]+m[2][i]*p[2]);
 const basis=(a=0,b=0,c=0)=>{let x=[cos(a),sin(a),0],y=[-sin(a)*cos(b),cos(a)*cos(b),sin(b)],z=cross(x,y);
   return [add(mul(x,cos(c)),z,-sin(c)),y,add(mul(z,cos(c)),x,sin(c))]};
 const axial=(n,r)=>id.map(x=>add(add(mul(x,cos(r)),cross(n,x),sin(r)),n,dot(n,x)*(1-cos(r))));
 // Map each rest segment to its solved vector with a minimum-twist rotation.
 function aim28(start,end){
   let a=unit(start),b=unit(end),v=cross(a,b),c=dot(a,b);
   return id.map(e=>add(add(e,cross(v,e)),cross(v,cross(v,e)),1/(1+c)))
 }
 const then=(A,B)=>B.map(x=>rotate(A,x));
 const arc=(x,a,b,c,d)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 // Local modelling axes: +Y along the line of attack, -X right. Distances are in metres.
 // Keep every weapon vertex in the hand's coordinate frame, including on the recoil.
 function scoreEvalin(t,move){
  const {id:action,u,walk,gait,flourish:spin}=move;
  const detail=move.evalin134?1:0;

  const throwing=action===42,bind=action===5, low=action===9, wide=action===14;
  const f=(...p)=>action?arc(u,...p):0;
  const wind=f(-1.11,low?-.51:-.46,-.313,-.052);
  const ready=spin?.focus??f(-1.21,-.57,.14,1.19);
  const retrieve=throwing&&move.armed?f(.5,.884,.926,1.35):0;
  const push=f(low?-.473:-.419,-.054,.084,wide?.993:.846);
  const extend=f(low?-.361:-.313,wide?.06:-.018,wide?.174:bind?.008:.126,bind?.442:.607);
  const plant=f(-.494,-.128,wide?.526:.398,wide?1.197:.986);
  const land=f(-.47,-.311,-.304,-.128),back=f(wide?.526:.398,wide?.772:.599,wide?.8:.635,wide?1.197:.986);
  const load=f(-.912,-.4,-.314,-.086);
  const shock=bind?f(.000,.196,.221,.733):0;
  const jolt=action&&u>0&&!wide?Math.exp(-u*10)*sin(u*42):0;
  const check=bind?f(.003,.214,.284,.932):0;
  const slip=wide?f(.098,.307,.511,1.193):0;
  const recoil=bind?f(.025,.278,.405,.97):0;
  const regain=(bind||wide)?f(.356,.713,.807,1.351):0;
  const through=wide?f(-.036,.234,.39,1.066):0;
  const dip=low?f(-.803,-.203,.107,.923):0;
  const fade=gait?.weight??(walk?.[1]||0);
  // The feet need to plant before the much longer spear finishes lowering.
  // Use one absolute blend for both arms, the torso lean and the shaft.
  // A walk with its own carry track must not also swing the old running arms.
  const carry=gait?.carry??fade,runSwing=gait?.carry==null?fade:0;
  // The clocked walk starts from Evalin's actual staggered guard. Mirroring
  // the whole rig already reflects which foot is behind the other.
  const clocked=gait?.approach!=null;
  const dist=gait?gait.phase+(move.mirror&&!clocked ? .5 : 0):walk?.[0]||0,phase=T*dist;
  const brisk=gait?fade:0;
  const breath=sin(t*2.85+.22*sin(t*1.38)),weight=sin(1.532*t+.3),floating=1-ready-.72*brisk;
  const guard=sin(t*1.9-.83)*.035+cos(t*3.22)*.012;

  const aw=move.watch?.weight||0,W=k=>aw?move.watch[k]*aw:0;
  const readyG=W('guard'),shockG=W('check'),outG=W('ease'),leanG=W('side'),restG=W('sway');
  const roll=(spin?.roll??0)+.061*restG+.127*leanG+.038*weight*floating+.085*load-.09*push-.117*dip+.062*check+.044*fade*sin(phase);
  const heading=(spin?.hip??0)+W('hip')+.102+.121*wind-.357*push-.3*through+.095*check+fade*(gait ? .11*cos(phase) : .117*sin(phase-.85));
  const hip=basis(heading-.121*slip+.097*recoil,-.013-.038*push,roll*.48);
  const twist=(spin?.twist??0)+W('body')-.209*leanG+.151+.642*wind-.74*extend-.358*through+.263*shock+.171*check+.055*weight*floating+(gait?-.083:.164)*fade*cos(phase);
  const fold=(spin?.fold??0)+.092*readyG-.12*shockG+.057*W('brace')+.094+.068*load+.28*push+.275*dip-.13*check+.101*through+.116*carry;
  const torso=basis(twist-.237*slip+.18*recoil,-fold+.022*breath+.153*recoil-.106*slip,roll+.19*slip-.124*recoil);
  const core=basis(.48*twist+.52*heading,-fold*.419,roll*.763);
  // Keep the eyes level as weight moves over the planted foot. The combat
  // walk has a lower centre of mass and a much smaller rise than the run.
  const bob=gait?-.043-.006*cos(2*phase):-.029+.020*cos(2*phase-.361);
  const root=[.017*weight*floating+.061*load-.057*push+.026*fade*sin(phase-.13),.022-.086*load+.167*push+.061*through-.081*check,.539+.0065*breath-.049*load-.066*push-.061*dip-.036*through+.029*check+fade*bob];
  // Weight transfers onto the planted foot. Feet and the throw stay on
  // their original tracks. Counter-rotate the head against lateral sway.
  const rock=detail*fade*sin(phase-.11);
  const relaxed=move.evalin136?1-f(-1.21,-.5,.4,1.35):0;
  root[2]+=.028*relaxed;
  root[0]+=.019*rock;
  root[2]+=.006*detail*fade*cos(phase*2);
  root[0]+=.032*restG+.066*W('transfer')+.063*leanG;
  root[1]+=.033*readyG-.097*shockG+.011*outG;
  root[2]-=.027*readyG+.064*shockG+.024*W('brace');
  root[0]-=.058*slip-.054*recoil-.032*regain;
  root[1]+=.048*slip-.088*recoil-.045*regain;
  root[2]-=.044*slip+.035*recoil+.022*regain;
  // Short, delayed settling waves, independent of the worker frame rate.
  const wave=(delay)=>{const d=u-delay;return d>0&&action?sin(d*16)*Math.exp(-5*d):0};
  const tail=[0,0,wave(.045),wave(.075),wave(.112),wave(.16)];
  const force={shift:wave(.04),sink:wave(0),nod:wave(.065),ripple:wave(.13)};
  root[0]+=.019*force.shift;root[2]-=.033*force.sink;
  if(spin)for(let k=0;k<3;k++)root[k]+=spin.delta[k];
  const feet=[];
  const joint=name=>bones[keys[name]].origin;
  const fk=(p,b,m)=>add(p,rotate(m,b));
  for(let i=0;i<2;i++){
     const s=i?-1:1,lead=i===1;
     const foot=[s*(.148-.014*relaxed+.034*plant),lead?.105+.294*plant:-.144+.013*push,.063+(lead?.102*land+.072*back:.038*push)];
     const j=dist+(i?.5:0);
     let ankle,pitch,turn=fade;
     if(gait){
       const step=gait.contacts?.[i]??combatStep(j,gait.stride);
       const {stride,approach,settleRemaining,finish}=gait;
       if(clocked&&approach<(i+1)*stride){
         // Lift the rear foot first. The other foot stays at its original
         // world position until its own swing to the regular walking track.
         const u=clamp(approach/stride-i),lift=sin(P*u)**2;
         turn=ease(u);
         const landing=(i+1)*stride;
         ankle=mix(foot,[s*.126,landing+.022+.54*stride,.063],turn);
         ankle[1]-=approach;
         ankle[2]+=.049*lift;
         pitch=-lift*(.41-.72*u);
       }else{
         turn=clocked?1:fade;
         ankle=mix(foot,[s*.126,.022+step.z,.063+(step.rise??.049*step.lift)],turn);
         pitch=-step.roll*turn;
         if(clocked&&finish>0&&settleRemaining!=null){
           // Set down the swinging foot before the other takes a short
           // closing step. Keep the same landing point on a late extension.
           const swing=i!==Math.round((approach+settleRemaining)/stride)%2;
           const land=swing?ease(finish/(lead ? .58 : .32)):ease((finish-.58)/.42);
           turn=1-land;
           ankle=mix(ankle,[foot[0],foot[1]+max(-.085,settleRemaining),foot[2]],land);
           // On a continuation let the regular swing take over during
           // double support. Keep just 4 mm of clearance for the web.
           const lift=swing ? .018 : lead ? .036 : .012;
           ankle[2]+=lerp(lift,.004,ease(-settleRemaining/(.08*stride)))*4*land*turn;
           pitch*=turn;
         }
       }
     }else{
       const k=j-Math.floor(j+.198);
       const flight=clamp((k-.198)/.604);
       const lift=sin(P*flight)**2;
       const pos=-k+ease(flight);
       const run=[s*.119,1.218*pos,.063+.153*lift+.014*sin(P*flight)];
       ankle=mix(foot,run,fade);
       pitch=(lead?-.126*land+.129*back:-.269*push)*(1-fade)+fade*(-.495*sin(T*flight))*sin(P*flight);
     }
     if(move.evalin136&&!action)ankle[2]+=.177*max(0,-sin(pitch))+.042*max(0,sin(pitch));
     else ankle[2]+=.137*max(0,-sin(pitch))*(lead?1:1-.915*push);
     let r=basis((-s*.153+(!lead?-.233*push:.122*push))*(1-turn)-s*.074*turn,pitch);
     if(!lead&&(wide||bind)){
       const plantSide=wide?f(.107,.383,.63,1.111):f(.082,.308,.494,1.003);
       ankle[0]+=(wide?-.094:.077)*plantSide;ankle[1]+=(wide?.172:-.127)*plantSide;
       ankle[2]+=.073*sin(P*plantSide)**2-.0113*plantSide*push
     }
     if(spin){
       const [x,y,z,yaw]=spin.feet[i];
       ankle=add(ankle,[x,y,z]);r=then(r,basis(yaw));
     }
     if(aw){
        const z=move.watch.feet[i];for(let j=0;j<3;j++)ankle[j]+=z[j]*aw;
        r=then(r,basis(z[3]*aw,z[4]*aw))
     }
     // Sample after the lunge and recoil, before the existing reach limit.
     // The 136 web extends 17 cm beyond the ankle. Keep the authored swing
     // above the new floor, including the roll onto the toes.
     if(move.ground)ankle[2]+=move.evalin136&&move.ground.height?
       webSupport(move.ground,ankle,s,r):move.ground.foot(ankle[0],ankle[1],0,.172,.046,.094);
     feet.push({ankle,r});
     const h=rotate(hip,sub(joint('u'+i),joint('p'))),q=sub(ankle,add(root,h));
     const maxHeight=ankle[2]-h[2]+sqrt(max(0,.517**2-q[0]**2-q[1]**2));
     const d=root[2]-maxHeight;
     if(d>-.008)root[2]-=d>.008?d:(d+.008)**2/.032
  }
  const F={},M={p:hip,t2:core,r:torso};
  // Analytic elbow and knee solution; rest lengths and bending planes are preserved.
  function limb(j,k,end,A,goal,pole){
    let a=sub(joint(k),joint(j)),b=sub(joint(end),joint(k)),l=hypot(...a),h=hypot(...b);
    const v=sub(goal,A),L=max(.055,min(l+h-.004,hypot(...v))),D=unit(v);
    const d=(l*l+L*L-h*h)/(2*L);
    const normal=unit(add(pole,D,-dot(pole,D))),B=add(add(A,D,d),normal,sqrt(max(0,l*l-d*d)));
    const C=add(A,D,L);
    M[j]=aim28(a,sub(B,A));M[k]=aim28(b,sub(C,B));
    return {B,C}
  }
  for(let i=0;i<2;i++){
    const h=fk(root,sub(joint('u'+i),joint('p')),hip);
    limb('u'+i,'k'+i,'b'+i,h,feet[i].ankle,[i?-.255:.293,1,.072]);
    M['l'+i]=M['k'+i]; M['b'+i]=feet[i].r;
  }
  const waist=fk(root,sub(joint('t2'),joint('p')),hip),rib=fk(waist,sub(joint('r'),joint('t2')),core);
  rib[2]+=.004*breath;
  const yaw=(spin?.head??0)+W('head')+.074*restG-.034+.079*sin(t*1.236)*floating-.128*ready+.25*check-.192*through-(gait?.look||0)*brisk*(move.mirror?-1:1);
  const nod=(spin?.nod??0)-.065*force.nod+W('pitch')+.111*shockG-.133*outG+.07+.022*breath+(gait ? .012 : .039)*sin(phase*2-.5)*fade-.054*load-.219*dip-.107*through+.152*check-.073*push+.117*extend;
  M.neck=basis(twist*.47+yaw*.53,-.201-fold*.42+.041*check,roll*.65);
  M.nape=basis(twist*.18+yaw*.82,-.091-fold*.19+.043*check,roll*.4);
  M.h=basis(yaw+.216*slip-.146*regain,nod-.015-.12*slip+.074*recoil,.039*sin(t*1.35)+.071*wind-.125*check);
  const search=detail*(1-ready)*(1-aw)*(1-fade);
  const glance=arc(t%6,.28,.43,1.14,1.38)-.74*arc(t%6,3.54,3.73,4.35,4.64);
  const look=search*(arc(t%6,.39,.7,1.1,1.55)-.74*arc(t%6,3.67,3.99,4.35,4.77));
  M.h=then(M.h,basis(.121*look,.016*look+.008*detail*breath,-.029*rock-.027*look));
  const ctrl={};
  const R=(k,m)=>ctrl[k]=m;
  R('jaw',basis(0,-(spin?.jaw??0)-.116*extend-.038*shock-.022*detail*(1+breath)-.042*detail*push));R('maxilla',basis(0,.02*extend));
  for(let j=0;j<6;j++){
    let lag=.04+.011*j,flutter=f(-.338+lag,.026+lag,.161+lag,.621+lag);
    const wake=(spin?.wake??0)+detail*(.095*wave(.045+j*.027)+.031*sin(4*t-j*.38)*fade+.026*look);
    R('crown'+j,basis(wake+.163*W('late')-.167*leanG+.196*flutter-.121*wind-.134*check+.025*sin(phase+.3*j)*fade,.7*wake+.162*flutter+.096*fade*sin(2*phase-.45-.214*j)+.034*sin(4*t+j*.184)));
    if(j<4)R('frill'+j,basis(.46*wake+.07*flutter,.051*sin(6*t-j*.23)+.184*flutter));
    let lift=(j===0||j>=3)?.224:.065;
    const trailing=j===1||j===2?1:-1;
    R('hem'+j,basis((spin?.wake??0)*.63+.075*detail*wave(.1+.019*j)+.32*tail[2]+.12*wind-.28*flutter+.061*weight,(spin?.lift??0)+.26*tail[3]+.133*force.ripple+lift*plant+.123*flutter+.202*fade*cos(phase-.66+j*1.57),.039*breath-.07*dip-.41*tail[4]*trailing))
  }
  R('sash',basis((spin?.wake??0)+.51*tail[4]+.102*push,.14*force.ripple+.31*tail[5]+.256*plant+.142*fade*sin(phase-.56),.087*push));
  R('scarf',basis((spin?.wake??0)+.085*detail*wave(.16)+.064*detail*fade*sin(phase-.54)+.59*tail[2]+.168*W('late')+.157*wind+.282*slip-.126*recoil-.202*push,-.22*extend+.113*check+.043*sin(phase)*fade,.066*wind));
  R('satchel',basis((spin?.lift??0)*.51+.15*tail[4]-.122*push,.149*push+.092*fade*sin(phase-.693),-.082*load));
  const palms=spin&&[];
  const blink=[1.49,4.81,8.33,10.64].reduce((v,z)=>v+arc(t%12,z-.058,z,z+.016,z+.095),0);
  for(let i=0;i<2;i++){
    let s=i?-1:1;
    let axis=unit([.664,-s*.75,0]);
    R('lid'+i,axial(axis,-.55*blink-.106*ready));R('lower'+i,axial(axis,.445*blink+.047*ready));
    R('brow'+i,axial(axis,-.083*ready+.054*weight+.048*look*s));R(i?'eyeR':'eyeL',basis(-.08*s-.09*push+.108*search*glance-.066*look,-.068*dip));
    const sh=fk(rib,sub(joint('a'+i),joint('r')),torso);
    let relative;
    if(i){
       // The weapon arm draws back outside the ribs, then unfurls from elbow to wrist.
       relative=[-.124+guard*.51-.112*wind-.093*check+.011*runSwing*sin(phase),
                 .207+.012*breath-.291*wind-.078*check+.041*runSwing*cos(phase-.4),
                 -.15+.017*weight+(low?-.093:wide?.334:.147)*wind+.252*bind*ready-.061*dip+.085*shock+.028*runSwing*sin(2*phase-.51)];
       const target=bind?[.045,.326,.168]:low?[.109,.333,-.084]:wide?[-.147,.276,.106]:[.18,.304,.073];
       if(throwing){
         // Cock the wrist outside the cheek. The plant leads the shoulder,
         // followed by extension and a cross-body follow-through.
         relative=mix(relative,[-.17,-.216,.255],wind);
         relative=mix(relative,[.023,.318,.207],extend);
         relative=mix(relative,[.238,.22,-.148],f(.002,.298,.407,.896));
         relative=mix(relative,[-.09,-.241,-.196],retrieve);
       }else relative=mix(relative,target,extend);
       relative=add(relative,[-.14,-.125,.105],shock);
       relative=add(relative,[-.116,-.024,-.186],through);
    }else{
       relative=[.105+.071*weight+.043*wind+.106*push,.22+.041*breath+.073*wind-.395*push-.09*through-.178*runSwing*cos(phase-.49),-.174+.151*wind+.086*load-.061*push+.197*check+.031*runSwing*sin(phase)];
    }
    if(!i){
       relative=add(relative,[.126,-.09,.176],slip);
       relative=add(relative,[.061,.107,.116],recoil);
    }
    if(i)relative=add(relative,[-.164*W('body')-.092*readyG,.129*readyG-.143*shockG,.211*readyG+.077*W('brace')-.083*outG]);
    else relative=add(relative,[.123*leanG-.143*readyG,.142*readyG-.155*shockG,.31*readyG+.103*shockG+.051*restG]);
    // Keep the point in the line of travel and counterbalance with the
    // free hand, without swinging the spear like an ordinary walking arm.
    if(gait)relative=mix(relative,i&&move.armed?
      [-.095,.272+.021*cos(phase),-.037+.009*sin(2*phase)]:
      [s*.065,.246-s*.042*cos(phase),-.056+.012*sin(phase)],carry);
    // Let an empty hand settle after the last javelin leaves the grip.
    const empty=detail*!move.armed*(throwing?ease((u-.35)/.78):1)*(1-ready*.35)*(1-aw)*(1-carry);
    if(i&&empty)relative=mix(relative,[-.108,.133+.014*breath,-.291+.018*weight],empty);
    let palm=[.003*s,.009,-.039],target=add(sh,relative),alignment;
    const hand=spin?.hands[i];
    if(hand){
      // In bind space the palm runs along Y, fingers down -Z. Solve to
      // the shaft itself, offsetting the IK goal by that rotated socket.
      const edge=unit(cross([s*-.24,1,-.14],hand.across));
      alignment=[edge,hand.across,cross(edge,hand.across)];
      const socket=[-.016*s,.016,-.053];
      target=mix(target,sub(add(rib,hand.palm),rotate(alignment,socket)),spin.weight);
      palm=mix(palm,socket,spin.weight);
    }
    const result=limb('a'+i,'f'+i,'w'+i,sh,target,[s*(i?.86:.72),-.62,-.955]);
    let wrist=then(M['f'+i],basis(-.072*s,-.13-.129*extend,-s*.082));
    let close=i?(throwing?(move.armed?1-f(-.052,.01,.808,.95):1-ease((u+.052)/.062)):move.armed?1:0):0;
    if(hand){
      const x=unit(mix(wrist[0],alignment[0],spin.weight));
      const z=unit(cross(x,mix(wrist[1],alignment[1],spin.weight)));
      wrist=[x,cross(z,x),z];
      close=lerp(close,hand.grip,spin.weight);
    }
    M['w'+i]=wrist;
    for(let j=0;j<5;j++)R('digit'+i+j,basis(0,.104+close*(.366+.18*ready),(.18+.59*close)*s));
    let grip=fk(result.C,palm,wrist);
    if(hand)palms.push({grip,close,at:hand.at});
    if(i){
      let D=unit([-.172+.049*weight,.473+.052*sin(t*2.43),.862+.067*breath]);
      const forward=gait?[.045,.984,.171+.01*cos(phase)]:[.061,.912,.433];
      if(gait?.carry>0&&carry<1){
        // Interpolate the angle so the tip does not accelerate midway
        // through a long arc. Normalization cancels the shared sine divisor.
        const to=unit(forward),angle=Math.acos(max(-1,min(1,dot(D,to))));
        if(angle>1e-6)D=unit(add(mul(D,sin((1-carry)*angle)),to,sin(carry*angle)));
      }else D=unit(mix(D,forward,carry));
      const side=low?[-.72,.462,-.338]:bind?[-.409,.69,.693]:wide?[-.013,.716,.724]:[-.313,.884,.365];
      D=unit(mix(D,side,wind));
      let goal=bind?[.191,1.01,1.348]:low?[.174,1.659,.456]:wide?[-.174,1.699,1.069]:[.341,1.681,1.099];
      let aim=unit(sub(goal,grip));
      let line=f(-.399,-.051,bind?.001:.107,bind?.267:.689);
      D=unit(mix(D,aim,line));
      D=unit(mix(D,[-.742,.411,.657],shock));
      D=unit(mix(D,[-.937,.34,-.277],through));
      D=unit(add(D,[.016,-.007,.051],jolt));
      D=unit(add(D,[-.11,.04,.32],recoil));
      D=unit(add(D,[.238,.073,-.189],regain));
      if(aw)D=unit(mix(D,unit([-.58*sin(move.watch.head)-.084,.99,.053+.22*restG+.436*shockG-.206*outG]),readyG));

      if(throwing){
        D=unit(mix(D,[.13,.97,.178],wind));
        D=unit(mix(D,[.014,.992,.125],line));
        D=unit(mix(D,[.13,-.166,.98],retrieve));
      }
      const gripZ=low?.275:bind?.286:wide?.194:.153;
      let at=lerp(.284,gripZ,ready);
      if(spin){
        D=unit(mix(D,spin.D,spin.weight));
        at=lerp(at,hand.at,spin.weight);
        palms[1].at=at;
        // Keep the pivot on the bearing palm, including when a slow device
        // skips a handoff. Either hand can be the sole support.
        const other=add(palms[0].grip,D,at-palms[0].at);
        grip=mix(grip,other,spin.support);
      }
      // The windmill crosses the old up-vector; choose its rotation plane.
      const U=unit(cross(spin?[0,1,spin.weight-1]:[0,1,-1],D));
      const W=[U,cross(D,U),D];
      const o=sub(grip,rotate(W,[-.201,.084,at]));
      F.finery=[o,W];config.trace={gripWeight:close,tip:fk(o,[-.201,.084,1.272],W),grip,goal,root,shoulder:sh,wrist:result.C,elbow:result.B,axis:D};
    }
  }
  // Rebuild skinning transforms in the same model space as the original mesh.
  for(let j=0;j<bones.length;j++){
     const {name:k,parent,origin:o}=bones[j];
     if(k==='p')F[k]=[root,M.p];
     else if(!F[k]){
       let m=F[parent];
       let p=fk(m[0],sub(o,joint(parent)),m[1]);if(k==='r')p=rib;
       F[k]=[p,M[k]||then(m[1],ctrl[k]||id)]
     }
     const [a,B]=F[k],r=then(mapAxes,B),p=rotate(mapAxes,a),q=sub(p,rotate(r,o));
     for(let d=0;d<3;d++)palette.set([r[0][d],r[1][d],r[2][d],q[d]],j*12+d*4)
  }
  config.trace.feet=[F.b0[0],F.b1[0]];
  if(spin)config.trace.palms=palms;
 }

 function reaction(u,hit,failed=false,armor=false){
   // A late interception lifts the shaft before contact, slips to one
   // side, then yields to the regular hit (or the lighter armour jolt).
   const brace=failed?arc(u,0,.20,.25,.39):hit?0:arc(u,0,.26,.41,.83);
   const slip=failed?arc(u,.22,.37,.43,.81):0;
   const check=arc(u,.25,.36,.41,.88)*(armor?.43:hit?1:.28);
   const late=arc(u,.32,.6,.67,1),heel=hit&&!armor?arc(u,.34,.52,.65,1):0;
   return {weight:1,guard:brace,check,ease:late*.46,side:-check*.6,sway:0,brace,
     body:.39*brace-.41*check+.42*slip,hip:.17*brace,transfer:-.3*check,head:-.19*brace-.15*slip,
     pitch:.19*check-.08*late,late,feet:[[0,-.139*heel,.052*sin(P*heel),0,0],[0,0,0,0,0]]};
 }
 function sample(clip,t,{u=0,walk,gait,armed=true,mirror=false,evalin134=false,evalin136=false,ground,motion,motionTime,source_type,attemptedParry,armoredHit,brace}={}){
   const waiting=clip===0&&brace>0&&!walk&&!gait&&!motion;
   const watch=clip==='hit'||clip==='block'?reaction(u,clip==='hit',attemptedParry,armoredHit):waiting?reaction(.23,false):null;
   if(waiting)watch.weight=.58*brace;
   const move={id:typeof clip==='number'?clip:0,u,armed,walk,watch,mirror,evalin134,evalin136,ground,gait:clip===0?gait:null};
   if(clip===0&&armed&&!walk&&!gait&&motion==='spear-flourish'&&canUseMotion(motion,source_type)){
     move.flourish=spearFlourish(motionTime??t);
     t=move.flourish.time;
   }
   const air=clip===42&&u>0&&u<.22;
   // Reconstruct release even when a slow device skipped that exact frame.
   // The flying shaft must not inherit the wrist's downward follow-through.
   if(air)scoreEvalin(t-u,{...move,u:0});
   const start=air&&config.trace.grip;
   scoreEvalin(t,move);
   if(air){
     const velocity=[.19,13.2,1.66],D=unit(add(velocity,Z,-9.81*u));
     const U=unit(cross([0,1,-1],D)),W=[U,cross(D,U),D];
     const grip=add(add(start,velocity,u),Z,-4.905*u*u);
     const o=sub(grip,rotate(W,[-.201,.084,.153]));
     const r=then(mapAxes,W),j=keys.finery;
     const q=sub(rotate(mapAxes,o),rotate(r,bones[j].origin));
     for(let k=0;k<3;k++)palette.set([r[0][k],r[1][k],r[2][k],q[k]],12*j+4*k);
     config.trace.tip=add(grip,D,1.119);
   }
   return palette;
 }
 return {sample,get trace(){return config.trace;}};
}
