import {expect,it} from 'vitest';
import {Container3D} from '@pixi/3d';
import {createRoomSource} from '../features/map/prometheus/room-source.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {hasRoom} from '../features/map/prometheus/room-stage.js';
import {secondPlace} from '../features/map/prometheus/second-place.js';
import {directions,closedEdge,matchesVillage,village} from '../features/map/prometheus/gaia-layout.js';
import {project,unproject} from '../features/map/prometheus/pixi-camera.js';
import {shot,settings} from '../dev-tests/gaia-140/trial.js';

const map={id:'pilot',width:1254,height:1254,player_visible:true,fully_revealed:true};
const open=village.cells.filter(p=>p.kind==='open');
const blocked=village.cells.filter(p=>p.kind!=='open');
const area={shape_type:'rect',shape_data:{x:0,y:0,width:1254,height:1254},status:'explored'};

it('retains the Bystrid lanes and both directions of the one interrupted crossing',()=>{
  const keys=new Set(open.map(p=>p.q+','+p.r));
  expect(keys.size).toBe(44);
  expect(blocked).toHaveLength(28);
  expect(closedEdge).toEqual([[-2,7],[-3,8]]);
  const stand=(q,r)=>keys.has(q+','+r);
  let count=0;
  const step=(q,r,x,y)=>{
    if(q===-2&&r===7&&x===-3&&y===8||x===-2&&y===7&&q===-3&&r===8)return false;
    count++;return true;
  };
  expect(matchesVillage({stand,step})).toBe(true);
  expect(count).toBe(196);
  expect(matchesVillage({stand,step:()=>true})).toBe(false);
  expect(matchesVillage({stand:()=>true,step})).toBe(false);
  for(const p of village.cells){
    expect(p.x-Math.sqrt(3)/2).toBeGreaterThanOrEqual(0);
    expect(p.x+Math.sqrt(3)/2).toBeLessThanOrEqual(15);
    expect(p.z).toBeGreaterThanOrEqual(1);
    expect(p.z).toBeLessThanOrEqual(14);
    for(const [i,[q,r]] of directions.entries())if(p.neighbors&(1<<i)){
      const n=blocked.find(n=>n.q===p.q+q&&n.r===p.r+r);
      expect(n.neighbors&(1<<((i+3)%6))).toBeTruthy();
    }
  }
});

it('requires the DEV gate, complete release, matching scale and a fully covered viewer region',()=>{
  const read=createRoomSource(),s={map,gaia:map,areas:[area],battle:true};
  const source=read(s);
  expect(hasRoom(source)).toBe(true);
  expect(source.village.floor).toBe(true);
  expect(read(s)).toBe(source);
  expect(read({...s,battle:false}).village.floor).toBe(false);
  for(const change of [{gaia:null},{areas:[]},{gm:true},{config:{pixelsPerMeter:84}},
    {config:{freeSight:{width:1,height:1,runs:[[0,1]]}}},
    {config:{freeSight:{width:1,height:1,runs:[[0,7]]}}},
    {areas:[area,{...area,status:'unknown',shape_data:{x:200,y:200,width:50,height:50}}]},
    {map:{...map,fully_revealed:false}},{map:{...map,player_visible:false}}]){
    expect(read({...s,...change})?.village).toBeUndefined();
  }
  expect(read({...s,areas:[],separate:true}).village.floor).toBe(true);
  const lens=secondPlace({cameraTheme:'village'},{cx:480,cy:610,r:83.6},read({...s,battle:false}));
  expect(lens.room.village.floor).toBe(true);
  expect(lens.room.village.cells).toBe(village.cells);
});

it.each(['80','45','29'])('uses open positions for seven MAX models and preserves picking at %s degrees',view=>{
  const {actors,rect}=shot({view,w:1500,h:900,party:true,yaw:.22,zoom:1,light:'morning'});
  expect(settings(false)).toMatchObject({astridMax:true,evalinMax:true,lyraMax:true,shadows:'ultra'});
  expect(actors.map(p=>p.model)).toEqual(['lyra','astrid','evalin','guard','guard','guard','guard']);
  for(const p of actors){
    expect(open.some(c=>c.x===p.x&&c.z===p.y)).toBe(true);
    const [x,y]=unproject(rect.cam,...project(rect.cam,p.x-rect.cx,0,p.y-rect.cy));
    expect(x+rect.cx).toBeCloseTo(p.x,7);
    expect(y+rect.cy).toBeCloseTo(p.y,7);
  }
  expect(rect.room.lamps.length).toBe(2);
});

it('keeps the village and local lighting in Camera 2 with an independent point of view',()=>{
  const {actors,rect}=shot({view:'portrait',w:900,h:600,yaw:0,zoom:1,light:'night'});
  expect(actors.map(p=>p.model)).toEqual(['lyra']);
  expect(rect.room.village.cells).toBe(village.cells);
  expect(rect.localLights).toHaveLength(2);
  expect(rect.cam.near).toBe(true);
  expect(rect.cam.face).toBe(true);
  expect(settings(true).camera2).toBe(true);
});

it('cuts only foreground masonry and keeps the ground static, then restores and releases the meshes',()=>{
  const root=new Container3D(),stage=roomGeometry({root});
  const rect={room:{village:{...village,floor:true}},cx:7.5,cy:7.5,r:1,cam:{ortho:true,tx:0,tz:1,s:.3,c:.954}};
  const hero=open.find(p=>p.q===2&&p.r===6);
  try{
    stage.update(rect,[{x:hero.x,y:hero.z,shown:true}]);
    const [floor,...pieces]=root.children[0].children;
    expect(floor.scale.y).toBe(1);
    expect(pieces.length).toBe(blocked.length);
    expect(pieces.some(n=>n.scale.y<1)).toBe(true);
    expect(pieces.some(n=>n.scale.y===1)).toBe(true);
    stage.update(rect,[]);
    expect(pieces.every(n=>n.scale.y===1)).toBe(true);
    expect(root.children[0].children[0]).toBe(floor);
    stage.update({});
    expect(root.children).toHaveLength(0);
  }finally{stage.destroy();}
},30000);
