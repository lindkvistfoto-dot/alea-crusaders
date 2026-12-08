import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const readBlock=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const helpers=readBlock('let combatIndicatorSnapshot=null;','// Stridsdeltagare bär sitt porträtt');
const vitals=readBlock('function combatPublicVitals(', 'function combatantCard(');
function api(dbJson=async()=>[]) {
 const ctx={dbJson,escAttr:s=>String(s).replaceAll('"','&quot;')};
 runInNewContext(helpers+vitals+
  'this.map={combatReadIndicatorRows,combatObserveIndicatorRows,combatIndicatorStatusMarkup,combatVisibleLogText,combatPublicVitals,combatDefeatedMarker}',ctx);
 return ctx.map
}
const hero={id:'a',source_type:'character',side:'heroes',status:'active',current_kp:18,max_kp:22};
const foe={id:'f',source_type:'monster',side:'enemies',status:'active',current_kp:87,max_kp:129};
const hidden={id:'h',source_type:'monster',side:'enemies',status:'active',visible_to_players:false};
const actors=[hero,foe,hidden],battle={id:'test',round_number:3};
const damage=(id,before,after,props={})=>({...props,id,phase:'damage',actor_id:props.actor_id??'a',target_id:props.target_id??'f',
 details:{kp_before:before,kp_after:after,net_damage:800}});
const end=(id,actor_id,round_number)=>({id,actor_id,round_number,event_type:'turn_end'});
const cell={x:100,y:100};
describe('Saved status on the combat map',()=>{
 it('shows actual hero fractions and yellow/red thresholds without disclosing foe KP',()=>{
  const {combatIndicatorStatusMarkup:draw,combatObserveIndicatorRows:observe}=api();
  const snapshot=observe(battle,actors,[damage(1,21,0)],false);
  for(const [kp,color] of [[18,'high'],[12,'middle'],[7,'low']]){
   const html=draw({...hero,current_kp:kp},cell,42,{snapshot});
   expect(html).toContain('combat-indicator-bar-fill '+color);
   expect(html).toContain('Återstående KP: '+kp+' / 22');
  }
  const html=draw(foe,cell,42,{snapshot});
  expect(html).toContain('Tillfogad skada: 20+ KP');
  expect(html).toContain('width="32" height="3"');
  expect(html).not.toContain('87 / 129');
  expect(html).not.toContain('Återstående KP');
 });
 it('counts cumulative actual KP even through healing and on history longer than 60 rows',()=>{
  const {combatObserveIndicatorRows:observe,combatIndicatorStatusMarkup:draw}=api();
  const entries=Array.from({length:72},(_v,i)=>end(i+2,'a',1));
  const snapshot=observe(battle,actors,[damage(1,8,2),...entries,damage(74,7,3),damage(74,7,3),damage(75,3,3)],false);
  expect(snapshot.damage.get('f')).toBe(10);
  expect(draw(foe,cell,42,{snapshot})).toContain('width="16" height="3"');
  expect(snapshot.floats.size).toBe(0);
 });
 it('uses the saved turn end in the current round, never replacing the active badge',()=>{
  const {combatIndicatorStatusMarkup:draw,combatObserveIndicatorRows:observe}=api();
  const entries=[end(1,'f',2),end(2,'a',3)];
  const snapshot=observe(battle,actors,entries,false);
  const done=draw(hero,cell,42,{snapshot});
  expect(done).toContain('combat-indicator-turn complete');
  expect(done).toContain('combat-indicator-turn-halo');
  expect(done).toContain('M0 -6 L6 0 0 6 -6 0 Z');
  expect(draw(foe,cell,42,{snapshot})).toContain('Har sin tur kvar');
  expect(draw(hero,cell,42,{snapshot,turn:true})).not.toContain('combat-indicator-turn');
  const noTurn=observe({...battle,initiative:{status:'resolved',order:['a']}},actors,entries,false,snapshot);
  expect(draw(foe,cell,42,{snapshot:noTurn})).not.toContain('combat-indicator-turn');
  const next=observe({...battle,round_number:4},actors,entries,false,snapshot);
  expect(draw(hero,cell,42,{snapshot:next})).not.toContain('combat-indicator-turn complete');
 });
 it('does not animate initial load, rerender, rollback, or newly visible actors',()=>{
  const {combatObserveIndicatorRows:observe}=api();
  const first=observe(battle,actors,[damage(1,8,2)],false);
  expect(first.floats.size).toBe(0);
  const rows=[damage(1,8,2),damage(2,2,0)];
  const next=observe(battle,actors,rows,false,first);
  expect(next.floats.get('f')).toEqual([2]);
  expect(observe(battle,actors,rows,false,next).floats.size).toBe(0);
  const undone=observe(battle,actors,[rows[0],{id:3,event_type:'turn_undo'}],false,next);
  expect(undone.damage.get('f')).toBe(6);
  expect(undone.floats.size).toBe(0);
  const revealed=observe(battle,[hero,foe,{...hidden,visible_to_players:true}],
   [rows[0],damage(4,17,5,{target_id:'h'})],false,undone);
  expect(revealed.damage.get('h')).toBe(12);
  expect(revealed.floats.size).toBe(0);
 });
 it('preserves simultaneous hits, even when an older ID commits later',()=>{
  const {combatObserveIndicatorRows:observe,combatIndicatorStatusMarkup:draw}=api();
  const first=observe(battle,actors,[end(8,'a',1)],false);
  const twoHits=[damage(7,11,8),damage(9,8,2)];
  const changed=observe(battle,actors,[...twoHits,end(8,'a',1)],false,first);
  expect(changed.damage.get('f')).toBe(9);
  expect(changed.floats.get('f')).toEqual([3,6]);
  const html=draw(foe,cell,42,{snapshot:changed});
  expect(html).toContain('−3 KP');
  expect(html).toContain('−6 KP');
 });
 it('filters a hidden attacker, hidden target, and private row in player perspective',()=>{
  const {combatObserveIndicatorRows:observe,combatIndicatorStatusMarkup:draw}=api();
  const rows=[damage(1,15,2,{actor_id:'h'}),damage(2,17,5,{target_id:'h'}),damage(3,10,5,{player_visible:false})];
  const player=observe(battle,actors,rows,false);
  const gm=observe(battle,actors,rows,true);
  expect(player.damage.size).toBe(0);
  expect(draw(hidden,cell,42,{snapshot:player})).toBe('');
  expect(draw(hidden,cell,42,{gm:true,snapshot:gm})).toContain('Dold för spelarna');
  expect(draw(foe,cell,42,{snapshot:player})).not.toContain('combat-indicator-hidden-eye');
  expect(gm.damage.get('h')).toBe(12);
 });
 it('loads sorted pages by logged ID and keeps committed delta from the server',async()=>{
  const rows=Array.from({length:500},(_v,i)=>damage(i+1,2,1));
  const calls=[];
  const {combatReadIndicatorRows,combatObserveIndicatorRows:observe}=api(async path=>{
   calls.push(path);
   return path.includes('id=gt.500')?[damage(501,8,6)]:rows;
  });
  const result=await combatReadIndicatorRows('test');
  expect(calls).toHaveLength(2);
  expect(calls[0]).toContain('id=gt.0');
  expect(calls[1]).toContain('order=id.asc&limit=500');
  expect(observe(battle,actors,result,false).damage.get('f')).toBe(502);
 });
 it('sanitizes enemy current KP in logs and leaves hero logs untouched',()=>{
  const {combatVisibleLogText:text}=api();
  const row={...damage(1,20,12),message:'Attack · KP 20 → 12 · NEDKÄMPAD'};
  expect(text(row,actors,false)).toBe('Attack · NEDKÄMPAD');
  expect(text(row,actors,true)).toBe(row.message);
  expect(text({...row,target_id:'h'},actors,false)).toBeNull();
  expect(text({...row,target_id:'a'},actors,false)).toBe(row.message);
  expect(text({event_type:'spell_healing_applied',target_id:'f',message:'HELA · +2 KP (10 → 12 / 20)'},actors,false)).toBe('HELA · +2 KP');
 });
});
it('reconciles previewed damage without skipping totals or replaying the float',()=>{
 const observe=api().combatObserveIndicatorRows;
 const initial=observe(battle,actors,[],false);
 initial.previewed.add(17);
 expect(initial.seen.has(17)).toBe(false);
 const saved=observe(battle,actors,[damage(17,10,7),damage(18,7,5)],false,initial);
 expect(saved.damage.get('f')).toBe(5);
 expect(saved.floats.get('f')).toEqual([2]);
 expect(saved.previewed.size).toBe(0);
 expect(saved.seen.has(17)).toBe(true);
});
