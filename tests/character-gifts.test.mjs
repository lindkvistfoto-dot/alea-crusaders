import {mergeInventory,giftChoices} from '../features/character/gifts.js';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {beforeAll,afterAll,describe,expect,it} from 'vitest';

const migration=readFileSync(new URL('../supabase/migrations/20270101220000_character_gifts.sql',import.meta.url),'utf8');
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [campaign,other,owner,player,a,b,npc,stranger]=[1,2,3,4,5,6,7,8].map(uuid);
const wand={equipId:'w',name:'Stav',material:'Trä',isMagical:true,imageOverridePath:'a.webp',
 magicPowers:[{id:'p',property_key:'cast_spell',charges_remaining:2}]};
const torch={equipId:'lit',name:'Fackla',quantity:3,bep:'0,1'};
const db=new PGlite();
const sheet=async id=>(await db.query('select data from characters where id=$1',[id])).rows[0].data;
const give=(group,item,amount=1,rev=0,from=a,to=b,index=0)=>db.query(
 'select give_character_equipment($1,$2,$3,$4,$5,$6,$7,$8)',
 [campaign,from,to,group,index,JSON.stringify(item),amount,rev]);
const login=id=>db.exec("reset role; set role authenticated; set app.uid='"+id+"';");

it('preserves unrelated unsaved edits and earlier gear changes when new gear arrives',()=>{
 const old={equipment:[torch],skills:[],coins:{carried:{GM:1}}};
 const c={equipment:[{...torch,quantity:2}],skills:['Taktik'],coins:{carried:{GM:2}}};
 const incoming={equipment:[torch,wand],coins:old.coins,inventoryRevision:2};
 const result=mergeInventory(c,JSON.stringify({data:old}),incoming);
 expect(c.equipment).toEqual([{...torch,quantity:2},wand]);
 expect(c.skills).toEqual(['Taktik']);
 expect(c.coins.carried.GM).toBe(2);
 expect(JSON.parse(result.fingerprint).data).toEqual({...old,...incoming});
 expect(result.conflict).toBe(false);
 expect(mergeInventory(c,result.fingerprint,{...incoming,inventoryRevision:1})).toBeNull();
});
it('shows the available quantity and distinguishes magical copies and equipped items',()=>{
 const choices=giftChoices({equipment:[torch,{...torch,equipId:'extra',quantity:1},{...torch,equipId:'magic',quantity:1,isMagical:true}],
   currentEquipment:{leftHand:{kind:'equipment',itemId:'lit'}},artifacts:[{name:'Ring'}]});
 expect(choices.map(x=>[x.group,x.count,x.free])).toEqual([['equipment',4,3],['equipment',1,1],['artifacts',1,1]]);
});

describe('Överlämna utrustning',()=>{
 beforeAll(async()=>{
  await db.exec(`
   create schema auth; create schema private;
   create role anon; create role authenticated;
   create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;
   create function private.is_admin() returns boolean language sql as 'select false';
   create function private.is_campaign_gm(uuid) returns boolean language sql as $$ select auth.uid()='${uuid(10)}'::uuid $$;
   create function private.is_campaign_member(uuid) returns boolean language sql as $$
    select auth.uid() in ('${owner}','${player}') and $1='${campaign}' $$;
   create table characters(id uuid primary key,campaign_id uuid,owner_id uuid,is_npc boolean,data jsonb,updated_at timestamptz);
   create table combat_instances(id uuid,campaign_id uuid,status text);
   create table combatants(combat_id uuid,source_type text,source_id uuid,status text);
   grant select,update on characters to authenticated;
  `);
  await db.query(migration);
 },60000);
 afterAll(()=>db.close());
 async function init(extra={},dst={}){
  await db.exec('reset role; truncate characters,combatants,combat_instances;');
  const src={skills:[{name:'Taktik',fv:15}],equipment:[torch,{equipId:'spare',name:'Fackla',bep:'0,1'}],
   currentEquipment:{leftHand:{kind:'equipment',itemId:'lit'}},...extra};
  for(const [id,c,user,data] of [[a,campaign,owner,src],[b,campaign,player,dst],[npc,campaign,owner,src],[stranger,other,owner,src]]){
   await db.query('insert into characters values ($1,$2,$3,$4,$5)',[id,c,user,id===npc,JSON.stringify(data)]);
  }
  await login(owner);
 }
 it('checks caller, group, quantity, ownership, campaign and the exact selected item',async()=>{
  await init();
  const before=await sheet(a);
  for(const [group,item,n,from,to] of [
   ['skills',before.skills[0],1,a,b],['equipment',torch,0,a,b],['equipment',torch,5,a,b],
   ['equipment',{...torch,bep:10},1,a,b],['equipment',torch,1,a,a],['equipment',torch,1,a,npc],
   ['equipment',torch,1,npc,b],['equipment',torch,1,a,stranger],['equipment',torch,1,stranger,a]
  ])await expect(give(group,item,n,0,from,to)).rejects.toThrow();
  for(const id of [player,uuid(100)]){await login(id);await expect(give('equipment',torch)).rejects.toThrow()}
  await db.exec('reset role; set role anon');
  await expect(give('equipment',torch)).rejects.toThrow(/permission denied/);
  await login(owner);
  expect(await sheet(a)).toEqual(before);
  expect(await sheet(b)).toEqual({});
 });
 it('splits a stack after unused copies and rejects replay and stale whole-sheet saves',async()=>{
  await init();
  const before=await sheet(a);
  await give('equipment',torch,3);
  const src=await sheet(a),dst=await sheet(b);
  expect(src.equipment).toEqual([{...torch,quantity:1}]);
  expect(src.currentEquipment).toEqual(before.currentEquipment);
  expect(dst.equipment[0].equipId).toBe('spare');
  expect(dst.equipment[1].quantity).toBe(2);
  expect(dst.equipment[1].equipId).not.toBe('lit');
  expect([src.inventoryRevision,dst.inventoryRevision]).toEqual([1,1]);
  await expect(give('equipment',src.equipment[0])).rejects.toThrow(/ändrats/);
  await expect(db.query('update characters set data=$1 where id=$2',[JSON.stringify(before),a])).rejects.toThrow(/ALEA_INVENTORY_CONFLICT/);
  await db.exec("update characters set data=data||'{\"note\":true}'");
  await give('equipment',src.equipment[0],1,1);
  expect((await sheet(a)).currentEquipment.leftHand).toBeNull();
  expect((await sheet(b)).note).toBe(true);
 });
 it('reserves one unit per worn stack before clearing either hand',async()=>{
  const worn={leftHand:{kind:'equipment',itemId:'left'},rightHand:{kind:'equipment',itemId:'lit'}};
  const left={...torch,equipId:'left',quantity:1};
  await init({equipment:[left,torch],currentEquipment:worn});
  await give('equipment',left,2);
  expect((await sheet(a)).currentEquipment).toEqual(worn);
  expect((await sheet(a)).equipment).toEqual([left,{...torch,quantity:1}]);
 });
 it('moves a unique enchanted weapon intact and clears both hands, never the recipient gear',async()=>{
  const hands={leftHand:{kind:'weapon',itemId:'w'},rightHand:{kind:'weapon',itemId:'w'}};
  const head={head:{kind:'armor',itemId:'h'}};
  await init({weapons:[wand],currentEquipment:hands},{currentEquipment:head});
  await login(uuid(10));
  await give('weapons',wand);
  expect(await sheet(a)).toMatchObject({weapons:[],currentEquipment:{leftHand:null,rightHand:null}});
  expect(await sheet(b)).toMatchObject({weapons:[wand],currentEquipment:head});
 });
 it('keeps equipped items locked for active or paused combatants',async()=>{
  await init();
  await db.exec(`reset role; insert into combat_instances values('${uuid(9)}','${campaign}','paused');
    insert into combatants values('${uuid(9)}','character','${a}','active');set role authenticated;`);
  await expect(give('equipment',torch)).rejects.toThrow(/strid/);
 });
 it('transfers exactly one projectile with a thrown weapon without duplicating it',async()=>{
  const spear={equipId:'s',name:'Spjut',weaponCategory:'thrown',projectileKey:'spear'};
  const stock={name:'Spjut',projectileKey:'spear',count:1};
  await init({weapons:[spear],projectiles:[stock]},{projectiles:[stock]});
  expect(giftChoices(await sheet(a)).some(x=>x.group==='projectiles')).toBe(false);
  await expect(give('projectiles',stock)).rejects.toThrow(/kastvapnet/);
  await give('weapons',spear);
  expect((await sheet(a)).projectiles[0].count).toBe(0);
  expect((await sheet(b)).projectiles).toEqual([{...stock,count:2}]);
  await init({weapons:[spear],projectiles:[stock]});
  await give('weapons',spear);
  expect((await sheet(b)).projectiles).toEqual([stock]);
 });
 it('rejects fractional requests, handles projectiles and normalizes old weapon IDs',async()=>{
  const arrow={name:'Pil',projectileKey:'arrow',count:6};
  await init({projectiles:[arrow],weapons:[{name:'Spjut'}]});
  await expect(give('projectiles',arrow,1.5)).rejects.toThrow();
  await give('projectiles',arrow,4);
  expect((await sheet(a)).projectiles).toEqual([{...arrow,count:2}]);
  expect((await sheet(b)).projectiles).toEqual([{...arrow,count:4}]);
  await give('weapons',{name:'Spjut',equipId:'local',materialKey:'standard',material:'Standard'},1,1);
  expect((await sheet(b)).weapons[0].equipId).not.toBe('local');
 });
});
