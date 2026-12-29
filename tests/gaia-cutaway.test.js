import {expect,it} from 'vitest';
import {Container3D} from '@pixi/3d';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {village} from '../features/map/prometheus/gaia-layout.js';
import {framing} from '../features/map/prometheus/pixi-camera.js';
import {presets} from '../features/map/prometheus/quality.js';

const actors=[[4,1],[4,2],[5,2],[4,3],[5,3],[6,3]].map(([q,r],id)=>
  ({id,r:1,x:Math.sqrt(3)*(q+r/2),y:r*1.5,shown:true}));
const room={village:{...village,floor:true}};
function frame(yaw,pitch=20,zoom=1,mode='fight'){
  const width=15/zoom;
  const map={clientWidth:756,clientHeight:756,viewBox:{baseVal:{
    x:7.5-width/2,y:(zoom===1?7.5:4)-width/2,width,height:width}}};
  return {...framing(map,actors,presets.max3d.pixi,mode,0,1,yaw*Math.PI/180,{pitch}),room};
}

it('keeps every ruin at full height across an orbit, camera pitch and walk through an opening',()=>{
  const root=new Container3D(),stage=roomGeometry({root},presets.max3d.pixi);
  try{
    const surface=stage.prepare(frame(0));
    const units=actors.map(p=>({...p,terrainY:surface(p.x,p.y)}));
    const [floor,...bays]=root.children[0].children;
    expect(bays.length).toBeGreaterThan(0);
    for(const mode of ['fight','map'])for(const zoom of [1,4.66])for(const pitch of [20,38,80]){
      let hidden=false,visible=false;
      for(let i=0;i<=90;i++){
        const rect=frame(i*4,pitch,zoom,mode);
        units[0].dx=Math.sin(i/90*Math.PI)*1.7;
        stage.update(rect,units);
        expect(floor.scale.y).toBe(1);
        expect(floor.visible).toBe(true);
        expect(bays.every(p=>p.scale.y===1)).toBe(true);
        hidden||=bays.some(p=>!p.visible);
        visible||=bays.some(p=>p.visible);
      }
      expect(visible).toBe(true);
      if(zoom>1)expect(hidden).toBe(true);
      expect(root.children[0].children[0]===floor).toBe(true);
    }
  }finally{stage.destroy();}
},30000);

it('reuses full-height bounds during pose and roster changes and releases a withdrawn room',()=>{
  const root=new Container3D(),stage=roomGeometry({root});
  try{
    const low=frame(0);
    stage.update(low,actors);
    const group=root.children[0],bounds=low.roomBounds;
    expect(bounds.high).toBeGreaterThan(1);
    stage.update(low,actors.map(p=>({...p,lift:3,dx:1})));
    expect(low.roomBounds).toBe(bounds);
    stage.update(low,[]);
    expect(low.roomBounds).toBe(bounds);
    stage.update({...low,room:undefined},[]);
    expect(group.destroyed).toBe(true);
  }finally{stage.destroy();}
});
