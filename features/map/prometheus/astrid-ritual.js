// Astrid 86 and MAX use the same metre-scale skin and rigid armour frames.
// Always start at pose(1). The player owns time, equipped kit and mirroring.
import {turn} from './rig-turn.js';
import {astridTorso} from './astrid-torso.js';
import {swordStance} from './sword-body.js';

export const rituals=[
  {id:'victory',label:'Segergest',duration:4.8,peak:2.3},
  {id:'air-path',label:'Luftväg',duration:4.4,peak:3.3}
];

const span=(start,end)=>Array.from({length:1+end-start},(_,i)=>i+start);
const zero=[0,0,0];
const head=[5,6,67,68,69];
const chest=[.0048,1.0079,-.0458],neck=[.006,1.454,.041];
const right={
  shoulder:[-.16784,1.33905,.04149],elbow:[-.4253,1.2781,.1277],wrist:[-.41419,1.4169,.35522],
  arm:[...span(28,46),70,75],lower:[...span(30,46),70,75],hand:[...span(31,46),70],
  cap:[73,74],collar:[27],fold:[29]
};
const left={
  shoulder:[.17758,1.32932,.03254],elbow:[.28968,1.08129,-.02608],wrist:[.38893,.86598,.09184],
  arm:[...span(8,26),72],lower:[...span(10,26),72],hand:span(11,26),fold:[9]
};

// Beats in seconds. First three triples are hip displacement, chest and
// gaze, then shoulder, elbow and wrist rotation vectors for each arm.
// Each key was posed against the frame-one skin, including weapon sockets.
// Rotate the rigid attachments with the hands to retain their full length.
const rest=[0,zero,zero,zero,zero,zero,zero,zero,zero,zero,0];
const triumph=[
  rest,
  // Cast the point wide to clear the shield.
  [.34,[-.021,-.021,-.016],[.045,.14,.025],[.09,-.19,-.02],
   [.222,-.113,.007],[.096,-.023,.53],[.429,-.007,.051],
   [.196,-.928,.322],[-.747,.251,-.819],zero,0],
  // Bow into the weight of the blade, then bring the hilt to the heart.
  [.82,[.024,-.092,.052],[.266,-.12,.05],[.107,.11,-.016],
   [.681,.315,.317],[.132,-.041,-.012],[-.029,0,0],
   [-.008,-.615,.461],[-1.139,.105,-1.228],zero,0],
  [1.13,[.033,-.104,.065],[.185,-.17,.085],[-.279,.13,.025],
   [.704,.414,.141],[.035,.015,-.349],[-.186,-.003,-.03],
   [-.105,-.63,.464],[-1.09,.125,-1.197],zero,.008],
  // Legs and eyes lead, then drive the sword skyward. Shoulder blade
  // glides up the rib cage just before the arm passes the eye line.
  [1.33,[.017,-.048,.036],[.017,-.058,.044],[-.36,-.055,.019],
   [.285,.514,-.115],[.011,.083,-.178],[.029,.003,-.019],
   [-.05,-.621,.447],[-1.093,.138,-1.12],zero,.026],
  [1.485,[-.008,.009,.005],[-.144,.087,-.064],[-.303,-.226,.022],
   [-.051,.081,-.697],[.076,.451,.658],[-.048,-.016,.129],
   [.137,-.756,.405],[-1.02,.087,-1.092],zero,.047],
  [1.705,[-.032,.033,-.02],[-.267,.183,-.173],[-.316,-.42,.098],
   [-.067,-.477,-1.162],[.012,-.112,1.115],[.766,-.039,.128],
   [.301,-.653,.52],[-1.068,.048,-1.028],zero,.058],
  // Catch the load, extend and hold. Return attention to the battlefield.
  [1.9,[-.025,.016,-.016],[-.202,.15,-.119],[-.35,-.405,.093],
   [-.02,-.396,-1.105],[.037,-.151,1.059],[.698,-.033,.117],
   [.22,-.721,.474],[-.965,.082,-.987],zero,.048],
  [2.35,[-.018,.027,-.004],[-.221,.155,-.145],[-.31,-.34,.116],
   [-.067,-.477,-1.165],[.012,-.112,1.115],[.762,-.039,.128],
   [.142,-.733,.491],[-1.151,.066,-1.107],zero,.056],
  [3.18,[.007,.018,.016],[-.186,.104,-.131],[.015,.042,.11],
   [-.064,-.434,-1.161],[.031,-.133,1.091],[.741,-.031,.126],
   [.103,-.602,.496],[-1.161,.132,-1.154],zero,.055],
  [3.56,[.024,.019,.027],[-.162,.09,-.115],[.032,.139,.08],
   [-.031,-.404,-1.082],[.069,-.116,1.02],[.651,-.024,.124],
   [.012,-.632,.452],[-1.138,.108,-1.175],zero,.041],
  [4.06,[.035,-.023,.045],[.051,-.02,-.021],[-.058,.196,.012],
   [.114,-.205,-.595],[.059,.331,1.033],[.288,-.031,.162],
   [-.026,-.677,.412],[-1.128,.121,-1.108],zero,.008],
  [4.44,[.009,-.012,.013],[.057,-.041,.033],[-.053,.066,-.017],
   [.214,-.089,.08],[.074,.12,.19],[.101,-.019,.032],
   [.091,-.36,.137],[-.611,.149,-.419],zero,0],
  [4.8,...rest.slice(1)]
];

const holdStart=3.24;
const breathPhase=t=>(t-holdStart)*Math.PI*2/2.72;
const gather=[
  rest,
  // Sink and fan the hands low before turning the palms into the wind.
  [.61,[.018,-.082,.041],[.256,-.127,.074],[.23,.118,-.09],
   [.981,.151,.349],[.377,-.562,-.307],[-.44,-.458,.227],
   [.135,-.484,.335],[-.472,.255,-.419],[-.214,.286,.52],0],
  [1.16,[-.017,-.053,-.023],[.036,-.1,.053],[.242,-.169,-.063],
   [.652,-.134,.34],[.146,-.477,.931],[-.436,-.027,.133],
   [-.028,-.106,.496],[-.608,1.364,-.791],[-.245,.217,.116],0],
  [1.57,[-.038,.014,-.046],[-.168,.085,-.032],[.218,-.046,-.016],
   [.176,-.082,.213],[.104,-.242,.71],[.023,-.048,.102],
   [-.537,-.031,.66],[-.735,1.129,-.864],[.198,.373,.068],.015],
  // Opposed spirals: the sword palm crests first, then dips below the orb.
  [1.95,[-.011,-.016,.004],[-.065,.104,-.075],[.314,-.085,.06],
   [-.026,.269,.013],[.067,-.04,.339],[.067,-.473,.326],
   [-.626,-.387,.537],[-.788,.757,-.904],[-.054,.365,.327],.013],
  [2.32,[.038,-.049,.056],[.111,.042,-.067],[.262,-.079,.062],
   [.047,.597,.042],[-.138,-.345,-.833],[.278,-.472,.142],
   [-.513,-.711,.224],[-.798,.384,-.822],[-.419,.351,.685],.008],
  [2.84,[.014,-.036,.051],[.064,-.054,.039],[.226,.022,-.024],
   [.541,.565,.323],[.116,-.111,-.126],[-.596,-.568,.353],
   [-.842,-.602,.516],[-.899,-.234,-.24],[.294,.464,.519],0],
  [holdStart,[.004,-.016,.033],[.01,-.023,.018],[.22,.013,-.009],
   [.375,.515,.251],[.046,-.134,-.221],[-.398,-.609,.35],
   [-.857,-.603,.54],[-.863,-.109,-.302],[.231,.453,.54],0]
];

// The hand is skinned all the way to each fingertip. These are the three
// knuckle centres and inverse flexion for each finger, distal bends last.
// Undo only part of the curl: leave a hollow in each palm around the air.
const fingers=[
  [12,[.384,.853,.145,-.07,0,-.01],[.37,.85,.168,-.08,0,-.01],[.36,.83,.196,-.064,0,-.008]],
  [15,[.402,.805,.182,-.251,.157,.2],[.397,.787,.192,-.036,.128,.365],[.382,.774,.199,-.015,.055,.167]],
  [18,[.406,.795,.161,-.118,.158,.316],[.398,.768,.171,-.034,.208,.47],[.377,.755,.176,-.019,.094,.224]],
  [21,[.41,.788,.14,-.004,.178,.436],[.4,.766,.149,-.031,.261,.51],[.379,.756,.15,-.02,.106,.214]],
  [24,[.406,.783,.121,.074,.193,.518],[.397,.768,.125,-.033,.307,.542],[.384,.764,.124,-.013,.126,.227]],
  [32,[-.404,1.455,.378,-.072,.029,.173],[-.388,1.474,.384,-.193,.035,.133],[-.367,1.487,.412,-.135,.119,.055]],
  [35,[-.404,1.477,.437,-.124,-.513,.285],[-.39,1.482,.449,.055,-.824,.109],[-.373,1.485,.442,.038,-.649,.06]],
  [38,[-.404,1.454,.442,-.015,-.656,.161],[-.383,1.457,.457,.126,-.987,.146],[-.364,1.458,.445,.068,-.747,.112]],
  [41,[-.404,1.432,.445,.077,-.691,.07],[-.384,1.436,.459,.125,-.909,.159],[-.366,1.435,.448,.056,-.704,.146]],
  [44,[-.398,1.412,.444,.15,-.51,.012],[-.385,1.415,.455,.1,-.809,.194],[-.373,1.413,.452,.044,-.626,.156]]
].flatMap(([start,...rows])=>rows.map(([x,y,z,a,b,c],i)=>[
  span(start+i,start+2),[x,y,z],[a,b,c],(start%20-12)/3
]).reverse());

const clamp=u=>Math.max(0,Math.min(1,u));
const smooth=u=>(u=clamp(u),u*u*(3-2*u));
// Shape-preserving Hermite tangents. Keep momentum through passing poses,
// while holding a true zero velocity at the ends of the clip.
function interpolate(track,t){
  let i=0;
  while(i<track.length-2&&track[i+1][0]<t)i++;
  const a=track[i],b=track[i+1],d=b[0]-a[0],u=clamp((t-a[0])/d);
  const c=track[i-1]||a,e=track[i+2]||b;
  function slope(x,y){
    return x*y<=0?0:2*x*y/(x+y);
  }
  function value(k,j){
    const read=p=>j===undefined?p[k]:p[k][j];
    const x=read(a),y=read(b);
    const v=(y-x)/d;
    const start=c===a?0:slope((x-read(c))/(a[0]-c[0]),v);
    const end=b===e?0:slope(v,(read(e)-y)/(e[0]-b[0]));
    return x+(y-x)*smooth(u)+d*u*(1-u)*((1-u)*start-u*end);
  }
  return a.map((v,k)=>Array.isArray(v)?v.map((_,j)=>value(k,j)):value(k));
}

function conjure(t){
  const pose=interpolate(gather,t);
  const x=breathPhase(t),w=smooth((t-holdStart)/.42);
  const roll=w*Math.sin(x),lift=w*(Math.cos(x)-1);
  pose[1][0]+=.009*roll;
  pose[1][1]+=.006*lift;
  pose[2][1]+=.03*roll;
  pose[3][0]+=.022*lift;
  pose[3][1]-=.028*roll;
  pose[4][0]-=.12*roll;
  pose[5][2]-=.08*roll;
  pose[6][0]+=.12*roll;
  pose[7][0]+=.112*roll;
  pose[8][1]-=.08*roll;
  pose[9][0]-=.11*roll;
  return pose;
}
function arm(m,a,upper,lower,wrist,rise=0){
  turn(m,a.hand,a.wrist,wrist,1);
  turn(m,a.lower,a.elbow,lower,1);
  turn(m,a.fold,a.elbow,lower,.45);
  turn(m,a.arm,a.shoulder,upper,1,rise);
  if(a.cap){
    turn(m,a.cap,a.shoulder,upper,.54,rise);
    turn(m,a.collar,[0,1.361,.038],[0,0,-4*rise],1,rise*.29);
  }
}
function gesture(m,pose){
  const [,shift,lean,look,r1,r2,r3,l1,l2,l3,rise]=pose;
  arm(m,right,r1,r2,r3,rise);
  arm(m,left,l1,l2,l3);
  turn(m,head,neck,look,1);
  turn(m,astridTorso,chest,lean,1);
  swordStance(m,1,shift);
}

function look(m,pitch,yaw,converge=0){
  turn(m,[68],[-.0263,1.5733,.1465],[pitch,yaw+converge,0],1);
  turn(m,[69],[.0371,1.5733,.1465],[pitch,yaw-converge,0],1);
}
export function astridRitual(m,id,seconds){
  const t=Number.isFinite(seconds)?Math.max(seconds,0):0;
  if(!t)return;
  if(id==='victory'&&t<rituals[0].duration){
    // Gaze lifts ahead of the blade and comes level before the recovery.
    const gaze=.11*smooth(t/.55)-.25*smooth((t-.75)/.49)+.14*smooth((t-2.37)/.7);
    look(m,gaze,-.08*(smooth((t-.7)/.63)-smooth((t-2.4)/.55)));
    gesture(m,interpolate(triumph,t));
  }else if(id==='air-path'){
    look(m,.178*smooth(t/.6),0,.05*smooth((t-1.6)/.98));
    for(const [chain,pivot,angle,index] of fingers){
      const fan=smooth((t-.18-index*.052)/.63);
      const curl=smooth((t-1.6)/1.17)*(.18+.05*Math.sin(3*t-index*.5));
      turn(m,chain,pivot,angle,fan*(.95-curl-index*.014));
    }
    gesture(m,conjure(t));
  }
}

// Palm centres in the authored bind pose. For a character on sloping
// terrain, read the finished palette so the vortex follows the same tilt.
export function airFocus(seconds,m){
  if(!m){
    // Sample the hand transforms alone when seeking outside the renderer.
    m=new Float32Array(76*16);
    for(const j of [11,31])for(let i=0;i<16;i+=5)m[j*16+i]=1;
    gesture(m,conjure(Number.isFinite(seconds)?Math.max(0,seconds):0));
    return midpoint(m,[.391,.816,.131],[-.403,1.444,.412]);
  }
  return midpoint(m,[.4116,.85129,.02129],[-.40444,.8523,.03348]);
}

function midpoint(m,left,right){
  const at=(j,[x,y,z],r)=>{
    const i=16*j+r;
    return x*m[i]+y*m[i+4]+z*m[i+8]+m[i+12];
  };
  return [0,1,2].map(r=>(at(11,left,r)+at(31,right,r))*.5);
}

// MAX portrait. Time, brow, eye tension, lip tension, open jaw, recovery,
// hair frame. Retiming just the strands lets the braids trail the movement
// without bringing in the original strike's gaze, sleeves or shoulder pads.
const saluteFace=[
  [0,0,0,0,0,0,1],
  [.86,.36,.19,.57,.05,.05,73],
  [1.32,.69,.38,.84,.025,0,89],
  [1.59,.73,.77,.24,.68,0,100],
  [1.86,.52,.62,.11,.755,0,109],
  [2.41,.3,.28,.05,.49,.09,123],
  [3.18,.18,.09,.16,.085,.24,137],
  [4.1,.28,.16,.23,.22,.07,166],
  [4.8,0,0,0,0,0,193]
];
const windFace=[
  [0,0,0,0,0,0,1],
  [.62,.34,.1,.22,.12,.08,52],
  [1.47,.24,.12,.06,.47,.02,89],
  [2.14,.47,.31,.52,.06,0,104],
  [2.71,.68,.44,.28,.38,.03,120],
  [holdStart,.48,.21,.2,.13,.06,106]
];
export function ritualExpression(id,t,weights){
  const track=id==='victory'?saluteFace:id==='air-path'?windFace:null;
  if(!track||!Number.isFinite(t)||t<0)return;
  let [,focus,eyes,lips,breath,recovery,hair]=interpolate(track,t);
  if(track===windFace&&t>holdStart){
    const x=breathPhase(t);
    breath+=.094*(1-Math.cos(x));
    hair+=smooth((t-holdStart)/.42)*(7*Math.sin(2*x)+3*Math.sin(4.5*x));
  }
  Object.assign(weights,{focus,eyes,lips,breath,recovery});
  return hair;
}
