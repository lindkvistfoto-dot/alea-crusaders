import {afterEach,expect,it,vi} from 'vitest';
import {cameraAccess} from '../features/map/prometheus/encounter-visibility.js';
import {cameraSubjects,secondCamera} from '../features/map/prometheus/second-camera.js';
import {cinemaFeed} from '../features/map/prometheus/cinema-feed.js';
import {liveReader} from '../features/map/adventure-live.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {presentRoll} from '../features/map/prometheus/combat-presentation.js';
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});

function setup(gm=false){
 const map={id:'map',player_visible:true,fully_revealed:true};
 const context={gm,map,id:'f',active:true,separateBattle:true};
 const actors=['a','b'].map((id,i)=>({id,status:'active',visible_to_players:true,shown:true,
   model:i?'guard':'astrid',name_snapshot:id,x:30*i,y:0,r:16,angle:0}));
 const fight={id:'f',status:'active',active_actor_id:'a',round_number:1,map_id:'map'};
 const actions=[{id:'s',action_type:'attack',slot_key:'primary',status:'planned',combat_id:'f',
   combatant_id:'a',round_number:1,player_visible:true}];
 const state={actors,fight,actions,focus:'b',enabled:true,motion:true,
   cameraVisible:p=>cameraAccess(context,fight,actors,p)};
 return {state,context,actors,fight,actions};
}
it.each([true,false])('113 · MAX submits both visible subjects on the prepared battle without an exploration SVG, gm=%s',async gm=>{
 const {state,actors}=setup(gm);
 const feed={clientWidth:320,clientHeight:240,append:vi.fn(),closest:()=>section};
 const section={dataset:{view:'camera',battleId:'f',cameraMax:'true'},
  querySelector:q=>q==='.combat-camera-feed'?feed:{}};
 state.root={querySelector:()=>section};
 const canvas={setAttribute(){},remove(){}};
 const scene={canvas,limit:2048,draw:vi.fn(items=>items),destroy(){}};
 const open=vi.fn(async()=>scene),camera=secondCamera(open);
 camera.update(state,actors,null,0);await Promise.resolve();camera.update(state,actors,null,70);
 expect(open.mock.calls[0][0].profile.astridMax).toBe(true);
 expect(scene.draw.mock.calls[0][0].map(p=>p.id)).toEqual(['a','b']);
 expect(feed.append).toHaveBeenCalledWith(canvas);
 camera.stop();
});
it('113 · never borrows the GM view or treats missing discovery as permission',()=>{
 const {state,context,actors,fight}=setup();
 const subjects=()=>cameraSubjects(actors,state,null).map(p=>p.id);
 expect(subjects()).toEqual(['a','b']);
 actors[1].visible_to_players=false;expect(subjects()).toEqual(['a']);
 actors[1].visible_to_players=true;actors[1].state={in_reserve:true};expect(subjects()).toEqual(['a']);
 context.map.fully_revealed=false;expect(subjects()).toEqual([]);
 context.map.fully_revealed=true;context.map.player_visible=false;expect(subjects()).toEqual([]);
 context.map.player_visible=true;fight.map_id='wrong';expect(subjects()).toEqual([]);
 context.separateBattle=false;expect(subjects()).toEqual([]);
 actors[0].visual={ownerSVGElement:{querySelector:()=>({children:[{isPointInFill:()=>true}]})}};
 expect(subjects()).toEqual(['a']);
});
it('113 · attack, defence and damage use the same direction with an early remote event',()=>{
 const {state,actions,fight}=setup();
 const a=cinemaFeed(),b=cinemaFeed();
 for(const kind of ['attack','shield','body']){
  const event={actor:kind==='shield'?'b':'a',target:kind==='shield'?'a':'b',data:{kind,stage:'rolling'}};
  a.shared(event,fight,actions);b.shared(event,fight,[]);
  expect(b.read(state)).toEqual(a.read(state));
  expect(b.read(state).phase).toBe(({attack:'attack',shield:'defence',body:'damage'})[kind]);
 }
});
it('113 · early hints expire and never cross a round',()=>{
 vi.useFakeTimers();
 const {state,fight,actions}=setup(),feed=cinemaFeed();
 const early=()=>feed.shared({actor:'a',target:'b',data:{kind:'attack'}},fight,[]);
 early();vi.advanceTimersByTime(2600);expect(feed.read(state).phase).toBe('target');
 early();fight.round_number++;actions[0].round_number++;
 expect(feed.read(state).phase).toBe('target');
});
it('113 · reordered recovery and duplicate pushes yield one ordered presentation',async()=>{
 const seen=[],evt=revision=>({kind:'dice',revision});
 const read=vi.fn().mockResolvedValueOnce({revision:2,state:1,events:[]})
  .mockResolvedValueOnce({revision:5,state:2,events:[evt(5),evt(3),evt(4)]})
  .mockResolvedValueOnce({revision:3,state:1,events:[]});
 const reload=vi.fn(),reader=liveReader({responsive:true,available:()=>true,read,reload,
   deliver:e=>seen.push(e.revision)});
 await reader.start();reader.push(evt(3));await reader.refresh();await reader.refresh();reader.push(evt(4));
 expect(seen).toEqual([3,4,5]);expect(reload).toHaveBeenCalledOnce();reader.stop();
});
it('113 · counts locally drawn attacks once, and distinguishes lost result cards',()=>{
 vi.stubGlobal('document',{hidden:false});
 const queue=[];vi.stubGlobal('requestAnimationFrame',fn=>queue.push(fn));
 const meter=frameMeter();meter.start();
 const cue={row:{id:'private',action_type:'attack'}};
 meter.drawn('map',cue,[]);meter.drawn('map',cue,[]);meter.drawn('camera',cue,[],{id:'private'});
 for(const isConnected of [true,false])presentRoll({measurement:meter},'melee','result',
  {isConnected,getClientRects:()=>[{}],checkVisibility:()=>true});
 while(queue.length)queue.shift()();
 expect(meter.stop().combat).toEqual({map:1,camera:1,wounds:1,rolls:[{phase:'attack',frames:1,results:2}]});
});
