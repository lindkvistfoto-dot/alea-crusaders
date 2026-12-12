// One seamless loop across the atlas. Coordinates are relative to the square
// Standard cutout. The extra space above it is for rising flame and embers.
precision highp float;
varying vec2 vUV;
uniform sampler2D uPose;
uniform vec2 uTiles;

float hash(vec2 p) {
    vec3 v = fract(p.xyx * vec3(.1031,.1030,.0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
}

// Vertical wrapping makes the advected noise continuous at the last frame.
float noise(vec2 p, float period) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    vec2 a = vec2(i.x,mod(i.y,period)), b = vec2(i.x,mod(i.y+1.0,period));
    return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),
               mix(hash(b),hash(b+vec2(1,0)),f.x),f.y);
}

float fuel(vec2 p) {
    return texture2D(uPose,p).a * smoothstep(-.01,.01,p.y) * (1.-smoothstep(.99,1.,p.y));
}

float embers(vec2 p, float t, float seed) {
    // Every particle has a separate launch time, drag and cooling curve.
    float id = floor(p.x*12.) + seed;
    float r = hash(vec2(id,3.)), age = fract(t + hash(vec2(id,7.)));
    float x = (id+.5)/12. + .066*age*sin(9.*age+id);
    float y = .4+.4*r - (1.3+.28*r)*age*(1.-.24*age);
    vec2 d = vec2(p.x-x,p.y-y);
    d.x += .29*sin(id+age*9.)*d.y;
    d /= vec2(.0038,.009) * (.8+.65*r);
    return (exp(-dot(d,d)) + .18*exp(-dot(d,d)*.07))
        * smoothstep(0.,.16,age)*(1.-smoothstep(.48,1.,age));
}

void main() {
    vec2 cell = vUV*uTiles;
    float t = dot(floor(cell),vec2(1.,uTiles.x))/(uTiles.x*uTiles.y);
    vec2 p = fract(cell)*vec2(1.,1.60)-vec2(0.,.51);
    float cycle = t*6.2831853;
    vec2 q = p*vec2(9.,3.8) + vec2(0.,t*3.);
    float curl = noise(q,3.)-.5;
    q.x += curl*1.05 + .33*sin(p.y*12.+cycle*2.);
    float flow = noise(q*2.,6.)*.56 + noise(q*4.,12.)*.30 + noise(q*8.,24.)*.14;
    float thread = 1.-abs(2.*noise(q*2.+3.,6.)-1.);
    float heat = flow+.28*curl+.15*(thread-.5);

    // Lift fire off the actual alpha contour, leaving the pose itself untouched.
    vec4 body = texture2D(uPose,clamp(p,0.,1.));
    float mask = fuel(p);
    float rise = .025+.31*smoothstep(.28,.92,heat);
    vec2 drift = vec2((curl*.91+.5*(flow-.5)) * rise,rise);
    float plume = 0.;
    for(int i=1;i<=7;i++) plume += fuel(p+drift*(float(i)/7.))/7.;
    float burn = smoothstep(.43,.88,heat+.29*plume);
    float flame = plume*burn*(1.-mask*.80);
    // Fine currents spiral through the bright filaments of the torso and tail.
    float ribbon = sin(39.*p.y+cycle*4.+p.x*14.+curl*6.+flow*3.);
    float veins = smoothstep(.13,.96,ribbon) * (.28+.83*body.g) * mask;
    float face = smoothstep(.055,.105,length((p-vec2(.457,.329))*vec2(1.,.80)));
    float spark = 0.;
    for (int i=-1;i<=1;i++) spark += embers(p,t,float(i));
    spark *= 1.-smoothstep(.26,.39,abs(p.x-.5));
    float energy = clamp(flame*(.62+.77*thread) + .89*veins,0.,1.);
    vec3 hue = mix(vec3(1.,.105,.008),vec3(1.,.66,.06),smoothstep(.03,.61,energy));
    hue = mix(hue,vec3(1.,.98,.67),smoothstep(.54,.96,energy));
    float alpha = min(1.,flame*1.45+veins*.85);
    float fade = smoothstep(-.49,-.26,p.y) * (1.-smoothstep(.96,1.05,p.y))
                 * smoothstep(.0,.11,min(p.x,1.-p.x));
    float coal = min(1.,spark*1.9);
    gl_FragColor = vec4(mix(hue*alpha,vec3(1.,.67,.16),coal),
                         mix(alpha,1.,coal))*face*fade;
}
