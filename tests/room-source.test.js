import {expect,it} from 'vitest';
import {createRoomSource} from '../features/map/prometheus/room-source.js';

const map={id:'crypt',player_visible:true,fully_revealed:true,width:400,height:300,pixels_per_meter:20};
const wall=(y,attributes={})=>({light:true,points:[[0,y],[400,y]],face:[[0,y+4],[400,y+4]],...attributes});
const area=(x,width,status='explored')=>({shape_type:'rect',shape_data:{x,y:0,width,height:300},status});
const door={x:120,y:60,rotation:0,scale_factor:2,door_swing:-45,opened:true,
  definition:{object_type:'door',width_m:1,depth_m:.2,footprint:{door_style:'iron-double'}}};
const chest={x:60,y:40,rotation:90,definition:{object_type:'chest',width_m:1,depth_m:.6,name:'Private notes'}};
const span=w=>[w.a[0],w.b[0]];
const board=()=>({map,gm:false,areas:[area(10,260),area(180,20,'unknown')],
  objects:{player:true,rows:[door,chest]},config:{visibleFaces:[wall(60)],geometry:[wall(90)]}});

it('uses the player projection, subtracts unknown islands, and cuts the approved door jambs',()=>{
  const read=createRoomSource(),s=board();
  const room=read(s);
  expect(read({...s,objects:{...s.objects}})).toBe(room);
  expect(room.walls.map(span)).toEqual([[10,100],[140,180],[200,270]]);
  expect(room.walls.every(w=>w.a[1]===60)).toBe(true);
  expect(room.doors).toEqual([{a:[100,60],b:[140,60],swing:-Math.PI/4,double:true,material:'iron',open:true}]);
  expect(room.props).toEqual([{x:60,y:40,kind:'chest',angle:Math.PI/2,width:20,depth:12}]);
  expect(JSON.stringify(room)).not.toContain('Private');
});

it('never promotes hidden openings or private editor data into player geometry',()=>{
  const read=createRoomSource(),s=board();
  s.objects.rows=[{...door,secret_door:true},{...door,player_visible:false},
    {...door,map_id:'other'},{...chest,visible_to_players:false},{...chest,x:185}];
  const result=read(s);
  expect(result.walls.map(span)).toEqual([[10,180],[200,270]]);
  expect(result.doors).toEqual([]);
  expect(result.props).toEqual([]);
  const managerRows={rows:[door,chest],player:false};
  const source={...s,gm:true,objects:managerRows};
  expect(read(source).doors).toHaveLength(1);
  source.gm=false;
  expect(read(source).doors).toHaveLength(0);
  expect(read({...s,config:{geometry:[wall(90)]}}).walls).toEqual([]);
  expect(read({...s,map:{...map,player_visible:false}})).toBeUndefined();
  expect(read({...s,active:false})).toBeUndefined();
});

it('revokes cached objects and rooms without a map change',()=>{
  const s=board(),read=createRoomSource();
  const saved={...door};s.objects.rows=[saved];
  expect(read(s).doors[0].open).toBe(true);
  s.config.visibleFaces[0].player_visible=false;
  expect(read(s).walls).toEqual([]);
  saved.opened=false;
  expect(read(s).doors[0].open).toBe(false);
  saved.player_visible=false;
  expect(read(s).doors).toEqual([]);
  s.areas[0].status='unexplored';
  expect(read(s).walls).toEqual([]);
  expect(read({...s,areas:[]}).walls).toEqual([]);
  const malformed=area(20,-5,'unknown');
  expect(read({...s,areas:[area(0,400),malformed]}).walls).toEqual([]);
});

it('clips wall spans to a concave explored room including a collinear boundary',()=>{
  const shape_data={points:[[0,0],[400,0],[400,160],[300,160],[300,40],[200,40],[200,160],[0,160]]};
  const s={...board(),objects:null,areas:[{status:'explored',shape_type:'polygon',shape_data}]};
  const read=createRoomSource();
  expect(read(s).walls.map(span)).toEqual([[0,200],[300,400]]);
  s.areas.push(area(20,40,'unknown'));
  s.areas[1].shape_data.y=60;
  expect(read(s).walls.map(span)).toEqual([[0,20],[60,200],[300,400]]);
});

it('uses placed dimensions for the GM, skips anonymous blockers and never invents props',()=>{
  const d={object_type:'table',width_m:1.6,depth_m:.8};
  const s={...board(),gm:true,config:{pixelsPerMeter:30,geometry:[
    wall(60,{material:'wood'}),wall(80,{face:undefined}),wall(100,{light:false}),wall(50,{face:[null]})
  ]},objects:{rows:[{x:60,y:40,object_definition_id:'t'}, {x:100,y:60,definition:{...d,object_type:'monster'}},
    {...door,definition:{...door.definition,door_style:'hatch'}},{...door,x:null}],
    definition:id=>id==='t'?d:null}};
  const room=createRoomSource()(s);
  expect(room.walls).toEqual([{a:[0,60],b:[400,60],material:'wood'}]);
  expect(room.doors).toEqual([]);
  expect(room.props).toEqual([{x:60,y:40,width:48,depth:24,kind:'table',angle:0}]);
});

it('uses separate board openings in map pixels with no exploration objects',()=>{
  const lock={kind:'door',x:160,y:60,rotation:0,width:40,depth:6,door_style:'stone',opened:true,door_swing:90};
  const s={...board(),separate:true,openings:[lock,{...lock,kind:'chest',door_style:undefined,
    x:45,y:200,width:16,depth:12,door_swing:undefined},{...lock,player_visible:false,x:280}]};
  const room=createRoomSource()(s);
  expect(room.walls.map(span)).toEqual([[0,140],[180,400]]);
  expect(room.doors).toEqual([{a:[140,60],b:[180,60],material:'stone',open:true,swing:Math.PI/2,double:false}]);
  expect(room.props).toEqual([{x:45,y:200,width:16,depth:12,kind:'chest',angle:0}]);
  const read=createRoomSource();
  expect(read({...s,map:{...map,fully_revealed:false}})).toBeUndefined();
  expect(read({...s,map:{...map,player_visible:undefined}})).toBeUndefined();
  expect(read({...s,map:{...map,fully_revealed:false},gm:true}).doors).toHaveLength(2);
});

it.each([0,1,2])('uses surviving active stone wall sections on axis %i once per hex',axis=>{
  const grid={xPitch:40,rowPitch:35,offsetX:4,offsetY:3};
  const row={center_q:2,center_r:2,status:'active',parameters:{shape:'stenvagg',hp:45,axis}};
  const source={map,grid,separate:true,sections:[row,{...row},{...row,center_q:3,visible_to_players:false},
    {...row,center_q:4,status:'removed'}]};
  const read=createRoomSource(),room=read(source);
  expect(room.stoneSections).toBe(1);
  const x=[20,10,-10][axis],y=axis===0?0:17.5;
  expect(room.walls).toEqual([{a:[124-x,73-y],b:[124+x,73+y],material:'stone'}]);
  expect(read({...source,grid:{...grid},sections:[...source.sections]})).toBe(room);
  row.parameters.hp=0;
  expect(read(source).walls).toEqual([]);
});

it('keeps projected objects out of a narrow undiscovered strip crossing the footprint',()=>{
  const s=board();
  s.areas.push(area(56,1,'unknown'),area(105,1,'unknown'));
  const room=createRoomSource()(s);
  expect(room.props).toEqual([]);
  expect(room.doors).toEqual([]);
});
