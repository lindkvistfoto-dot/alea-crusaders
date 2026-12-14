// Drive the normal DEV player UI against the actual PostgreSQL turn RPC.
// Only the transport and read projections are local. No GM session exists
// until both player orders and the handoff have committed.
import assert from 'node:assert/strict';
import {serverDatabase} from '../tests/fixtures/player-server.mjs';
import {id} from '../tests/fixtures/icarus-db.mjs';

export async function serverGame(tables){
  const db=await serverDatabase(),sent=[];
  const read=async sql=>(await db.query(sql)).rows;
  async function load(){
    const [fight]=await read('select * from combat_instances');
    // Keep the synthetic private checkpoint inside PostgreSQL.
    fight.settings={origin:'adventure',position_scope:'battle',rows:12};
    tables.combat_instances=[fight];
    tables.combatants=(await read('select * from combatants order by sort_order')).map(c=>({...c,
      movement_remaining:Number(c.movement_remaining),max_kp:12,max_psy:14,current_psy:14,action_plan:[]}));
    tables.combat_actions=await read('select * from combat_actions');
    tables.combat_log=await read('select * from combat_log');
  }
  await load();
  return {
    async rpc(role,{operation,args}){
      const uid=role==='player'?id(2):role==='other'?id(4):id(3);
      const data=await db.transaction(async t=>{
        await t.exec(`set local role authenticated;set local fixture.uid='${uid}'`);
        return (await t.query('select public.adventure_player_turn($1,$2,$3) result',[id(1),operation,args])).rows[0].result;
      });
      if(operation==='send'){
        assert.equal(data.committed,true);
        sent.push(args.command.kind);await load();
      }
      return data;
    },
    async run(page){
      try{
        const p=await page('player');
        const arm=frame=>frame.evaluate(()=>{
          document.addEventListener('click',()=>{window.orderClick=performance.now();},{capture:true});
        });
        const elapsed=frame=>frame.evaluate(()=>Math.round(performance.now()-window.orderClick));
        await arm(p);
        assert.equal(await p.evaluate(()=>window.ALEA_SUPABASE_CONFIG?.name),'development');
        const click=s=>p.locator(s).first().click({timeout:5000});
        await click('.combat-row-move');
        await p.waitForFunction(()=>combatSetMovementPreview(4,5,{render:false}),null,{timeout:6000});
        await click('.combat-row-move');
        await p.waitForFunction(()=>combatActiveActor()?.q===4&&aleaPlayerTurns.can(combatActiveActor()),null,{timeout:6000});
        const moveReadyMs=await elapsed(p);
        await click('.combat-row-action');
        await p.locator('#turnOtherNote').fill('Vinkar',{timeout:5000});
        await click('[onclick^="aleaPlayerTurns.other"]');
        await p.waitForFunction(()=>combatActions.some(a=>a.result?.description==='Vinkar')&&aleaPlayerTurns.can(combatActiveActor()),null,{timeout:6000});
        await click('.combat-row-end');
        await p.waitForFunction(()=>combatActiveActor()?.name_snapshot==='B',null,{timeout:6000});
        const endMs=await elapsed(p);
        const other=await page('other');
        await arm(other);
        assert.equal(await other.locator('.combat-row-end').isEnabled(),true);
        await other.locator('.combat-row-end').first().click({timeout:5000});
        await other.waitForFunction(()=>combatActiveActor()?.name_snapshot==='Vakt',null,{timeout:6000});
        const secondEndMs=await elapsed(other);
        assert.deepEqual(sent,['move','select','end','end']);
        assert.deepEqual(await read('select steps from walks'),[{steps:1}]);
        const gm=await page('gm');
        assert.equal(await gm.evaluate(()=>combatActiveActor()?.name_snapshot),'Vakt');
        assert.equal(await gm.evaluate(()=>combatants.find(a=>a.name_snapshot==='Lyra').q),4);
        assert.ok([moveReadyMs,endMs,secondEndMs].every(x=>Number.isFinite(x)&&x>=0));
        console.log('UI_METRICS '+JSON.stringify({moveReadyMs,endMs,secondEndMs}));
        console.log('PASS two players, late GM, single walk, orders',sent);
      }finally{await db.close();}
    }
  };
}
