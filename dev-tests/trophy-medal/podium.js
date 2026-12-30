// All relief and mouldings share a single indexed mesh. Distances in this
// profile are thousandths of a scene unit, measured down from the top.
export function createPedestal(THREE) {
  const group = new THREE.Group();
  group.name = 'Gravkapellets podium';
  const position = [], normal = [], finish = [], index = [];
  const [stone, bronze, gold, teal, amber, slate, garnet] = [0, 1, 2, 3, 4, 5, 6];
  const tau = Math.PI * 2;
  const sectors = 96;

  function vertex(x, y, z, nx, ny, nz, material) {
    position.push(x * .001, y * .001, z * .001);
    normal.push(nx, ny, nz);
    finish.push(material);
  }

  // Revolve the profile. Keep hard normals between steps so each
  // narrow polished bevel catches its own strip of light.
  const profile = [
    [0, -255], [411, -255, stone], [432, -245, stone], [435, -239, bronze],
    [435, -234, gold], [428, -230, bronze], [428, -217, stone],
    [422, -211, stone], [406, -208, bronze], [403, -204, gold],
    [395, -200, bronze], [380, -199, stone], [358, -179, stone],
    [363, -177, bronze], [366, -172, gold], [363, -167, bronze],
    [345, -165, bronze], [345, -62, stone], [358, -60, bronze],
    [362, -55, gold], [358, -51, bronze], [384, -41, stone],
    [399, -39, bronze], [403, -34, gold], [403, -29, bronze],
    [397, -27, stone], [397, -12, stone], [402, -10, bronze],
    [402, -7, gold], [394, -2, gold], [383, 0, bronze],
    [371, 0, stone], [365, 0, gold], [0, 0, slate],
  ];
  for (let i = 1; i < profile.length; i++) {
    const [r, h] = profile[i - 1], [R, H, material] = profile[i];
    const len = Math.hypot(H - h, r - R);
    const start = finish.length;
    for (let step = 0; step < sectors; step++) {
      const angle = tau * step / sectors, s = Math.sin(angle), c = Math.cos(angle);
      const nx = (H - h) * s / len, ny = (r - R) / len, nz = (H - h) * c / len;
      vertex(r * s, h, r * c, nx, ny, nz, material);
      vertex(R * s, H, R * c, nx, ny, nz, material);
      const a = start + step * 2, b = start + (step + 1) % sectors * 2;
      if (r) index.push(a, b, a + 1);
      if (R) index.push(b, b + 1, a + 1);
    }
  }

  // Project pointed arches and their bevels onto the cylindrical frieze.
  // Each pair of rings forms a sloping metal or enamel facet.
  function facet(a, b, c, material) {
    const p = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const start = finish.length;
    for (const q of [a, b, c]) vertex(q.x, q.y, q.z, p.x, p.y, p.z, material);
    index.push(start, start + 1, start + 2);
  }
  function ornament(angle, y, outline, rings) {
    const layers = rings.map(([scale, radius]) => outline.map(([x, offset]) => {
      const a = angle + x * scale / 345;
      return new THREE.Vector3(Math.sin(a) * radius, y + offset * scale, Math.cos(a) * radius);
    }));
    for (let k = 1; k < layers.length; k++) {
      const outer = layers[k - 1], inner = layers[k], material = rings[k][2];
      for (let j = 0; j < outer.length; j++) {
        const next = (j + 1) % outer.length;
        facet(outer[j], outer[next], inner[j], material);
        if (rings[k][0]) facet(outer[next], inner[next], inner[j], material);
      }
    }
  }
  const arch = [[-53, -52], [53, -52], [53, -11], [48, 9], [36, 25],
    [17, 38], [0, 53], [-17, 38], [-36, 25], [-48, 9], [-53, -11]];
  const diamond = [[0, -34], [17, 0], [0, 34], [-17, 0]];
  const star = Array.from({ length: 16 }, (_, i) => {
    const a = tau * i / 16, r = i % 2 ? 10 : i % 4 ? 23 : 36;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  const panels = 18;
  for (let i = 0; i < panels; i++) {
    const a = tau * i / panels, principal = i % 3 === 0;
    ornament(a, -114, arch, [[1.03, 344], [.93, 357, bronze], [.89, 359, gold],
      [.81, 351, bronze], [.77, 352, gold], [0, 356, principal ? garnet : teal]]);
    ornament(a + Math.PI / panels, -114, diamond,
      [[1, 345], [.67, 356, bronze], [0, 361, gold]]);
    ornament(a, -119, principal ? star : diamond,
      [[1, 355], [.74, 364, gold], [0, 368, principal ? gold : bronze]]);
    ornament(a, -119, diamond, [[.32, 364], [0, 376, amber]]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('finish', new THREE.Float32BufferAttribute(finish, 1));
  geo.setIndex(index);
  const surface = new THREE.ShaderMaterial({
    vertexShader: `
      attribute float finish;
      varying float kind;
      varying vec3 local, n, eye;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        local = position;
        n = normalMatrix * normal;
        eye = -p.xyz;
        kind = finish;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying float kind;
      varying vec3 local, n, eye;
      float ring(float dist, float r, float width) {
        return 1. - smoothstep(width * .36, width, abs(dist - r));
      }
      void main() {
        vec3 N = normalize(n);
        vec3 V = normalize(eye);
        vec3 R = reflect(-V, N);
        vec3 key = normalize(vec3(-.72, .79, .78));
        vec3 fill = normalize(vec3(.76, -.07, .72));
        float hot = pow(max(dot(R, key), 0.), 18.);
        float side = pow(max(dot(R, fill), 0.), 25.);
        float rim = pow(max(R.y, 0.), 15.);
        float top = max(dot(N, key), 0.);
        float grain = fract(sin(dot(floor(local * 510.), vec3(3.71, 4.12, 8.734))) * 2157.23);
        vec3 veins = sin(local.zxy * 33. + local.xyz * 19. + sin(local.yzx * 69.));
        float strata = sin(dot(local, vec3(29., 48., 66.)) + dot(veins, vec3(2., 1., 1.8)) + grain * .5);
        vec3 body = vec3(.124, .135, .152) + .022 * strata + .026 * (grain - .5)
          + vec3(.045, .032, .019) * smoothstep(.89, 1., strata);
        float shine = .24;
        if (kind > .5 && kind < 2.5) {
          body = kind < 1.5 ? vec3(.395,.194,.092) : vec3(.86,.566,.267);
          body *= .97 + .05 * strata + .085 * (grain - .5);
          shine = kind < 1.5 ? .52 : 1.;
        }
        if (abs(kind - 3.) < .1) body = vec3(.038, .203, .204);
        if (kind > 5.5) body = vec3(.335, .046, .069);
        vec3 lit = body * (.64 + .49 * top + .17 * max(dot(N, fill), 0.) + .087 * (grain - .5));
        lit += shine * (vec3(.84,.62,.34) * (hot + .62 * rim) + vec3(.52,.55,.64) * side);
        // Shadow below the top ledge and cool reflections in the enamel.
        float inset = smoothstep(-.167, -.132, local.y) * (1. - smoothstep(-.131, -.06, local.y));
        if (kind < .5 || abs(kind - 3.) < .1 || kind > 5.5) {
          lit += .093 * inset * max(0., .45 - .55 * sin(48. * local.x));
        }
        lit *= 1. - .48 * smoothstep(-.125, -.065, local.y) * (1. - smoothstep(-.065, -.045, local.y));
        if (abs(kind - 4.) < .1) lit = vec3(1.,.51,.086) + top * vec3(0.,.39,.38);
        // Flat bronze astral scale and a ring of amber underneath the medal.
        if (abs(kind - 5.) < .1) {
          float d = length(local.xz);
          float angle = atan(local.x, local.z);
          float graduations = smoothstep(.73, .98, cos(angle * 64.));
          float glint = ring(d, .322, .004) + ring(d, .231, .003)
            + ring(d, .345, .013) * graduations;
          lit *= .34 + .66 * smoothstep(.05, .26, d);
          lit += vec3(.69,.43,.17) * glint;
          lit += vec3(1.,.52,.12) * (ring(d, .286, .006)
            + .31 * exp(-abs(d - .286) * 55.));
        }
        gl_FragColor = vec4(lit, 1.);
      }`,
  });
  const plinth = new THREE.Mesh(geo, surface);
  plinth.name = 'Förgyllda valv och bärnstensinlägg';
  group.add(plinth);
  return group;
}
