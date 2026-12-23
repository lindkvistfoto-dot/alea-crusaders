import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';

const read=file=>readFileSync(new URL('../features/'+file,import.meta.url),'utf8');
const runtime=read('combat/runtime.js');
const encounter=read('map/adventure-encounter.js');
const finish=runtime.slice(runtime.indexOf('async function combatFinishAndRecover()'),runtime.indexOf('function combatAttackWeaponOptions('));

function controls(status){
  const activeCombat={id:'attempt',status};
  const window={aleaAskEncounterFinishReason:vi.fn(async()=>'interrupted'),combatPersistFinishedSummary:vi.fn()};
  const scope={
    window,activeCombat,combatStopBusy:false,combatCanManage:()=>true,$:()=>null,
    combatAllEnemiesDefeated:()=>false,combatants:[],combatAmmoSpends:[],
    renderCombatGmControls:vi.fn(),
    renderCombat:vi.fn(()=>{if(activeCombat.status!=='completed')throw Error('3D redraw');}),
    loadActiveCombat:async()=>{activeCombat.status='completed';},
    submitGroupEnding:vi.fn(async()=>({allowed:false})),alert:vi.fn(),console:{warn:vi.fn(),error:vi.fn()}
  };
  runInNewContext(finish,scope);
  return scope;
}

it.each(['active','paused'])('finishes %s combat once without redrawing the broken board',async status=>{
  const scope=controls(status);
  scope.renderCombatGmControls.mockImplementation(()=>{throw Error('Initiative animation');});
  await Promise.all([scope.combatFinishAndRecover(),scope.combatFinishAndRecover()]);
  expect(scope.window.aleaAskEncounterFinishReason).toHaveBeenCalledOnce();
  expect(scope.submitGroupEnding).toHaveBeenCalledOnce();
  expect(scope.window.combatPersistFinishedSummary).toHaveBeenCalledWith('attempt',{allowed:false});
  expect(scope.combatStopBusy).toBe(false);
  expect(scope.renderCombat).toHaveBeenCalledOnce();
  expect(scope.alert).not.toHaveBeenCalled();
});

it('re-enables controls after cancel or failed save and retries only on a fresh confirmation',async()=>{
  const scope=controls('active');
  scope.window.aleaAskEncounterFinishReason.mockResolvedValueOnce(null);
  scope.submitGroupEnding.mockRejectedValueOnce(Error('Offline'));
  let disabled;
  scope.renderCombatGmControls.mockImplementation(()=>{disabled=scope.combatStopBusy;});
  await scope.combatFinishAndRecover();
  expect(disabled).toBe(false);
  expect(scope.submitGroupEnding).not.toHaveBeenCalled();
  await scope.combatFinishAndRecover();
  expect(disabled).toBe(false);
  expect(scope.alert).toHaveBeenCalledOnce();
  expect(scope.window.combatPersistFinishedSummary).not.toHaveBeenCalled();
  await scope.combatFinishAndRecover();
  expect(scope.window.aleaAskEncounterFinishReason).toHaveBeenCalledTimes(3);
  expect(scope.submitGroupEnding).toHaveBeenCalledTimes(2);
  expect(scope.window.combatPersistFinishedSummary).toHaveBeenCalledOnce();
});

it('keeps Kandra restart independent of turn visuals and excludes a simultaneous finish from the parent',async()=>{
  const context={gm:true,active:true,id:'attempt',confirm:vi.fn(async()=>true),refresh:vi.fn(),finishing:vi.fn()};
  const window={renderCombatGmControls:()=>{throw Error('Initiative animation');}};
  const scope={
    window,context,combatStopBusy:false,activeCombat:{id:'attempt',status:'active',active_actor_id:'actor'},
    centralCampaignId:'kandra',KANDRA_CAMPAIGN:'kandra',ALEA_SUPABASE_CONFIG:{url:'https://wkiuyklzzroavclnsxna.supabase.co'},
    document:{getElementById:()=>null},headers:{},dbJson:vi.fn(async()=>'replacement'),combatFinishAndRecover:vi.fn()
  };
  const block=(from,to)=>encounter.slice(encounter.indexOf(from),encounter.indexOf(to,encounter.indexOf(from)));
  runInNewContext(block('  let rollingOpening=','  async function rollOpening()')+
    block('  function renderEncounterActions()', '  combatSelectedSceneId=null;')+
    block('  const finish=combatFinishAndRecover;', '  if(context.desktopMenu)')+
    '\nrestartReady=true;',scope);
  await Promise.all([scope.restartTestFight(),window.combatFinishAndRecover(),scope.restartTestFight()]);
  expect(scope.combatFinishAndRecover).not.toHaveBeenCalled();
  expect(context.confirm).toHaveBeenCalledOnce();
  expect(scope.dbJson).toHaveBeenCalledOnce();
  expect(scope.dbJson).toHaveBeenCalledWith('rpc/restart_kandra_encounter',expect.objectContaining({body:'{"p_encounter":"attempt"}'}));
  expect(context.refresh).toHaveBeenCalledOnce();
  context.confirm.mockImplementationOnce(async()=>{scope.activeCombat.id='another';return true;});
  await scope.restartTestFight();
  expect(context.confirm).toHaveBeenCalledTimes(2);
  expect(scope.dbJson).toHaveBeenCalledOnce();
  scope.activeCombat.id='attempt';
  context.active=false;
  await scope.restartTestFight();
  await window.combatFinishAndRecover();
  expect(scope.combatFinishAndRecover).not.toHaveBeenCalled();
  expect(scope.dbJson).toHaveBeenCalledOnce();
});
