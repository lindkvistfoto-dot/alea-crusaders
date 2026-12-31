// The MAX export uses metres. Work in tenths of a millimetre in the plane
// of the medal, so the two faces and the stitched edge follow the same fold.
const {abs, sin, sqrt, max, min} = Math;
function ramp(a,b,x) {
  const t=min(1,max(0,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
const ridge = (x,halfWidth) => 1-ramp(0,halfWidth,abs(x));

export function drape(x,y) {
  const u=abs(x);
  if(u>=246)return 0;
  // Gather the fabric against the two metal clamps. The pleats open as
  // they descend. The star stays taut, the loose tips roll forward.
  const down=ramp(748,438,y);
  const held=ramp(246,207,u)*ramp(25,112,u);
  const across=u+down*(62+.12*(u-145))+6*sin(.022*y+.012*x);
  const fan=17*ridge(across-188,49)-12*ridge(across-152,30)
          +12*ridge(across-126,32)-9*ridge(across-215,21);
  const curl=22*ridge(y-530-.19*(u-180),46)-12*ridge(y-483,26);
  return held*(fan+curl*ramp(119,194,u)+3.6*sin(.09*across+.024*y))
       +ramp(96,44,u)*ridge(y-626,105)*8;
}

// Carve the original enamel fields below the retaining lips. The shield,
// the bow of the key and the red name cartouche have distinct elevations.
// Leave the outside contour and the suspension lug untouched.
export function reverseHeight(x,y) {
  const radius=sqrt(x*x+y*y);
  if(radius>=348)return 0;
  let z=8*ridge(radius-335,12)+9*ridge(radius-266,12)
       -5*ramp(271,286,radius)*ramp(330,317,radius)
       +6*ridge(radius-218,19);
  const u=abs(x);
  if(u<108 && y> -230 && y<55) {
    // Four lobes of the key, its shaft and teeth. Preserve the openings.
    const v=abs(y+143);
    const loop=sqrt((max(u,v)-40)**2+min(u,v)**2);
    const bow=8*ridge(loop-24,16)+7*ridge(sqrt(u*u+v*v),32);
    const shaft=11*ridge(x,20)*ramp(-98,-80,y)*ramp(48,22,y);
    const teeth=8*ramp(-12,4,x)*ramp(71,55,x)*ridge(y-1,26);
    z+=max(bow,shaft,teeth);
  }
  const edge=max(abs(y-105)-46,u-252+.56*abs(y-105));
  const plate=ramp(12,-5,edge);
  return z*(1-plate)+15*plate+5*ridge(edge+2,8);
}

// Apply once after decoding, before cull buckets are generated. For the
// shear z' = z + h(x,y), transform tangents by J and normals by J^-T.
// Preserve the artist's smoothing and tangent handedness at each UV seam.
export function shapeRelief(mesh) {
  const band=mesh.name.startsWith('Ordensband');
  if(!band&&!mesh.material.name.startsWith('Krönika'))return;
  const {position:p,normal:n,tangent:t}=mesh.geometry.attributes;
  const offset=band?drape:(x,y)=>-reverseHeight(-x-.5,-159.5-y);
  const unit=1e-4,step=2;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)/unit,y=p.getY(i)/unit;
    if(band?abs(x)>=249:y>192||y< -512)continue;
    const dx=(offset(x+step,y)-offset(x-step,y))/(2*step);
    const dy=(offset(x,y+step)-offset(x,y-step))/(2*step);
    p.setZ(i,p.getZ(i)+offset(x,y)*unit);
    const nz=n.getZ(i),nx=n.getX(i)-dx*nz,ny=n.getY(i)-dy*nz;
    const nl=1/sqrt(nx*nx+ny*ny+nz*nz);
    n.setXYZ(i,nx*nl,ny*nl,nz*nl);
    const tx=t.getX(i),ty=t.getY(i),tz=t.getZ(i)+tx*dx+ty*dy;
    const tl=1/sqrt(tx*tx+ty*ty+tz*tz);
    t.setXYZ(i,tx*tl,ty*tl,tz*tl);
  }
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
}
