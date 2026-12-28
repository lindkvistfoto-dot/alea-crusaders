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

it('uses a continuous hex margin on the first frame and keeps the nearest visible obstruction',()=>{
  const root=new Container3D(),stage=roomGeometry({root});
  const cell={q:1,r:2,x:4,z:5,height:2,seed:42,neighbors:0,kind:'ruin'};
  const rect={room:{village:{cells:[cell]}},cx:4,cy:5,r:1,
    cam:{ortho:true,tx:0,tz:1,s:.6,c:.8}};
  const actor=offset=>({x:cell.x+Math.sqrt(3)/2+offset,y:3,shown:true});
  const draw=(...items)=>{
    stage.update(rect,items);
    return root.children[0].children[0].scale.y;
  };
  try{
    const partial=draw(actor(.53));
    expect(partial).toBeCloseTo(.53);
    expect(draw(actor(.78))).toBeCloseTo(1);
    expect(draw(actor(.28),actor(.53))).toBeCloseTo(.06);
    expect(draw(actor(.53),actor(.28))).toBeCloseTo(.06);
    expect(draw(actor(.53),{...actor(.28),shown:false})).toBeCloseTo(partial);
    expect(draw({...actor(.28),lift:3})).toBe(1);
  }finally{stage.destroy();}
});

it('keeps the floor in place and bounds the largest visible change across a fast orbit and reversal',()=>{
  const root=new Container3D(),stage=roomGeometry({root},presets.max3d.pixi);
  try{
    const surface=stage.prepare(frame(0));
    const units=actors.map(p=>({...p,terrainY:surface(p.x,p.y)}));
    const [floor,...bays]=root.children[0].children;
    let now=0;
    for(const mode of ['fight','map'])for(const zoom of [1,4.66]){
      let max=0,cuts=0,steps=0,previous;
      now+=500;
      for(let i=0;i<=180;i++){
        const yaw=360-Math.abs(i-90)*4;
        const rect=frame(yaw,20,zoom,mode);
        stage.update(rect,units,now);
        now+=1000/60;
        expect(floor.scale.y).toBe(1);
        expect(floor.visible).toBe(true);
        const heights=bays.map(n=>n.visible?n.scale.y:null);
        for(const [j,h] of heights.entries()){
          if(h==null||previous?.[j]==null)continue;
          if(h<.2)cuts++;
          if(h>0.2&&h<.9)steps++;
          max=Math.max(max,Math.abs(h-previous[j]));
        }
        previous=heights;
      }
      expect(cuts).toBeGreaterThan(0);
      expect(steps).toBeGreaterThan(0);
      expect(max).toBeLessThan(.17);
      expect(root.children[0].children[0]===floor).toBe(true);
    }
  }finally{stage.destroy();}
},30000);

it('settles after the last input, caches the resting view and releases a withdrawn room immediately',()=>{
  const root=new Container3D(),stage=roomGeometry({root});
  try{
    const high=frame(0,90,1,'map'),low=frame(0);
    stage.update(high,actors,0);
    const group=root.children[0],bays=group.children.slice(1);
    expect(bays.every(p=>p.scale.y===1)).toBe(true);
    stage.update(low,actors,16);
    const moving=bays.find(p=>p.scale.y<1);
    expect(moving.scale.y).toBeGreaterThan(.8);
    for(let i=2;i<=16;i++)stage.update(low,actors,16*i);
    expect(moving.scale.y).toBeLessThan(.25);
    const bounds=low.roomBounds;
    stage.update(low,actors,280);
    expect(low.roomBounds).toBe(bounds);
    stage.update(high,actors,296);
    expect(moving.scale.y).toBeLessThan(.4);
    for(let i=1;i<=16;i++)stage.update(high,actors,296+16*i);
    expect(bays.every(p=>p.scale.y===1)).toBe(true);
    stage.update(low,actors,560);
    stage.update(low,[],576);
    expect(bays.every(p=>p.scale.y===1)).toBe(true);
    stage.update(low,actors,592);
    stage.update({...low,room:undefined},[],608);
    expect(group.destroyed).toBe(true);
  }finally{stage.destroy();}
});
