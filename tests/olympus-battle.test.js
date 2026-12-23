import {afterEach,expect,it,vi} from 'vitest';
import {connectOlympusBattle} from '../features/map/olympus/battle.js';
import {createSelection} from '../features/map/olympus/selection.js';

vi.mock('../features/map/olympus/selection.js',()=>({createSelection:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();});

function frame({gm=true,dev=true,separate=false}={}){
  const win=Object.assign(new EventTarget(),{ALEA_SUPABASE_CONFIG:{name:dev?'development':'production'}});
  vi.stubGlobal('window',win);
  vi.stubGlobal('supabaseSession',{user:{id:'sl'}});
  vi.stubGlobal('centralCampaignId','kandra');
  vi.stubGlobal('activeCombat',{id:'fight',campaign_id:'kandra',status:'active',active_actor_id:'a',round_number:3});
  vi.stubGlobal('combatMovementDrag',null);
  vi.stubGlobal('combatants',[
    {id:'a',name_snapshot:'Astrid',private:'state'},
    {id:'b',name_snapshot:'Vakt'},{id:'r',state:{in_reserve:true}}
  ]);
  vi.stubGlobal('combatIndicatorActorVisible',(row,manager)=>manager&&!row.state?.in_reserve);
  const observe=vi.fn(),disconnect=vi.fn();
  let redraw;
  vi.stubGlobal('MutationObserver',class {
    constructor(cb){redraw=cb;this.observe=observe;this.disconnect=disconnect;}
  });
  const selection={ids:()=>['b'],clear:vi.fn(),destroy:vi.fn()};
  createSelection.mockReturnValue(selection);
  const context={gm,id:'fight',camera:separate?null:()=>({}),olympusSync:vi.fn(),
    olympusActive:owner=>owner===supabaseSession.user.id,attach(api){Object.assign(this,api);}};
  const focus=vi.fn(),host={},surface=vi.fn(()=>({}));
  connectOlympusBattle(context,host,surface,focus);
  return {context,selection,focus,surface,host,observe,disconnect,redraw,win};
}

it.each([{gm:false},{dev:false}])('does not connect a non-GM or non-DEV board %o',settings=>{
  const {context,observe}=frame(settings);
  expect(createSelection).not.toHaveBeenCalled();
  expect(context.olympusBattle).toBeUndefined();
  expect(observe).not.toHaveBeenCalled();
});

it('reports visible names, turn and local selection on shell replacements without changing the combat target',()=>{
  const {context,selection,focus,host,observe,redraw}=frame();
  const battle=context.olympusBattle();
  expect(battle.rows).toEqual([{id:'a',name:'Astrid',active:true},{id:'b',name:'Vakt',active:false}]);
  expect(battle.turn).toBe('SR 3 · Astrid');
  expect(battle.slotCamera).toBeNull();
  expect(battle.selected).toEqual(['b']);
  expect(battle.focus('r')).toBe(false);
  expect(battle.focus('b')).toBe(true);
  expect(focus).toHaveBeenCalledExactlyOnceWith('b');
  expect(activeCombat.active_actor_id).toBe('a');
  battle.clear();
  expect(selection.clear).toHaveBeenCalledOnce();
  expect(observe).toHaveBeenCalledWith(host,{childList:true});
  const options=createSelection.mock.calls[0][0];
  options.onChange();
  activeCombat.active_actor_id='b';redraw();
  expect(context.olympusSync).toHaveBeenCalledTimes(2);
  expect(context.olympusBattle().turn).toBe('SR 3 · Vakt');
});

it('invalidates held callbacks on scene, role and account changes and disconnects on pagehide',()=>{
  const {context,selection,focus,surface,disconnect,win}=frame({separate:true});
  const held=context.olympusBattle();
  expect(held.slotCamera).toBeTruthy();
  combatMovementDrag={};
  expect(held.focus('a')).toBe(false);
  expect(createSelection.mock.calls[0][0].active()).toBe(false);
  combatMovementDrag=null;
  surface.mockReturnValueOnce(null);
  expect(context.olympusBattle()).toBeNull();
  activeCombat.id='other';
  expect(context.olympusBattle()).toBeNull();
  activeCombat.id='fight';
  supabaseSession.user.id='other';
  expect(context.olympusBattle()).toBeNull();
  expect(held.slotCamera.apply({x:1,y:2,zoom:3})).toBe(false);
  expect(held.slotCamera.read()).toBeNull();
  held.clear();held.focus('a');
  expect(selection.clear).not.toHaveBeenCalled();
  expect(focus).not.toHaveBeenCalled();
  supabaseSession.user.id='sl';
  context.olympusActive=()=>false;
  expect(context.olympusBattle()).toBeNull();
  context.olympusActive=()=>true;
  win.dispatchEvent(new Event('pagehide'));
  expect(context.olympusBattle()).toBeNull();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(selection.destroy).toHaveBeenCalledOnce();
});
