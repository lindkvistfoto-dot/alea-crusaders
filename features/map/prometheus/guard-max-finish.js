// These material stages follow the portrait bit. Use its bind coordinate and
// grain, keeping wear stationary even when a guard is mirrored or struck.
function treatment(name,gpu){
  const f=gpu?'let':'float',v=gpu?'let':'vec3',rgb=gpu?'vec3<f32>':'vec3';
  const position=gpu?'input.vAleaBind':'vAleaBind';
  const body={
    bone:`
      ${f} lightness=dot(albedo,${rgb}(0.23,0.68,0.09));
      ${f} ivory=smoothstep(0.026,0.34,lightness);
      ${f} stain=aleaGrain(p*${rgb}(94.0,41.0,94.0));
      ${f} scale=1.0-smoothstep(0.001,0.005,length(${gpu?'dpdx':'dFdx'}(p))+length(${gpu?'dpdy':'dFdy'}(p)));
      ${f} cracks=(1.0-smoothstep(0.004,0.035,abs(stain+0.13)))*scale;
      ${v} aged=mix(${rgb}(0.48,0.29,0.15),${rgb}(1.19,1.08,0.89),ivory);
      albedo*=aged*(1.0-0.32*cracks*ivory);
      fresnelF0*=0.17+0.23*ivory;
      f90=0.18;
      // The socket lining is part of the skull, behind the orbital rims.
      ${v} socket=${rgb}(abs(p.x)-0.037,p.y-1.712,p.z-0.103);
      ${v} focus=socket*${rgb}(155.0,187.0,95.0);
      ${f} r2=dot(focus,focus);
      ${f} hollow=1.0-smoothstep(0.021,0.038,length(socket));
      albedo*=1.0-0.84*hollow;
      emissive*=0.6*(1.0-hollow);
      emissive+=${rgb}(0.043,0.018,0.005)*ivory+${rgb}(0.09,0.83,0.73)*(1.37*exp(-2.1*r2)+0.15*exp(-0.2*r2));
    `,
    iron:`
      ${f} brass=smoothstep(0.02,0.21,albedo.r-albedo.b);
      ${f} green=smoothstep(0.02,0.073,albedo.g-albedo.r);
      ${f} age=smoothstep(0.071,0.39,aleaGrain(p*64.0))*brass;
      ${v} alloy=mix(${rgb}(0.23,0.31,0.39),${rgb}(1.05,0.89,0.57),brass);
      // Measured blade taper in joint 25's bind pose. Keep its narrow
      // polished edges bright, but leave the fuller and crossguard dark.
      ${f} blade=smoothstep(0.14,0.17,p.z)*(1.0-smoothstep(0.007,0.009,abs(p.x+0.213)))*(1.0-smoothstep(0.034,0.04,abs(p.y-0.777)));
      ${f} width=min(0.033-0.011*smoothstep(0.25,0.6,p.z),0.219*(0.687-p.z));
      ${f} edge=blade*smoothstep(-0.007,-0.002,abs(p.y-0.777)-width);
      ${v} steel=mix(alloy,${rgb}(0.79,0.85,0.91),0.39*blade+0.61*edge);
      albedo=mix(albedo*steel,${rgb}(0.023,0.122,0.109),0.53*age);
      fresnelF0=mix(fresnelF0*steel,albedo,0.47);
      roughness=clamp(roughness+0.2*age+0.13-0.19*edge,0.2,0.9);
      f90=0.39+0.39*edge;
      emissive=emissive*steel*(0.39-0.21*age+0.29*edge)+albedo*(0.19*brass+0.57*green);
    `,
    cloth:`
      ${f} crimson=smoothstep(0.028,0.165,albedo.r-albedo.g);
      albedo*=mix(${rgb}(0.61,0.56,0.43),${rgb}(1.15,0.6,0.45),crimson);
      fresnelF0*=0.18;
      f90=0.09;
      emissive*=0.24;
    `
  }[name];
  return {fragment:{material:`{
    ${v} p=${position};
    ${body}
  }`}};
}

export const guardFinish=Object.fromEntries(['bone','iron','cloth'].map(name=>[name,{
  name:'guard163'+name,gl:treatment(name,false),gpu:treatment(name,true)
}]));
