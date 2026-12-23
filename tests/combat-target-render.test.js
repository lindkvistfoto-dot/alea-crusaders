import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';

const scripts=['../features/combat/footprint.js','../features/combat/runtime.js','./fixtures/combat-target-render.js']
  .map(path=>readFileSync(new URL(path,import.meta.url),'utf8'));
function fixture(){
  const body={querySelector(){},querySelectorAll(){return [];}};
  const win={console,addEventListener(){},document:{
    addEventListener(){},getElementById:id=>id==='combatBody'?body:null,
  }};
  win.window=win;
  for(const script of scripts)runInNewContext(script,win);
  return {win,body,targets:()=>[...win.combatCurrentAttackTargets().keys()]};
}

it('shares one live terrain grid and target list between the seven cards, panel and SVG',()=>{
  const {win,body,targets}=fixture();
  expect(win.renderMeasuredCombat()).toEqual({grids:1,cells:1255,targetLists:1});
  expect(body.innerHTML).toMatch(/data-combatant-id="p1" class="[^"]*selected attack-target/);
  expect(body.innerHTML).toContain('möjligt mål · 1 hex');
  expect(targets()).toEqual(['p1']);
  win.combatActionWeapon=()=>({category:'projectile',name:'Båge',range:'20 m'});
  expect(targets()).toEqual(['p1','p4','p5','p6']);
  expect(win.renderMeasuredCombat().grids).toBe(1);
  expect(body.innerHTML).toContain('möjligt mål · 4 hex');
  win.combatHexes.push({q:2,r:6,notes:'wall'});
  expect(targets()).toEqual(['p1']);
  expect(win.renderMeasuredCombat().grids).toBe(1);
  expect(body.innerHTML).not.toContain('möjligt mål · 4 hex');
  win.combatants[1].visible_to_players=false;
  expect(targets()).toEqual([]);
});

it('drops the snapshot on failure and before any DOM callbacks or follow-up commands',()=>{
  const {win,body,targets}=fixture();
  const map=win.renderCombatMap;
  win.renderCombatMap=()=>{throw Error('map error');};
  expect(()=>win.renderMeasuredCombat()).toThrow('map error');
  win.combatActions[0].status='resolved';
  expect(targets()).toEqual([]);
  win.renderCombatMap=map;
  win.combatActions[0].status='planned';
  let atCommit;
  Object.defineProperty(body,'innerHTML',{set(){
    win.combatants[1].status='removed';
    atCommit=targets();
  }});
  win.renderMeasuredCombat();
  expect(atCommit).toEqual([]);
});

it('checks intervening doors even for an adjacent strike that needs no terrain lookup',()=>{
  const {win,targets}=fixture();
  win.combatants.length=2;
  win.combatRuntimeHexCells=()=>{throw Error('No intermediate cells');};
  expect(targets()).toEqual(['p1']);
  win.aleaOpenSpell={obscures:()=>true};
  expect(targets()).toEqual([]);
});

it('paints controls once per confirmed read, including pause and the completed report',async()=>{
  const {win}=fixture();
  const noop=()=>{};
  const snapshot={fight:win.activeCombat,actors:win.combatants,actions:win.combatActions,
    hexes:[],log:[],objects:[],areas:[],effects:[]};
  Object.assign(win,{aleaReadEncounterBoard:async()=>snapshot,combatLoadActorImageSources:noop,
    combatHydrateFigureIdentity:noop,combatMagicCarouselRecordCasts:noop,combatLoadAmmoSpends:noop,
    combatExpireElapsedEffects:noop,loadCombatRuntimeBackground:noop,renderCombatGmControls:vi.fn()});
  runInNewContext("combatEffectRegistry=[{id:'known'}]",win);
  for(const status of ['active','paused','completed']){
    snapshot.fight.status=status;
    win.renderCombatGmControls.mockClear();
    expect(await win.loadActiveCombat('f')).toBe(snapshot.fight);
    expect(win.renderCombatGmControls).toHaveBeenCalledTimes(1);
  }
});

it('measures a live board once and preserves the controls when recording fails',()=>{
  const {win}=fixture();
  win.performance={now:vi.fn().mockReturnValueOnce(11).mockReturnValueOnce(19)};
  const board=vi.fn(()=>{throw Error('recorder stopped');});
  win.aleaPrometheus={measurement:{board}};
  win.renderCombatGmControls=vi.fn();
  win.renderMeasuredCombat();
  expect(board).toHaveBeenCalledExactlyOnceWith(8);
  expect(win.renderCombatGmControls).toHaveBeenCalledTimes(1);
});

it('reuses corner coordinates only while centre and size match, always rebuilding hex state',()=>{
  const {win,body}=fixture();
  const original=win.combatHexPoints;
  const calls=vi.spyOn(win,'combatHexPoints');
  const render=()=>{
    calls.mockClear();
    win.renderMeasuredCombat();
    return {html:body.innerHTML,calls:calls.mock.calls.length};
  };
  const initial=render(),repeat=render();
  expect(repeat.html).toBe(initial.html);
  expect(initial.calls-repeat.calls).toBe(1255);
  win.combatHexes.push({q:2,r:6,notes:'wall'});
  expect(render().html).not.toBe(initial.html);
  for(const key of ['offset_x','offset_y','hex_scale']){
    win.activeCombat.settings[key]=key==='hex_scale'?1.1:7;
    const updated=render();
    expect(updated.calls).toBeGreaterThan(900);
    const cell=win.combatRuntimeHexCells()[0];
    const radius=win.combatRuntimeGeometry().size*.97;
    expect(updated.html).toContain('points="'+original(cell.x,cell.y,radius)+'"');
    expect(render().html).toBe(updated.html);
  }
});
