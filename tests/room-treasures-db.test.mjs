import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {beforeAll,beforeEach,afterAll,it,expect} from 'vitest';

const sql = file => readFileSync(new URL('../supabase/migrations/'+file,import.meta.url),'utf8');
const baseline = sql('20261030091654_development_schema_baseline.sql');
const tables = ['campaigns','campaign_locations','campaign_events','characters','rule_weapons','rule_skills',
  'rule_armor_types','rule_shields','rule_shop_items','rule_magic_artifacts','rule_magic_artifact_powers',
  'rule_magic_property_definitions','rule_spells'];
const schema = tables.map(table => {
  const start = baseline.indexOf('CREATE TABLE IF NOT EXISTS "public"."'+table+'" (');
  if(start<0) throw new Error(table);
  return baseline.slice(start,baseline.indexOf('\n);',start)+3);
}).join('\n');
const uuid = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [admin,gm,player,stranger,campaign,other,room,otherRoom,event,hero,npc,guest,sword,ring,rope,axe,friend] =
  Array.from({length:17},(_,i)=>uuid(i+1));
const coin = {kind:'coin',currency:'SM',quantity:200};
const jewel = {kind:'jewel',quantity:3,name:'Rubin',value_sm:25,bep:0.1};
const artifact = {kind:'artifact',quantity:1,catalog_id:ring};
const cache = {location_id:room,event_id:event,name:'Kryptan',description:'En järnbeslagen kista',items:[coin,jewel]};
const db = new PGlite();
const login = id => db.exec("reset role; set role authenticated; set app.uid='"+id+"';");
const scalar = async (q,args) => (await db.query(q,args)).rows[0].result;
const read = (c=campaign,location=null) => scalar('select read_room_treasures($1,$2) as result',[c,location]);
const manage = (action,t,data={},c=campaign) => scalar('select manage_room_treasure($1,$2,$3,$4,$5) as result',
  [c,action,t?.id ?? null,t?.revision ?? 0,JSON.stringify(data)]);
const save = (data=cache,t) => manage('save',t,data);
const distribute = (t,index,quantity,character_id=hero) => manage('distribute',t,{index,quantity,character_id});
const sheet = (id=hero) => scalar('select data as result from characters where id=$1',[id]);

beforeAll(async()=>{
  await db.exec(`
    create role anon; create role authenticated;
    create schema private; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select current_setting('app.uid')::uuid $$;
    create function private.is_admin() returns boolean language sql stable as $$ select auth.uid()='${admin}' $$;
    create function private.is_campaign_gm(uuid) returns boolean language sql stable as $$
      select auth.uid()='${gm}' and $1='${campaign}' $$;
    create function private.is_campaign_member(uuid) returns boolean language sql stable as $$
      select auth.uid() in ('${gm}','${player}') and $1='${campaign}' $$;
    ${schema}
    alter table campaigns add primary key(id);
    alter table campaign_locations add unique(id,campaign_id);
    alter table campaign_events add unique(id,campaign_id);
    create table combat_instances(id uuid,campaign_id uuid,status text);
    create table combatants(combat_id uuid,source_type text,source_id uuid,status text);
    grant select,update on characters to authenticated;
    insert into campaigns(id,name) values ('${campaign}','Kandra'),('${other}','Annan');
    insert into rule_weapons(id,category,handling,strength_group,name,damage,skill_id,projectile_key)
      values ('${sword}','melee','1H',1,'Svärd','1T8','sword',null),
             ('${axe}','thrown','1H',2,'Kastyxa','1T6','axe','axe');
    insert into rule_shop_items(id,item_key,name,category,price_amount,price_currency,purchase_kind,bep)
      values ('${rope}','rope','Rep','Verktyg',1,'SM','equipment',2);
    insert into rule_magic_artifacts(id,artifact_key,name,item_type,max_charges,gm_notes)
      values ('${ring}','ring','Eldring','ring',3,'HEMLIGT');
    insert into rule_magic_property_definitions(id,property_key,name,kind)
      values ('${uuid(31)}','cast_spell','Besvärjelse','spell');
    insert into rule_spells(id,spell_key,name) values ('${uuid(32)}','eld','Eld');
    insert into rule_magic_artifact_powers(artifact_id,property_id,spell_id,effect_grade)
      values ('${ring}','${uuid(31)}','${uuid(32)}',2);
  `);
  await db.query(sql('20270101220000_character_gifts.sql'));
  await db.query(sql('20270101220100_room_treasures.sql'));
},30000);
beforeEach(async()=>{
  await db.exec(`
    reset role;
    truncate private.room_treasures,characters,campaign_locations,campaign_events;
    insert into campaign_locations(id,campaign_id,site_id,location_key,name) values
      ('${room}','${campaign}','${uuid(20)}','1','Kryptan'),('${otherRoom}','${other}','${uuid(21)}','2','Fel');
    insert into campaign_events(id,campaign_id,name) values
      ('${event}','${campaign}','Öppna'),('${uuid(22)}','${other}','Fälla');
    insert into characters(id,campaign_id,name,owner_id,is_npc,data) values
      ('${hero}','${campaign}','Lyra','${player}',false,'{"live":{"Mynt":6,"KP":11}}'),
      ('${friend}','${campaign}','Astrid',null,false,'{}'),
      ('${npc}','${campaign}','Vakt',null,true,'{}'),
      ('${guest}','${other}','Annan',null,false,'{}');
    update rule_shop_items set active=true;
    update rule_magic_artifacts set active=true;
    update rule_weapons set damage='1T8' where id='${sword}';
  `);
  await login(gm);
});
afterAll(()=>db.close());

it('hides drafts and location/event data and permits only SL/admin mutations',async()=>{
  const draft = await save();
  expect(draft).toMatchObject({...cache,revision:1,awarded_at:null});
  expect(await read(campaign,otherRoom)).toEqual([]);
  expect(await read(campaign,room)).toEqual([draft]);
  await login(player);
  expect(await read()).toEqual([]);
  await expect(read(campaign,room)).rejects.toThrow();
  for(const action of ['award','save','distribute','delete']) {
    await expect(manage(action,draft,cache)).rejects.toThrow(/Bara SL/);
  }
  await expect(db.query('select * from private.room_treasures')).rejects.toThrow(/permission denied/);
  await login(stranger);
  await expect(read()).rejects.toThrow(/Behörighet/);
  await login(gm);
  await expect(read(other)).rejects.toThrow();
  const result = await distribute(await manage('award',draft),0,3);
  expect(result.distributions[0].character_id).toBe(hero);
  await login(player);
  const [visible] = await read();
  expect(visible).toMatchObject({campaign_id:campaign,items:[{remaining:197},{remaining:3}],
    distributions:[{quantity:3,index:0,name:'Lyra'}]});
  for(const id of [room,event,hero]) expect(JSON.stringify(visible)).not.toContain(id);
  await db.exec('reset role; set role anon;');
  await expect(read()).rejects.toThrow(/permission denied/);
  await expect(save()).rejects.toThrow(/permission denied/);
});

it('validates room, campaign, event, quantities, denominations and catalog references server-side',async()=>{
  for(const patch of [{location_id:otherRoom},{location_id:null},{event_id:uuid(22)},{name:'  '},
    {items:[]},{items:null},{items:Array(101).fill(jewel)}]) {
    await expect(save({...cache,...patch})).rejects.toThrow();
  }
  for(const item of [{...coin,currency:'EUR'},{...coin,quantity:-1},{...coin,quantity:1.5},
    {...coin,quantity:0},{...coin,quantity:null},{...coin,quantity:'2'},{...jewel,value_sm:-1},
    {...jewel,bep:1.001},{...jewel,kind:'fake'},{...jewel,name:''},artifact,
    {kind:'weapon',catalog_id:ring,quantity:1},{kind:'equipment',catalog_id:sword,quantity:1}]) {
    await expect(save({...cache,items:[item]})).rejects.toThrow();
  }
  expect(await read()).toEqual([]);
});

it('supports draft edits and deletion, then locks the awarded version and rejects stale commands',async()=>{
  const draft = await save();
  await expect(distribute(draft,1,1)).rejects.toThrow();
  const updated = await save({...cache,name:'Gömma',event_id:null},draft);
  expect(updated).toMatchObject({name:'Gömma',revision:2,event_id:null});
  await expect(manage('award',draft)).rejects.toThrow(/ändrats/);
  expect(await manage('delete',updated)).toBeNull();
  const saved = await save();
  const awarded = await manage('award',saved);
  await expect(manage('award',saved)).rejects.toThrow(/ändrats/);
  for(const action of ['save','delete','award']) await expect(manage(action,awarded,cache)).rejects.toThrow(/redan/);
  for(const args of [[0,1,npc],[1,1,guest],[1,4],[1,0],[1,1.5],[-1,1],[9,1]]) {
    await expect(distribute(awarded,...args)).rejects.toThrow();
  }
  expect(await read()).toEqual([awarded]);
  const before = await sheet();
  const split = await distribute(awarded,0,50);
  await expect(distribute(awarded,0,50)).rejects.toThrow(/ändrats/);
  expect(await sheet()).toMatchObject({inventoryRevision:1,live:{KP:11},
    coins:{carried:{SM:56,KM:0,GM:0},stored:{GM:0,SM:0,KM:0}}});
  await expect(db.query('update characters set data=$1 where id=$2',[JSON.stringify(before),hero])).rejects.toThrow(/INVENTORY_CONFLICT/);
  const last = await distribute(split,0,150,friend);
  await expect(distribute(last,0,1)).rejects.toThrow();
  expect((await sheet(friend)).coins.carried.SM).toBe(150);
  expect(last.items[0].remaining).toBe(0);
});

it('preserves actual item mechanics after catalog changes and room deletion, and allows onward gifts',async()=>{
  await login(admin);
  const items = [jewel,{kind:'item',name:'Nyckel',quantity:1,snapshot:{target:'skills'}},
    {kind:'weapon',catalog_id:sword,quantity:2},{kind:'equipment',catalog_id:rope,quantity:3},
    artifact,{kind:'weapon',catalog_id:axe,quantity:3}];
  const draft = await save({...cache,items});
  expect(JSON.stringify(draft)).not.toContain('snapshot');
  await login(gm);
  await expect(save({...cache,items:[artifact,artifact]},draft)).rejects.toThrow();
  const edited = await save({...cache,items},draft);
  let t = await manage('award',edited);
  await db.exec(`
    reset role; delete from campaign_locations;delete from campaign_events;
    update rule_magic_artifacts set active=false;
    update rule_weapons set damage='1T100';update rule_shop_items set active=false;
  `);
  await login(player);
  const [stock] = await read();
  expect(JSON.stringify(stock)).not.toContain('catalog_id');
  expect(JSON.stringify(stock)).not.toContain('HEMLIGT');
  await login(gm);
  for(const [index,item] of items.entries()) t = await distribute(t,index,item.quantity);
  expect(t).toMatchObject({event_id:null,location_id:null,revision:9});
  const data = await sheet();
  expect(data.skills).toBeUndefined();
  expect(data.weapons[0]).toMatchObject({name:'Svärd',weaponTypeId:sword,damage:'1T8',fv:''});
  expect(new Set(data.weapons.map(x=>x.equipId)).size).toBe(5);
  expect(data.projectiles).toMatchObject([{projectileKey:'axe',count:3}]);
  expect(data.equipment).toMatchObject([
    {name:'Rubin',count:3,bep:0.1,valueSM:25},{name:'Nyckel',count:1},
    {name:'Rep',count:3,bep:2,shopItemKey:'rope'},
    {name:'Eldring',count:1,isMagical:true,magicPowers:[{property_key:'cast_spell',spell_name:'Eld',
      effect_grade:2,charges_remaining:3}]}
  ]);
  expect(JSON.stringify(data)).not.toContain('HEMLIGT');
  await login(player);
  await db.query('select give_character_equipment($1,$2,$3,$4,$5,$6,$7,$8)',
    [campaign,hero,friend,'equipment',3,JSON.stringify(data.equipment[3]),1,data.inventoryRevision]);
  expect((await sheet(friend)).equipment).toEqual([data.equipment[3]]);
  expect((await sheet()).equipment).toHaveLength(3);
});

it('materializes enchanted weapons, armor and shields in their normal slots without equipping them',async()=>{
  await db.exec(`
    reset role;
    insert into rule_armor_types(id,type_key,name,category,absorption,bep)
      values ('${uuid(34)}','chain','Ringbrynja','metal',5,4);
    insert into rule_shields(id,shield_key,name,size_class,bv,projectile_block_max)
      values ('${uuid(35)}','shield','Sköld','medium',12,6);
    insert into rule_magic_artifacts(id,artifact_key,name,item_type,base_kind,base_item_id)
      values ('${uuid(36)}','blade','Månklinga','weapon','weapon','${sword}'),
             ('${uuid(37)}','mail','Månbrynja','armor','armor','${uuid(34)}'),
             ('${uuid(38)}','wall','Månsköld','shield','shield','${uuid(35)}');
  `);
  await login(admin);
  const items = [36,37,38].map(n=>({...artifact,catalog_id:uuid(n)}));
  let t = await manage('award',await save({...cache,items}));
  for(const index of items.keys()) t = await distribute(t,index,1);
  const data = await sheet();
  expect(data.weapons[0]).toMatchObject({name:'Månklinga',weaponTypeId:sword,isMagical:true,damage:'1T8'});
  expect(data.armor[0]).toMatchObject({name:'Månbrynja',armorTypeId:uuid(34),abs:5,bep:4,isMagical:true});
  expect(data.shields[0]).toMatchObject({name:'Månsköld',shieldTypeId:uuid(35),bv:12,isMagical:true});
  expect(data.currentEquipment).toBeUndefined();
});

it('keeps the original purse and rolls the entire transaction back on invalid character gear',async()=>{
  await db.exec(`update characters set data='{"coins":{"carried":{"SM":4,"GM":null,"KM":6},
    "stored":{"GM":200}},"equipment":{}}' where id='${hero}'`);
  let t = await manage('award',await save({...cache,items:[{...coin,currency:'GM'},jewel]}));
  t = await distribute(t,0,20);
  expect((await sheet()).coins).toEqual({carried:{SM:4,GM:20,KM:6},stored:{GM:200}});
  await expect(distribute(t,1,1)).rejects.toThrow(/utrustningen/);
  expect((await sheet()).inventoryRevision).toBe(1);
  expect(await read()).toEqual([t]);
});
