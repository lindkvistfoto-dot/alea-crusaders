// Match the exact existing projections. A new filter or sorting order
// must continue through its own authorized request until explicitly paired.
const catalogues=new Map([
  'rule_armor_materials?select=*&order=sort_order.asc,name.asc',
  'rule_armor_types?select=*&order=sort_order.asc,name.asc',
  'rule_combat_fumbles?ruleset=eq.dod_expert&active=eq.true&select=*&order=table_key.asc,roll_min.asc,roll_max.asc',
  'rule_effects?select=*&order=name.asc',
  'rule_magic_schools?select=*&order=sort_order.asc,name.asc',
  'rule_professions?select=*&order=sort_order.asc,name.asc',
  'rule_projectile_types?select=*&order=sort_order.asc,name.asc',
  'rule_race_attributes?select=*&order=race_id.asc,sort_order.asc',
  'rule_races?select=*&order=sort_order.asc,name.asc',
  'rule_shields?select=*&order=sort_order.asc,name.asc',
  'rule_shop_items?select=*&order=category.asc,sort_order.asc,name.asc',
  'rule_skills?select=*&order=type.asc,name.asc',
  'rule_social_stands?ruleset=eq.dod_expert&active=eq.true&select=*&order=sort_order.asc,name.asc',
  'rule_spells?select=*&order=sort_order.asc,name.asc',
  'rule_weapon_materials?select=*&order=is_default.desc,sort_order.asc,name.asc',
  'rule_weapons?select=*&order=category.asc,sort_order.asc,name.asc'
].map(path=>[path,path.split('?')[0]]));

// Only capture reads started synchronously by the normal login loaders.
// No shared cache, changed request options, writes or later admin reads.
export function kandraLogin(scope,request){
  let active;
  async function load(batch){
    if(scope()!==batch.owner)throw new DOMException('Kampanjen ändrades','AbortError');
    if(batch.paths.size<2)return null;
    try{
      const data=await request('rpc/kandra_login_rules',{method:'POST',body:'{}'});
      if(data&&Array.from(batch.paths).every(path=>Array.isArray(data[catalogues.get(path)])))return data;
    }catch(error){
      if(error.name==='AbortError'||[401,403].includes(error.status))throw error;
      // An older DEV database still supports the bounded, individual reads.
    }
    return null;
  }
  return {
    run(start){
      const owner=scope();
      if(!owner||active)return start();
      active={owner,paths:new Set()};
      try{return start();}finally{active=null;}
    },
    read(path,options){
      const batch=active;
      if(!batch||!catalogues.has(path)||Object.keys(options).length||scope()!==batch.owner)return null;
      batch.paths.add(path);
      batch.result??=Promise.resolve().then(()=>load(batch));
      return batch.result.then(data=>{
        if(scope()!==batch.owner)throw new DOMException('Kampanjen ändrades','AbortError');
        return data?data[catalogues.get(path)]:request(path);
      });
    }
  };
}
