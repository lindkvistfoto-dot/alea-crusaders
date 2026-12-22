import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';

const read=name=>readFileSync(new URL('../features/combat/'+name+'.js',import.meta.url),'utf8');
const runtime=read('runtime');
function part(name){
  const i=runtime.indexOf('function '+name+'(');
  if(i<0)throw Error('Missing combat function '+name);
  return runtime.slice(i,runtime.indexOf('\n}',i)+2);
}

// Exercise the classic runtime using its real SVG, terrain and blocking checks.
// Count calls rather than asserting timings that depend on the CI machine.
const fixture=Function('combatants','gm','combatGmPlacementId','planning','combatHexes','rows',`
  ${read('footprint')}
  ${['combatRuntimeGeometry','combatRuntimeHexCells','combatAreasForHex','combatAreaTerrainForHex',
    'combatFootprintCanStand','combatTerrainIsWall','combatMovementOccupied','combatAirCorridor',
    'combatIndicatorActorVisible','combatHexPoints','combatMovementHitTargetsHtml','renderCombatMap'].map(part).join('\n')}
  const combatRuntimeMapMeta={width:1600,height:1000},activeCombat={settings:{rows}},
    combatBattlefieldObjects=[],combatAreaEffects=[],combatIndicatorSnapshot=null,combatRuntimeMapUrl='',
    combatAreaDraftCenter=null,combatAreaPlacementActive=false,combatHexTriggerSelected=[],combatHexTriggerPlacement=false,
    combatMovementPlan=null,combatMapView={zoom:1},combatMapEnsureView=()=>{},combatMapViewBox=g=>g,
    combatCanManage=()=>gm,combatActiveActor=()=>planning,combatMovementPlanningActor=()=>planning,
    combatIsMovementPlanning=row=>row===planning,combatReachableHexes=()=>new Map(),combatChosenAction=()=>null,
    combatCurrentAttackTargets=()=>new Map(),combatMiniatureDefs=()=>'',combatMapTokenHtml=()=>'';
  const cells=combatRuntimeHexCells,footprint=combatFootprintCells;
  let grids=0,footprints=0;
  combatRuntimeHexCells=()=>{grids++;return cells();};
  combatFootprintCells=(...args)=>{footprints++;return footprint(...args);};
  return {
    render(){
      grids=footprints=0;
      const svg=renderCombatMap();
      return {svg,grids,footprints};
    },
    legal(actor){
      const terrain=new Map(cells().map(cell=>[cell.key,cell]));
      return [...terrain.values()].filter(c=>c.movement_mode!=='blocked'&&
        combatFootprintCanStand(actor,c.q,c.r,undefined,terrain)).map(combatFootprintKey);
    }
  };
`);
const at=(id,q,r,state={})=>({id,q,r,status:'active',visible_to_players:true,state});
function keys(svg,name){
  return [...svg.matchAll(/<polygon class="([^"]*)" data-q="(-?\d+)" data-r="(-?\d+)"/g)]
    .filter(([,classes])=>classes.split(' ').includes(name)).map(([,_,q,r])=>q+','+r);
}

it('validates GM placements against one fresh terrain snapshot, including rotated footprints and walls',()=>{
  const actor=at(11,0,0,{in_reserve:true,footprint:{shape:'triangle3',facing:0}});
  const terrain=[{q:2,r:3,notes:'wall'},{q:4,r:3,movement_mode:'blocked'}];
  const board=fixture([actor,at(2,2,2),at(3,3,2,{footprint:{shape:'line2'}})],true,'11',null,terrain,10);
  for(let turn=0;turn<6;turn++){
    actor.state.footprint.facing=turn;
    const {grids,svg}=board.render();
    expect(grids).toBe(1);
    const legal=board.legal(actor);
    expect(legal.length).toBeGreaterThan(0);
    expect(keys(svg,'gm-placement-hex')).toEqual(legal);
    terrain.push({q:turn,r:4,movement_mode:'blocked'});
  }
});

it('collects only visible occupied hexes once per map and excludes the whole planning footprint',()=>{
  const planner=at(1,1,1,{footprint:{shape:'triangle3'}});
  const actors=[planner,at(2,2,3,{footprint:{shape:'line2',facing:1}}),
    {...at(3,4,3),status:'dead'},at(4,4,2,{in_reserve:true}),
    {...at(5,5,2),visible_to_players:false},{...at(6,1,4),status:'removed'}];
  const board=fixture(actors,false,'2',planner,[],16);
  const a=board.render();
  expect(keys(a.svg,'move-occupied')).toEqual(['2,3','4,3','2,4']);
  expect(keys(a.svg,'gm-placement-hex')).toEqual([]);
  expect(a.footprints).toBeLessThanOrEqual(2*actors.length);
  actors[1].state.in_reserve=true;
  actors[4].visible_to_players=true;
  expect(keys(board.render().svg,'move-occupied')).toEqual(['5,2','4,3']);
});
