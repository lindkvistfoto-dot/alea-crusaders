// The combat clips contain skinning matrices in metres (Z up, -Y forward).
// 131 uses studio positions (Y up, +Z forward) and dual quaternions. Each
// binding pairs a studio anchor with the corresponding point in the combat
// bind pose, plus a fixed rotation between the two bones' rest directions.
// Keep the original grip, palm and boot contacts even when the rigs differ
// in forearm or shin length. Mirroring belongs to the actor, not the pose.
const unit=.096, floor=-16.49;
const bindings=[];
function bind(slot,parent,joint,rest=[0,0,0],target=[0,-floor*unit,0],rotation=[0,0,0,1],hinge=false){
  const [x,y,z]=target;
  bindings.push({slot:slot*8,parent:parent*8,joint:joint*12,rest,x,y:-z,z:y,rotation,hinge});
}
bind(0,-1,27);
bind(1,0,28);
bind(2,1,29);
bind(3,2,30);
bind(4,3,31);
bind(5,4,120);
bind(6,5,8);
// Upper arm and forearm corrections align the studio shoulder, elbow and
// wrist with the bent arms in Lyra 40. The left hand holds the staff.
bind(7,4,121);
bind(8,7,52,[1.402,-2.566,-.191],[.1284,1.3305,-.0218],[-.02653,-.01260,.09555,.99499]);
bind(9,8,52,[2.023,-5.027,-.343],[.2557,1.0593,-.0223],[-.02653,-.01260,.09555,.99499]);
bind(10,8,54,[2.616,-7.212,.076],[.272,1.0915,.231],[-.650,-.163,.066,.739]);
bind(11,10,125,[2.47,-8.19,.33],[.254096,1.092139,.314267],[-.599,-.059,-.066,.797]);
bind(27,4,122);
bind(28,27,32,[-1.402,-2.566,-.191],[-.1656,1.3305,.0176],[.02705,-.00141,-.08777,.99577]);
bind(29,28,32,[-2.023,-5.027,-.343],[-.2882,1.0593,-.0158],[.02705,-.00141,-.08777,.99577]);
bind(30,28,34,[-2.616,-7.212,.076],[-.30332,.86451,.15618],[-.25563,.08297,.07143,.96056]);
bind(31,30,144,[-2.616,-7.212,.076],[-.30332,.86451,.15618],[-.195,.2253,.0684,.9521]);
bind(47,0,139,[.904,-7.248,-.211],[.0682,.935,-.0025],[-.06415,.00010,.02250,.99769]);
bind(48,47,141);
bind(49,48,5,[1.082,-15.757,-.096],[.1011,.07,-.009],[.07743,.00142,-.00551,.99698]);
bind(50,49,3);
bind(51,0,140,[-.904,-7.248,-.211],[-.1048,.935,.0024],[-.06381,.00221,.00526,.99795]);
bind(52,51,158);
bind(53,52,2,[-1.082,-15.757,-.096],[-.101,.07,-.009],[.08288,-.00223,.01985,.99636]);
bind(54,53,0);

// Keep each finger attached at its actual 131 knuckle. Lyra 40's finger
// pivots assume different phalanx lengths and hand proportions, so only
// transfer their rotations. Index through little finger curl around the
// shaft in the bind pose and then follow the live grasp/release.
const knuckles=[
  [2.66,-7.48,.39, 2.49,-7.55,.61, 2.36,-7.77,.84],
  [2.76,-8.07,.60, 2.70,-8.31,.66, 2.56,-8.48,.71],
  [2.79,-8.13,.37, 2.68,-8.44,.41, 2.51,-8.64,.46],
  [2.78,-8.14,.19, 2.69,-8.42,.21, 2.52,-8.58,.25],
  [2.72,-8.12,.01, 2.63,-8.30,.02, 2.50,-8.40,.04]
];
function fingers(hand,side,source){
  const [x,y,z,w]=bindings.find(b=>b.slot===8*hand).rotation;
  for(let f=0;f<5;f++){
    for(let k=0;k<3;k++){
      const n=f*3+k,i=hand+1+n;
      const point=knuckles[f].slice(k*3,k*3+3);
      point[0]*=side;
      const angle=side===1&&f>0?[0,-.29,-.83][k]:0;
      const s=Math.sin(angle*.5),c=Math.cos(angle*.5);
      bind(i,k===0?hand:i-1,source[n],point,[0,0,0],
        [c*x+s*z,c*y+s*w,c*z-s*x,c*w-s*y],true);
    }
  }
}
fingers(11,1,[138,137,136,124,123,127,126,128,130,129,131,134,132,133,135]);
fingers(31,-1,[157,156,155,143,142,146,145,147,149,148,150,154,151,153,152]);

export function retarget(rows,out){
  for(const {slot:i,parent:p,joint:j,rest,x,y,z,rotation,hinge} of bindings){
    const a=rows[j],b=rows[j+1],c=rows[j+2];
    const d=rows[j+4],e=rows[j+5],f=rows[j+6];
    const g=rows[j+8],h=rows[j+9],k=rows[j+10];
    // Choose the largest quaternion coordinate. At large angles the
    // scalar component can cross zero, especially in the release pose.
    let u,v,r,s;
    if(a+e+k>0){u=h-f;v=c-g;r=d-b;s=1+a+e+k;}
    else if(a>e&&a>k){u=1+a-e-k;v=b+d;r=c+g;s=h-f;}
    else if(e>k){u=b+d;v=1+e-a-k;r=f+h;s=c-g;}
    else{u=c+g;v=f+h;r=1+k-a-e;s=d-b;}
    // Change basis to (x,z,-y) and compose with the rest rotation.
    const [l,m,n,o]=rotation;
    let qx=s*l+u*o+r*n+v*m,qy=s*m+r*o-v*l-u*n,
        qz=s*n-v*o+u*m-r*l,qw=s*o-u*l-r*m+v*n;
    // A vertex blends up to four joints. Keep each chain in one
    // hemisphere to prevent cancellation at the elbow and shoulder.
    const reverse=p>=0&&qx*out[p]+qy*out[p+1]+qz*out[p+2]+qw*out[p+3]<0;
    const gain=(reverse?-1:1)/Math.sqrt(qx*qx+qy*qy+qz*qz+qw*qw);
    qx*=gain;qy*=gain;qz*=gain;qw*=gain;
    const [X,Y,Z]=rest;
    const dx=2*(qy*Z-qz*Y),dy=2*(qz*X-qx*Z),dz=2*(qx*Y-qy*X);
    let tx,ty,tz;
    if(hinge){
      const U=out[p],V=out[p+1],W=out[p+2],S=out[p+3];
      const A=out[p+4],B=out[p+5],C=out[p+6],D=out[p+7];
      const I=V*Z-W*Y,J=W*X-U*Z,K=U*Y-V*X;
      tx=2*(S*(I+A)+V*(K+C)-W*(J+B)-D*U)-(qw*dx+qy*dz-qz*dy);
      ty=2*(S*(J+B)+W*(I+A)-U*(K+C)-D*V)-(qw*dy+qz*dx-qx*dz);
      tz=2*(S*(K+C)+U*(J+B)-V*(I+A)-D*W)-(qw*dz+qx*dy-qy*dx);
    }else{
      tx=(a*x+b*y+c*z+rows[j+3])/unit-(X+qw*dx+qy*dz-qz*dy);
      ty=(g*x+h*y+k*z+rows[j+11])/unit+floor-(Y+qw*dy+qz*dx-qx*dz);
      tz=-(d*x+e*y+f*z+rows[j+7])/unit-(Z+qw*dz+qx*dy-qy*dx);
    }
    out[i]=qx;out[i+1]=qy;out[i+2]=qz;out[i+3]=qw;
    out[i+4]=.5*(tx*qw+ty*qz-tz*qy);
    out[i+5]=.5*(ty*qw+tz*qx-tx*qz);
    out[i+6]=.5*(tz*qw+tx*qy-ty*qx);
    out[i+7]=-.5*(tx*qx+ty*qy+tz*qz);
  }
  // Sleeve weights follow the two forearms.
  out.copyWithin(55*8,30*8,31*8);
  out.copyWithin(56*8,10*8,11*8);
  return out;
}
