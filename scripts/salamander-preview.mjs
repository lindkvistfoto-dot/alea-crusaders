// Append an output directory after origin and cutout in the pose acceptance script.
// RECORD=1 also captures the player video. Synthetic board, resolved rolls and REST.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
export function fixture({actors,hero,fight,map,path,origin,makeActor,film}){
 mkdirSync(film,{recursive:true});
 actors.splice(1);
 const astrid=makeActor('Astrid Eldhjärta','character',10);
 actors.push(astrid);
 map.image_url=origin+'/floor.png';
 const template={id:randomUUID(),name:'Eldsalamander',attributes:{KP:7,SMI:10,FORFLYTTNING:20}};
 const config={pixelsPerMeter:46.67,environment:'indoor',darkness:.76,lights:[],
  freeSight:{width:116,height:84,runs:[[0,9744]]},
  geometry:[{points:[[580,0],[580,410]],closed:false,light:true,movement:true}]};
 const floor='<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="840"><defs><pattern id="stone" width="96" height="64" patternUnits="userSpaceOnUse"><rect width="96" height="64" fill="#aaa59c"/><path d="M0 0H96M0 32H96M0 0V32M48 32V64" stroke="#65676a" stroke-width="2"/></pattern></defs><rect width="1160" height="840" fill="url(#stone)"/><path d="M580 0V410" stroke="#12151a" stroke-width="28"/><path d="M580 0V410" stroke="#ddd3bd" stroke-width="14" stroke-dasharray="34 3"/></svg>';
 function request(table,params,options,gm){
  if(table==='rpc/move_adventure_combatant'){
   const {p_combatant_id,p_path}=JSON.parse(options.body);
   const a=actors.find(a=>a.id===p_combatant_id);
   const {q,r}=p_path.at(-1);
   Object.assign(a,{q,r,movement_remaining:a.movement_remaining-p_path.length});
   return a;
  }
  if(table==='campaign_map_academy')return [{configuration:config}];
  if(table==='rpc/read_campaign_map_academy_player')return config;
  if(table==='campaign_npcs')return [template];
  if(table==='rpc/read_adventure_eldsalamander_poses')return actors.filter(a=>a.source_type==='npc'&&a.status==='active'&&(gm||a.visible_to_players)).map(a=>({combatant_id:a.id,image_path:path}));
  if(table==='combatants'&&options.method==='POST'){
   const a=JSON.parse(options.body);actors.push(a);return [a];
  }
  if(table==='combatants'&&options.method==='PATCH'){
   const a=actors.find(a=>'eq.'+a.id===params.get('id'));
   Object.assign(a,JSON.parse(options.body));return [a];
  }
 }
 async function run(open,checkFire){
  const viewport={width:1440,height:960};
  const sl=await open(true,viewport),player=await open(false,viewport);
  console.log("mount");
  let s=await sl.mount(),p=await player.mount();
  const refresh=async()=>Promise.all([s,p].map(f=>f.evaluate(id=>loadActiveCombat(id),fight.id)));
  const pixels={};
  const snap=async(f,name)=>{
   console.log("snap",name,Date.now());
   const board=f.locator('.combat-map-svg');
   await board.locator('foreignObject canvas').waitFor({state:'attached',timeout:8000});
   await f.waitForTimeout(460);
   const shot=await board.screenshot({path:film+'/'+name+'.png',timeout:10000});
   // Sample floor, away from silhouettes. Normalize to the reference viewport.
   pixels[name]=await f.evaluate(async data=>{
    const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
    const canvas=document.createElement('canvas');canvas.width=706;canvas.height=512;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,706,512);
    return [[382,140],[127,159],[276,132]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[0]);
   },shot.toString('base64'));
   if(process.env.RECORD&&f===p)await player.page.screenshot({path:film+'/screen-'+name+'.png'});
  };
  async function cast(caster,grade,count,places){
   console.log("cast",grade);
   const start=actors.length;
   assert.ok(await s.evaluate(async({caster,grade,count})=>{
    const action={id:crypto.randomUUID(),round_number:1,combatant_id:caster,status:'resolved',
     result:{success:true,effect_grade:grade},source_data:{spell_name:'FRAMMANA/SKICKA BORT ELEMENTAR – ELD (F)',duration_text:'Sx1 SR',
      ...(count>1?{item_magic:{item_name:'Dödsbringaren',effect_multiplier:count,psy_source:'artifact'}}:{})}};
    combatActions=[action];
    return combatCreateElementalFromSpell(action.id);
   },{caster:caster.id,grade,count}));
   const created=actors.slice(start);
   assert.equal(created.length,count);
   for(const [i,a] of created.entries()){
    await place(a,...places[i]);
    assert.equal(a.status,'active');
   }
   await refresh();
   return created;
  }
  async function place(a,q,r){
   await s.evaluate(async({id,q,r})=>{combatGmPlacementId=id;await combatChooseGmHex(null,q,r)},{id:a.id,q,r});
   assert.deepEqual([a.q,a.r],[q,r]);
  }
  for(const [grade,q] of [[1,-1],[2,2],[3,5],[4,8]])await cast(hero,grade,1,[[q,7]]);
  await checkFire(s,4);
  await snap(s,'grades');
  assert.equal(await s.evaluate(()=>{
   const cells=combatRuntimeHexCells();
   const lane=n=>new Map(cells.filter(h=>h.r>=9&&h.r<9+n).map(h=>[h.key,h]));
   const large=combatants.filter(a=>a.state?.effect_grade>=3);
   return large.length===2&&large.every(a=>
    [0,1,2,3,4,5].every(f=>!combatFootprintCanStand(a,2,9,f,lane(1)))&&
    combatFootprintCanStand(a,2,9,0,lane(2)));
  }),true);
  actors.splice(2);await refresh();
  await checkFire(p,0);
  await snap(p,'00');
  const [big]=await cast(hero,2,1,[[5,3]]);
  fight.active_actor_id=big.id;
  await refresh();
  await s.evaluate(()=>window.aleaPrepareMovement(combatActiveActor()));
  await snap(p,'01');
  let i=2;
  for(const pos of [[4,4],[4,5],[3,6],[3,7],[4,7],[5,7],[6,6],[7,5],[7,4]]){
   assert.ok(await s.evaluate(([q,r])=>moveActiveCombatantToHex(q,r),pos),'movement '+pos);
   await refresh();await snap(p,String(i++).padStart(2,'0'));
  }
  fight.active_actor_id=astrid.id;await refresh();
  const small=await cast(astrid,1,4,[[1,4],[2,4],[1,5],[2,5]]);
  assert.equal(new Set(small.map(a=>a.source_instance_key)).size,4);
  await checkFire(p,5);
  await snap(p,'11');await snap(s,'gm');
  fight.active_actor_id=hero.id;fight.round_number=2;await refresh();
  await Promise.all([sl.page.reload(),player.page.reload()]);
  s=await sl.mount();p=await player.mount();
  for(const f of [s,p])assert.equal(await f.locator('[data-summon-pose]').count(),5);
  await snap(p,'12');
  small[0].visible_to_players=false;await refresh();
  assert.equal(await p.locator('[data-summon-pose]').count(),4);
  assert.equal(await s.locator('[data-summon-pose]').count(),5);
  await Promise.all([checkFire(s,5),checkFire(p,4)]);
  await snap(p,'13');await snap(s,'hidden-gm');
  await s.evaluate(id=>combatDismissElemental(id),big.id);
  await refresh();assert.equal(await p.locator('[data-summon-pose]').count(),3);
  await checkFire(p,3);
  await snap(p,'14');
  const near=(a,b)=>Math.abs(a-b)<5;
  assert.ok(near(pixels['00'][0],pixels['01'][0]),'opposite side of wall remains dark');
  assert.ok(pixels['01'][2]>pixels['00'][2]+10,'near side lights up');
  assert.ok(pixels['11'].every((value,i)=>near(value,pixels['12'][i])),'reload retains light');
  assert.ok(pixels['13'][1]<pixels['12'][1]-15,'hidden light withdrawn');
  assert.ok(near(pixels['hidden-gm'][1],pixels['12'][1]),'GM retains hidden light');
  assert.ok(near(pixels['14'][0],pixels['00'][0])&&pixels['13'][0]>pixels['14'][0]+15,'dismissed light cleared');
  assert.ok(near(pixels['14'][1],pixels['13'][1]),'other lights retained');
  console.log('Pose, passage, movement, wall, overlapping light, reload, hide and dismiss passed.');
  await player.context.close();await sl.context.close();
 }
 return {request,run,floor,extra:[astrid.source_instance_key]};
}
