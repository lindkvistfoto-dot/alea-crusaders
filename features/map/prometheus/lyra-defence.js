// Lyra 40 model space, metres, Z up and -Y forward. The same palette
// supplies the studio retarget, the equipped staff and the compact rig.
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const arc=(t,a,b,c,d)=>ease((t-a)/(b-a))*ease((d-t)/(d-c));

// Rotate two rows of every affected skinning matrix, including the
// translation column. The pivot stays in the sampled breathing pose.
function turn(m,groups,joint,x,y,z,angle,lateral=false){
  if(!angle)return;
  const axis=lateral?0:4;
  const point=i=>m[i]*x+m[i+1]*y+m[i+2]*z+m[i+3];
  const a=point(12*joint+axis),b=point(12*joint+8);
  const c=Math.cos(angle),s=Math.sin(angle),da=a*(1-c)+s*b,db=b*(1-c)-s*a;
  for(let n=0;n<groups.length;n+=2){
    for(let i=12*groups[n];i<=12*groups[n+1];i+=12){
      for(let k=0;k<4;k++){
        const u=m[i+axis+k],v=m[i+8+k];
        m[i+axis+k]=c*u-s*v;
        m[i+8+k]=s*u+c*v;
      }
      m[i+axis+3]+=da;m[i+11]+=db;
    }
  }
}

// The staff is joint 159. Rotate it with all five fingers, then the
// forearm and shoulder. Joint 36 belongs to the skirt, not the free arm.
const grip=[55,71,123,138,159,159];
const elbow=[53,71,123,138,159,159];
const arm=[52,71,123,138,159,159];
const free=[33,35,37,51,142,157];
const upper=[6,35,37,71,120,138,142,157,159,159];
const head=[6,26];

export function lyraDefence(m,staff,brace){
  const dt=staff?.dt;
  const block=staff?.block,failed=staff?.failed,soft=block||staff?.armor;
  // A failed attempt loses the line just before contact. On a confirmed
  // block the shaft stays across the chest until after the weight lands.
  const catchBlade=failed?arc(dt,-445,-146,-102,72):block?arc(dt,-485,-87,112,667):0;
  const lift=Math.max(catchBlade,.49*(brace||0));
  const slip=failed?arc(dt,-106,42,110,497):0;
  const jolt=staff?arc(dt,-15,78,135,572)*(soft?.43:1):0;
  const flinch=staff?arc(dt,13,103,166,548)*(soft?.45:1):0;
  if(!lift&&!slip&&!jolt&&!flinch)return;
  turn(m,grip,125,.2541,-.3143,1.0921,1.08*lift-.31*slip,true);
  turn(m,grip,54,.272,-.231,1.0915,.40*lift+.10*slip);
  turn(m,elbow,52,.2557,.0223,1.0593,.40*lift+.37*slip);
  turn(m,arm,52,.1284,.0218,1.3305,-.79*lift-.24*slip+.09*jolt);
  turn(m,free,32,-.2882,.0158,1.0593,-.87*lift-.48*jolt-.15*slip);
  turn(m,upper,27,0,0,.92,.07*lift-.21*jolt);
  turn(m,head,8,-.0164,-.0132,1.49,.12*flinch-.055*lift);
}

// A second reach, a glance at the free palm, then the shoulders settle.
// A fumble throws the upper body away from the ignition point.
export function lyraFalter(m,{t,tremor,flash,fumble}){
  const catchIt=arc(t,.03,.19,.24,.49);
  const flinch=fumble?arc(t,0,.112,.18,.61):0;
  const sag=arc(t,.22,.59,.78,1.19);
  const glance=arc(t,.075,.36,.67,1.09);
  turn(m,free,32,-.2882,.0158,1.0593,.058*tremor-.29*catchIt+.39*flinch);
  turn(m,arm,52,.1284,.0218,1.3305,.035*tremor+.11*sag-.16*flash);
  turn(m,upper,27,0,0,.92,.106*sag-.26*flinch);
  turn(m,head,8,-.0164,-.0132,1.49,.22*glance-.19*flinch);
  turn(m,head,8,-.0164,-.0132,1.49,.11*glance+.06*sag*Math.sin(17*t),true);
}
