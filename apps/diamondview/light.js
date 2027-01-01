import {Box, DirectionalLight, FlatMaterial, Mesh3D, SphereGeometry, Vector3} from '@pixi/3d';

// The sky is attached to the camera. Direction is interpolated, so neither the
// clouds nor the sun move when cutting between the lenses at the same instant.
const daylight = {
  name: 'diamondDaylight',
  interStage: {vSkyRay:'vec3<f32>'},
  gl: {
    vertex: {afterTransform:'vSkyRay = worldPosition.xyz - uCameraPosition;'},
    header: `
      float skyHash(vec2 p) {
        vec3 s = fract(p.xyx * vec3(0.1031,0.1030,0.0973));
        s += dot(s,s.yzx + 33.33);
        return fract((s.x + s.y) * s.z);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(skyHash(i),skyHash(i+vec2(1.,0.)),f.x),
                   mix(skyHash(i+vec2(0.,1.)),skyHash(i+1.),f.x),f.y);
      }`,
    fragment: {material:`
      vec3 ray = normalize(vSkyRay);
      float h = max(0.,ray.y);
      vec3 sky = mix(vec3(1.,.888,.716),vec3(.39,.69,.88),smoothstep(.0,.32,h));
      sky = mix(sky,vec3(.085,.29,.57),smoothstep(.19,.89,h));
      vec2 q = ray.xz * (1.55 / max(.06,h));
      float n = .54*skyNoise(q)+.26*skyNoise(q*2.7)+.13*skyNoise(q*6.6)+.07*skyNoise(q*14.);
      sky = mix(sky,vec3(1.,.98,.93),.86*smoothstep(.48,.78,n)*smoothstep(.0,.14,h));
      albedo = sky + vec3(.35,.25,.13)*pow(max(0.,dot(ray,normalize(vec3(-.72,.44,-.4)))),12.);
    `},
  },
  gpu: {
    vertex: {afterTransform:'output.vSkyRay = worldPosition.xyz - camera.uCameraPosition;'},
    header: `
      fn skyHash(p:vec2f) -> f32 {
        var s = fract(p.xyx * vec3f(0.1031,0.1030,0.0973));
        s += vec3f(dot(s,s.yzx + vec3f(33.33)));
        return fract((s.x + s.y) * s.z);
      }
      fn skyNoise(p:vec2f) -> f32 {
        let i = floor(p);
        let x = fract(p);
        let f = x*x*(vec2f(3.)-2.*x);
        return mix(mix(skyHash(i),skyHash(i+vec2f(1.,0.)),f.x),
                   mix(skyHash(i+vec2f(0.,1.)),skyHash(i+vec2f(1.)),f.x),f.y);
      }`,
    fragment: {material:`
      let ray = normalize(input.vSkyRay);
      let h = max(0.,ray.y);
      var sky = mix(vec3f(1.,.888,.716),vec3f(.39,.69,.88),smoothstep(.0,.32,h));
      sky = mix(sky,vec3f(.085,.29,.57),smoothstep(.19,.89,h));
      let q = ray.xz * (1.55 / max(.06,h));
      let n = .54*skyNoise(q)+.26*skyNoise(q*2.7)+.13*skyNoise(q*6.6)+.07*skyNoise(q*14.);
      sky = mix(sky,vec3f(1.,.98,.93),.86*smoothstep(.48,.78,n)*smoothstep(.0,.14,h));
      albedo = sky + vec3f(.35,.25,.13)*pow(max(0.,dot(ray,normalize(vec3f(-.72,.44,-.4)))),12.);
    `},
  },
};

export function sunlight(view) {
  view.environment={skyColor:0xfff9f1,groundColor:0xc9bbab,intensity:.73};
  view.fog={type:'exp2',color:0xe4eada,density:.00165};
  // Keep the light frustum steady across cuts. The distant seats and trees
  // would otherwise consume most of the shadow texels needed on the infield.
  const sun=new DirectionalLight({
    color:0xffedcf,intensity:3.25,castShadow:true,
    shadow:{bounds:new Box(new Vector3(-26,-1,-44),new Vector3(26,5,5)),normalBias:.018},
  });
  sun.position.set(-65,69,-50);
  sun.lookAt({x:0,y:0,z:-20});
  const sky=new Mesh3D({
    castShadow:false,receiveShadow:false,renderOrder:100,
    geometry:new SphereGeometry({radius:560,widthSegments:24,heightSegments:12}),
    material:new FlatMaterial({extraBits:[daylight],doubleSided:true,fog:false}),
  });
  view.root.addChild(sun,sky);
  return sky;
}
