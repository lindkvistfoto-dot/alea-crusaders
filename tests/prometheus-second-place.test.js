import {afterEach,expect,it,vi} from 'vitest';
import {placeTheme,secondPlace} from '../features/map/prometheus/second-place.js';
import {createRoomSource} from '../features/map/prometheus/room-source.js';
import {roomLamp} from '../features/map/prometheus/room-light.js';

const map={id:'map',name:'Skelettbyn',width:1200,height:800,pixels_per_meter:30,player_visible:true};
const rect={cx:120,cy:100,r:20};
const area=(x,width,status)=>({shape_type:'rect',shape_data:{x,y:0,width,height:400},status});
const torch=(x,y)=>roomLamp({type:'fackla',on:true,color:'#ffc020',intensity:1,motion:.3},[x,y],250);

it.each([
  ['Skelettbyn','village'],['Bystrid Skelett – spelprov','village'],['Byn','village'],
  ['Skelettbyn – Gravkapellet','chapel'],['Skelettbyns kyrka','chapel'],
  ['Gravkapellet – Katakomberna','catacomb'],['Skogsbrynet','forest'],['Slätten','field']
])('uses the released location for %s',(name,theme)=>{
  expect(placeTheme({...map,name},'outdoor',false,false)).toBe(theme);
});

it('does not use private maps or campaign notes to choose scenery',()=>{
  expect(placeTheme({...map,player_visible:false},'indoor',false)).toBe('field');
  expect(placeTheme(map,'indoor',false,true)).toBe('field');
  expect(placeTheme({...map,name:'Rum 2',notes:'Gravkapellet'},'indoor')).toBe('catacomb');
});

it('keeps discoveries and door gaps, localises lamps once and drops revoked geometry',()=>{
  const read=createRoomSource(),s={cameraTheme:'village'};
  const chest={x:120,y:80,definition:{object_type:'chest',width_m:.5,depth_m:.5,name:'Private'}};
  const source={map,areas:[area(10,260,'explored'),area(175,20,'unknown')],
    lamps:[torch(140,80),torch(190,80)],objects:{player:true,rows:[
      chest,{...chest,x:187},{...chest,x:132,player_visible:false},
      {x:120,y:100,opened:true,door_swing:90,definition:{object_type:'door',width_m:1,depth_m:.2}},
      {x:60,y:120,secret_door:true,definition:{object_type:'door',width_m:1,depth_m:.2}}
    ]},config:{visibleFaces:[{light:true,points:[[0,100],[500,100]],face:[[0,104],[500,104]]}]}};
  const board=read(source);
  const a=secondPlace(s,rect,board,200);
  expect(a.theme).toBe('village');
  expect(a.room.props).toHaveLength(1);
  expect(a.room.doors).toHaveLength(1);
  expect(a.room.doors[0].open).toBe(true);
  expect(a.room.walls.length).toBeGreaterThan(1);
  for(const {a:start,b} of a.room.walls){
    expect(b[0]<=105||start[0]>=135).toBe(true);
    expect(b[0]<=175||start[0]>=195).toBe(true);
  }
  expect(a.room.lamps).toBeUndefined();
  expect(a.lights).toHaveLength(1);
  expect(a.lights[0]).toMatchObject({x:1,y:1.75,z:-1,color:0xffc020,range:12.5});
  const b=secondPlace(s,{...rect,cx:122},board,350);
  expect(b.room).toBe(a.room);
  expect(b.lights[0].x).toBe(.9);
  expect(b.lights[0].power).not.toBe(a.lights[0].power);
  expect(secondPlace(s,rect,board,350,true).lights).toEqual(secondPlace(s,rect,board,123,true).lights);
  expect(JSON.stringify(a)).not.toContain('Private');
  source.areas[0].status='unknown';
  expect(secondPlace(s,rect,read(source))).toEqual({theme:'village',lights:[]});
});

it('bounds architecture on large maps, even if a single span crosses the entire board',()=>{
  const many=Array.from({length:25},(_,i)=>({x:121+i,y:120,kind:'barrel'}));
  const large={props:many,walls:[{a:[0,80],b:[90000,80],material:'stone'}],lamps:many.map(p=>torch(p.x,p.y))};
  const a=secondPlace({},rect,large);
  expect(a.room.props).toEqual(many.slice(0,5));
  expect(a.room.walls.length).toBeGreaterThan(0);
  expect(a.room.walls.length).toBeLessThanOrEqual(8);
  expect(a.room.walls.every(w=>w.b[0]<400)).toBe(true);
  expect(a.lights).toHaveLength(3);
  const b=secondPlace({},{...rect,cx:49900},large);
  expect(b.room.props).toEqual([]);
  expect(b.room.walls.every(w=>w.a[0]>49000)).toBe(true);
  expect(b.lights).toEqual([]);
});

afterEach(()=>vi.unstubAllGlobals());
it('uses the current encounter map through the embedded DEV camera bridge',{timeout:15000},async()=>{
  const context={id:'fight',map,active:true,presented:true,separateBattle:false,mapEnvironment:'indoor'};
  const parent={aleaAdventureEncounterContext:()=>context};
  const globals={window:{parent,ALEA_SUPABASE_CONFIG:{name:'development'}},
    document:{getElementById:()=>({after(){}}),querySelector:()=>null,createElement:()=>({setAttribute(){}})},dbJson:vi.fn(),supabaseSession:{user:{id:'viewer'}},
    activeCombat:{id:'fight',campaign_id:'game',status:'active'},centralCampaignId:'game',
    matchMedia:()=>({matches:false}),combatRuntimeGeometry:()=>({size:20}),
    combatants:[],combatActions:[],combatSelectedTargetId:null,combatMovementPlan:null};
  for(const [name,value] of Object.entries(globals))vi.stubGlobal(name,value);
  const controller=await import('../features/map/prometheus/controller.js');
  let view;
  const capture=vi.spyOn(controller,'prometheus').mockImplementation(options=>{
    view=options.view;
    throw Error('view acquired');
  });
  try{
    const {enterEmbeddedEncounter}=await import('../features/map/adventure-encounter.js');
    await expect(enterEmbeddedEncounter()).rejects.toThrow('view acquired');
    expect(secondPlace(view(),rect).theme).toBe('village');
    context.map={...map,name:'Gravkapellet'};
    expect(secondPlace(view(),rect).theme).toBe('chapel');
    context.separateBattle=true;
    context.map={...map,name:'Bystrid Skelett – spelprov',fully_revealed:true};
    expect(secondPlace(view(),rect).theme).toBe('village');
    context.map.fully_revealed=false;
    expect(secondPlace(view(),rect).theme).toBe('field');
    expect(globals.dbJson).not.toHaveBeenCalled();
  }finally{capture.mockRestore();}
});
