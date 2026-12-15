// Input: a persisted combat_actions row, already scoped by the caller to this duel.
// Never derive a verdict from the die, a life total, an animation or a timer.
export function readVerdict(row) {
  const x = row?.result;
  if (!row?.id || row.status !== 'resolved' || !x?.resolution_id ||
      x.attack_mode !== 'melee' || x.weapon_name !== 'Dödsbringaren' ||
      x.hit_resolved !== true || x.awaiting_parry !== false) return null;
  if (x.success === false && x.outcome === 'fail' && !x.damage && !x.parry_decision) return 'miss';
  if (x.success !== true || !['success','special','perfect'].includes(x.outcome)) return null;
  if (x.parry_decision === 'parried' && !x.damage && x.parry?.success === true) {
    if (x.parry.item_kind === 'shield') return 'block';
    if (x.parry.item_kind === 'weapon') return 'bind';
  }
  if (!['failed','declined','unavailable'].includes(x.parry_decision) ||
      (x.parry_decision === 'failed' && x.parry?.success !== false)) return null;
  const d = x.damage;
  if (!d || !Number.isFinite(d.net_damage) || d.net_damage < 0 ||
      !Number.isFinite(d.kp_after) || d.kp_after < 0) return null;
  if (d.defeated === true && d.kp_after === 0) return 'down';
  if (d.defeated === false && d.kp_after > 0) return 'hit';
  return null;
}
export function eventPlayer(show) {
  let active, seen=new Set();
  return {
    arm(id, resolution) { active={id,resolution}; },
    cancel() { active=null; },
    committed(row) {
      if (!active || active.id !== row?.id || active.resolution !== row?.result?.resolution_id) return false;
      const verdict=readVerdict(row);
      if (!verdict || seen.has(active.resolution)) return false;
      seen.add(active.resolution);
      if (seen.size>128) seen.delete(seen.values().next().value);
      active=null;
      show(verdict);
      return true;
    }
  };
}
// Projections from DEV (identifiers removed) for miss, bind and down.
// Shield and nonlethal contact are isolated authored test cases.
export const cases={
  miss:{success:false,outcome:'fail'},
  block:{parry_decision:'parried',parry:{success:true,item_kind:'shield'}},
  bind:{parry_decision:'parried',parry:{success:true,item_kind:'weapon',item_name:'Kortsvärd'}},
  hit:{parry_decision:'failed',parry:{success:false,item_kind:'shield'},damage:{net_damage:3,kp_before:7,kp_after:4,defeated:false}},
  down:{outcome:'special',parry_decision:'declined',damage:{net_damage:24,kp_before:7,kp_after:0,defeated:true}}
};
export function example(kind,id) {
  return {id,status:'resolved',result:{resolution_id:'demo-'+id,weapon_name:'Dödsbringaren',
    attack_mode:'melee',hit_resolved:true,awaiting_parry:false,success:true,outcome:'success',...cases[kind]}};
}
