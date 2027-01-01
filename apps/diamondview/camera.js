import {Vector3} from '@pixi/3d';
import {OrbitCamera} from '@pixi/3d/extras';

export const cameras = [
  ['auto','TV-regi'], ['center','Centerfield'], ['home','Hemplattan'],
  ['second','Andra bas'], ['first','Första bas'], ['high','Översikt'], ['free','Fri kamera'],
  ['plate','Slagrutan']
];
const angles = {
  home: [[0,14.2,21.3],[0,1.1,-26],50],
  center: [[-5.65,3.55,-61.5],[-1.2,1,-5],4.7],
  second: [[-23.8,5.9,-12],[-4,.88,-35.55],19],
  first: [[30,3.8,-9.6],[18.4,.94,-19.2],19],
  // Overhead detail camera, just off the vertical to preserve the right
  // handed box orientation and show the batter's exit across the chalk.
  plate:[[-.2,5.6,-.12],[-.2,0,-.25],27],
  high:[[0,76,37],[0,0,-38],58],
};
export function cut(sec) {
  if(sec<2.8) return 'home';
  if(sec<5.29) return 'center';
  if(sec<6.46) return 'home';
  if(sec<8.63) return 'second';
  if(sec<11.15) return 'first';
  return 'home';
}
export function cameraRig(view, invalidate) {
  const {camera}=view;
  camera.usePerspective(42,.15,650);
  const orbit=new OrbitCamera({
    view, target:{x:0,y:0,z:-25}, enabled:false, autoUpdate:false,
    minDistance:5, maxDistance:156, enablePan:false, enableDamping:false,
    maxPolarAngle:Math.PI*.48,
  });
  const aim=new Vector3();
  orbit.on('change',()=> {if(orbit.enabled) invalidate()});
  let previous;
  return (key,t) => {
    const aspect=view.width/view.height;
    const auto=key==='auto';
    if(key==='free' && !orbit.enabled){
      camera.position.set(-29,23,17);
      camera.fov=52;
      orbit.enabled=true;
    }
    if(key==='free') orbit.update();
    else {
      orbit.enabled=false;
      if(auto) key=cut(t);
      const [from,look,fov]=angles[key];
      camera.position.set(...from);
      aim.set(...look);
      let lens=fov;
      if(auto && key==='home'){
        if(t<2.8) {
          camera.position.y-=t*.59;
          camera.position.z-=t*.38;
          lens-=t*.38;
        } else if(t>5 && t<8){
          camera.position.set(1,16,12);
          const u=Math.min(1,(t-5.29)/1.17);
          aim.set(-8*u,.4,-11-16*u);
          lens=49-26*u;
        } else lens=49+(t-11)*.8;
      }
      if(auto && key==='second') {
        aim.x=-8.6+Math.min(1,(t-6.46)/1.6)*8.55;
        aim.z=-33.3-Math.min(1,(t-6.46)/1.6)*5;
        lens=17;
      }
      if(auto && key==='first'){
        aim.x=16.95+Math.min(1,(t-8.63)/1.32)*2.12;
        lens=25-Math.min(1,(t-8.63)/1.5)*7;
      }
      // Preserve horizontal field of view on narrow devices without cropping a base.
      const fit={home:1.55,center:1.98,second:1.92,first:1.34,high:1.48,plate:1.55}[key];
      camera.fov=360/Math.PI*Math.atan(Math.tan(lens*Math.PI/360)*Math.max(1,fit/aspect));
      camera.lookAt(aim);
    }
    if(key!==previous) camera.resetHistory();
    previous=key;
    return key;
  };
}
