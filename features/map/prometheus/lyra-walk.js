import {combatStep} from './combat-walk.js';
import {support,bend} from './lyra-stance.js';

// Lyra 40 stores final skinning matrices in metres, with -Y forward and Z
// up. Rotate a group in the sampled pose so its fingers and props follow.
function hinge(m,first,last,y,z,angle,dx=0,dy=0,dz=0){
  const c=Math.cos(angle),s=Math.sin(angle);
  dy+=y*(1-c)+s*z;
  dz+=z*(1-c)-s*y;
  for(let i=12*first;i<=12*last;i+=12){
    for(let k=i+4;k<i+8;k++){
      const a=m[k],b=m[k+4];
      m[k]=c*a-s*b;m[k+4]=s*a+c*b;
    }
    m[i+3]+=dx;m[i+7]+=dy;m[i+11]+=dz;
  }
}

// Probe the actual combat pose after every clip, including a staff thrust.
// The studio boots and the field boots use the same floor at bind Z = 0.
export function lyraStance(m,ground){
  function side(x,upper,lower,foot){
    function point(j,y,z){
      const at=k=>m[k]*x+m[k+1]*y+m[k+2]*z+m[k+3],i=j*12;
      return [at(i),at(i+8),-at(i+4)];
    }
    return support(ground,point(upper,0,.92),point(lower,-.09,.49),point(foot,0,.12));
  }
  const left=side(.126,139,141,3),right=side(-.126,140,158,0);
  if(!left.rise&&!right.rise)return 0;
  // Lower the pelvis once if either leg would overextend. Keep every
  // upper-body anchor, including the staff and the casting hand, together.
  const drop=Math.min(left.drop,right.drop);
  if(drop)for(let j=6;j<160;j++){
    if(j<139||j>141&&j!==158)m[12*j+11]+=drop;
  }
  function move(j,[angle,y,z]){hinge(m,j,j,0,0,angle,0,-z,y);}
  function apply(leg,upper,lower,foot){
    const pose=bend(leg,drop);
    move(upper,pose.upper);
    move(lower,pose.lower);move(foot+2,pose.lower);
    move(foot,pose.boot);move(foot+1,pose.boot);
  }
  apply(left,139,141,3);apply(right,140,158,0);
  return drop;
}

// Idle joint centres (Y,Z): hip (0,.92), knee (-.09,.49), ankle (0,.12).
// Solve in the sagittal plane, keeping the support boot fixed on the floor.
const thigh=Math.hypot(.09,.43),shin=Math.hypot(.09,.37);
const thighRest=Math.atan2(-.09,.43),shinRest=Math.atan2(.09,.37);
function leg(m,left,gait,sway,drop){
  const {phase,stride,weight}=gait;
  const {z,lift,roll}=combatStep(phase+(left?0:.5),stride);
  const reach=-weight*z,tilt=weight*roll;
  const rise=.072*weight*lift+(tilt>0 ? .20 : -.08)*Math.sin(tilt);
  const height=.8+drop-rise,d=Math.hypot(reach,height);
  const bend=Math.acos(Math.min(1,(thigh*thigh+d*d-shin*shin)/(2*d*thigh)));
  const angle=Math.atan2(reach,height)-bend;
  const kneeY=thigh*Math.sin(angle),kneeZ=.92+drop-thigh*Math.cos(angle);
  const shinAngle=Math.atan2(reach-kneeY,kneeZ-.12-rise);
  const foot=left?3:0,knee=left?141:158,upper=left?139:140;
  hinge(m,upper,upper,0,.92,angle-thighRest,sway,0,drop);
  hinge(m,knee,knee,-.09,.49,shinAngle-shinRest,sway*.5,kneeY+.09,kneeZ-.49);
  hinge(m,foot+2,foot+2,-.09,.49,shinAngle-shinRest,sway*.5,kneeY+.09,kneeZ-.49);
  hinge(m,foot,foot+1,0,.12,tilt,0,reach,rise);
  return {knee:kneeY+.09,dz:kneeZ-.49,upper:angle-thighRest,lower:shinAngle-shinRest};
}

// Front/back pairs of cloth joints, from belt to hem. The middle panels
// interpolate between both legs so the fabric can span a full stride.
const bands=[
  [79,81,73,75,77,83],[84,85,88,87,89,86],[93,94,90,91,92,95],
  [98,99,96,97,101,100],[102,103,106,105,107,104],
  [108,109,112,111,113,110],[114,115,118,117,119,116]
];
function robe(m,left,right,sway,drop){
  for(let i=72;i<84;i+=2){m[12*i+3]+=sway;m[12*i+11]+=drop;}
  for(let row=0;row<bands.length;row++){
    // Keep the drape continuous across the legs, loosening at the hem.
    const bend=Math.max(0,Math.min(1,(row-2)*.5));
    const spread=.42-.05*Math.max(0,row-3);
    const l=left.upper+(left.lower-left.upper)*bend;
    const r=right.upper+(right.lower-right.upper)*bend;
    for(let k=0;k<6;k++){
      const joint=bands[row][k];
      const t=k<2 ? .5+spread : k<4 ? .5-spread : .5;
      const y=right.knee+t*(left.knee-right.knee);
      const z=right.dz+t*(left.dz-right.dz);
      hinge(m,joint,joint,-.09,.49,r+t*(l-r),sway,y,z);
    }
  }
}

export function lyraWalk(m,gait,mirror){
  if(mirror)gait={...gait,phase:gait.phase+.5};
  const {phase,weight:w,look=0,carry=w}=gait,t=phase*2*Math.PI;
  const sway=w*.024*Math.sin(t),drop=-w*(.056+.009*Math.cos(2*t));
  const left=leg(m,true,gait,sway,drop),right=leg(m,false,gait,sway,drop);
  robe(m,left,right,sway,drop);

  // Raise the casting palm, supporting the staff with the opposite arm.
  const guard=-carry*(.95+.11*Math.cos(t)),staff=-carry*(.065-.055*Math.cos(t));
  // Joint 36 is a vertex of the right skirt, adjacent to joints 73/88.
  hinge(m,33,35,.01,1.05,guard);
  hinge(m,37,51,.01,1.05,guard);
  hinge(m,142,157,.01,1.05,guard);
  hinge(m,32,35,0,1.35,-.22*carry);
  hinge(m,37,51,0,1.35,-.22*carry);
  hinge(m,142,157,0,1.35,-.22*carry);
  hinge(m,53,71,.03,1.09,staff);
  hinge(m,123,138,.03,1.09,staff);
  hinge(m,159,159,.03,1.09,staff);
  const lean=w*.082;
  hinge(m,6,71,0,.92,lean,sway,0,drop);
  hinge(m,120,138,0,.92,lean,sway,0,drop);
  hinge(m,142,157,0,.92,lean,sway,0,drop);
  hinge(m,159,159,0,.92,lean,sway,0,drop);
  if(look){
    const yaw=look*w*(mirror?-1:1),c=Math.cos(yaw),s=Math.sin(yaw);
    const x=sway-.016,y=-.013-.57*Math.sin(lean);
    for(let j=6;j<=26;j++){
      const i=12*j;
      for(let k=i;k<i+4;k++){
        const a=m[k],b=m[k+4];
        m[k]=c*a-s*b;m[k+4]=s*a+c*b;
      }
      m[i+3]+=x*(1-c)+s*y;m[i+7]+=y*(1-c)-s*x;
    }
  }
}
