// 129D. Shader fragments for the existing point-like fire contribution.
// The neutral studio and daytime variants never include these instructions.
// All directions are evaluated in the original, static model's Pixi coordinates.
export const fireStrands=`
 float emberTH=dot(N0,normalize(toEye+torch0));
 float emberLobe=exp(-32.0*emberTH*emberTH);
 vec3 emberFiber=flame0*(.042*ambient0*sideHair*emberLobe*vDetail.w);
`
export const fireOpaque=`
 float emberNH=max(0.,dot(N0,normalize(toEye+torch0)));
 float emberQ=q4+.027;
 float emberD=1.+(emberQ-1.)*emberNH*emberNH;
 float emberArea=.215*emberQ/(emberD*emberD);
 vec3 emberSpec=flame0*specColor*(emberArea*nl0*min(1.0,.13+1.6*ambient0)/(.63+.37*nv0));
`
// Reflection of an elongated warm emitter in the cornea. Angular half-widths
// include the finite source extent and roughness. Pixel derivatives integrate
// a subpixel highlight as the distance changes, keeping the energy bounded.
// 0.02218 is the normal incidence reflectance for Lyra 08's 1.35 corneal IOR.
export const fireCornea=`
 vec3 emberX=normalize(cross(torch0,vec3(0.,1.,0.))+vec3(0.00000001));
 vec3 emberY=cross(emberX,torch0);
 vec2 emberSlope=vec2(dot(reflected0,emberX),dot(reflected0,emberY));
 vec2 emberDx=dFdx(emberSlope);
 vec2 emberDy=dFdy(emberSlope);
 vec2 emberVariance=vec2(.0036,.0121);
 vec2 emberFoot=emberVariance+(emberDx*emberDx+emberDy*emberDy)/12.;
 float emberWeight=sqrt((emberVariance.x*emberVariance.y)/(emberFoot.x*emberFoot.y));
 float emberShape=exp(-.5*dot(emberSlope,emberSlope/emberFoot))*smoothstep(.75,.95,dot(reflected0,torch0));
 float emberF=.02218+.97782*crest0;
 float emberHit=material.flame*emberShape*emberWeight*emberF;
`
