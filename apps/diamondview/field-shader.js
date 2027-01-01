// Both backends use metres on the diamond, independent of the current TV camera.
// Filter the long foul lines analytically so a thin line doesn't flicker under a pan.
// Sample the chalk unconditionally (derivatives for the mip chain), then mask its
// four-metre footprint. The three channels store chalk, cleat pressure and dust.
export const fieldBit = {
  name: 'diamondViewField',
  textures: ['groundGrain', 'plateChalk'],
  bindings: { material: { exitWear: 'f32' } },
  gl: { fragment: { material: `
  {
    vec2 p = vPosition.xz;
    vec2 grain = sampleGroundGrain(p / 6.0).rg - 0.5;
    float grit = sampleGroundGrain(p / 32.0).b - 0.5;
    float clay = smoothstep(0.0, 0.16, albedo.r - albedo.g);
    float nearPlate = 1.0 - smoothstep(0.007, 0.028, max(fwidth(p.x),fwidth(p.y)));
    float fine = sampleGroundGrain(p / 1.68).g - 0.5;
    float coarse = mix(grain.r, grain.g, clay) * 0.78 + grit * 0.76;
    albedo *= max(0.16, 1.0 + mix(coarse,coarse * 0.51 + fine * 0.97,nearPlate));

    albedo *= mix(vec3(0.96, 1.035, 0.78), vec3(1.05, 1.07, 0.98), clay);

    float d = (abs(p.x) + p.y) * 0.70710678;
    float w = max(fwidth(d), 0.001);
    float stripe = clamp((0.058 - d) / w + 0.5, 0.0, 1.0)
                 - clamp((-0.058 - d) / w + 0.5, 0.0, 1.0);
    stripe *= step(1.13, -p.y) * step(-69.30, p.y);

    // Along and across each baseline. Use the same pixel footprint as the foul line.
    float along = (abs(p.x) - p.y) * 0.70710678;
    float lane = clamp((0.965 - d) / w + 0.5, 0.0, 1.0)
               - clamp((0.865 - d) / w + 0.5, 0.0, 1.0);
    lane *= step(0.0, p.x) * step(13.716, along) * step(along, 27.432);
    vec2 edge = abs(vec2(along - 19.8, d - 3.8));
    float ends = (0.05 - abs(edge.x - 2.8)) / max(fwidth(along), 0.001);
    float coach = max((0.05 - edge.y) / w, min(ends, (d - 3.8) / w));
    coach = clamp(coach + 0.5, 0.0, 1.0) * step(edge.x, 2.9) * step(edge.y, 0.9);
    stripe = max(stripe, max(lane, coach));

    vec2 uv = (p + vec2(2.0, 1.4) + grain * 0.009) * 0.25;
    vec3 mask = samplePlateChalk(uv).rgb;
    mask *= step(max(abs(uv.x - 0.5), abs(uv.y - 0.5)), 0.5);
    float scuff = mask.g * material.exitWear;
    float coverage = max(stripe, mask.r * (1.0 - scuff) + mask.b * material.exitWear);
    albedo *= 1.0 - scuff * 0.27;
    albedo = mix(albedo, vec3(0.98, 0.95, 0.84), clamp(coverage * (0.93 + grain.g * 0.22), 0.0, 1.0));
  }
  ` } },
  gpu: { fragment: { material: `
  {
    let p = input.vPosition.xz;
    let grain = sampleGroundGrain(p / 6.0).rg - 0.5;
    let grit = sampleGroundGrain(p / 32.0).b - 0.5;
    let clay = smoothstep(0.0, 0.16, albedo.r - albedo.g);
    let nearPlate = 1.0 - smoothstep(0.007, 0.028, max(fwidth(p.x),fwidth(p.y)));
    let fine = sampleGroundGrain(p / 1.68).g - 0.5;
    let coarse = mix(grain.r, grain.g, clay) * 0.78 + grit * 0.76;
    albedo *= max(0.16, 1.0 + mix(coarse,coarse * 0.51 + fine * 0.97,nearPlate));

    albedo *= mix(vec3<f32>(0.96, 1.035, 0.78), vec3<f32>(1.05, 1.07, 0.98), clay);

    let d = (abs(p.x) + p.y) * 0.70710678;
    let w = max(fwidth(d), 0.001);
    let stripe = (clamp((0.058 - d) / w + 0.5, 0.0, 1.0)
               - clamp((-0.058 - d) / w + 0.5, 0.0, 1.0))
               * step(1.13, -p.y) * step(-69.30, p.y);

    let along = (abs(p.x) - p.y) * 0.70710678;
    let lane = (clamp((0.965 - d) / w + 0.5, 0.0, 1.0)
              - clamp((0.865 - d) / w + 0.5, 0.0, 1.0))
              * step(0.0, p.x) * step(13.716, along) * step(along, 27.432);
    let edge = abs(vec2<f32>(along - 19.8, d - 3.8));
    let ends = (0.05 - abs(edge.x - 2.8)) / max(fwidth(along), 0.001);
    let coachEdge = max((0.05 - edge.y) / w, min(ends, (d - 3.8) / w));
    let coach = clamp(coachEdge + 0.5, 0.0, 1.0) * step(edge.x, 2.9) * step(edge.y, 0.9);

    let uv = (p + vec2<f32>(2.0, 1.4) + grain * 0.009) * 0.25;
    let mask = samplePlateChalk(uv).rgb * step(max(abs(uv.x - 0.5), abs(uv.y - 0.5)), 0.5);
    let scuff = mask.g * material.exitWear;
    let coverage = max(max(stripe, max(lane, coach)), mask.r * (1.0 - scuff) + mask.b * material.exitWear);
    albedo *= 1.0 - scuff * 0.27;
    albedo = mix(albedo, vec3<f32>(0.98, 0.95, 0.84), clamp(coverage * (0.93 + grain.g * 0.22), 0.0, 1.0));
  }
  ` } },
};
