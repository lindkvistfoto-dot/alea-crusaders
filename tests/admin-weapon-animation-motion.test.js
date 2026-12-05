import {describe,it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('legacy/app.js'),migration=read('supabase/migrations/20261205083000_rule_weapon_animation_motion.sql');
const source=app.slice(app.indexOf('const RULE_WEAPON_ANIMATION_MOTIONS='),app.indexOf('async function deleteRuleWeapon('));
function fixture({admin=true, migrated=true,value='sweep'}={}){
 const row={id:'w',category:'projectile',name:'Långbåge',skill_id:'s',projectile_key:'arrow',...(migrated?{animation_motion:'projectile'}:{})};
 const fields={rwName:{value:row.name},rwCategory:{value:row.category},rwSkillId:{value:'s'},rwDamage:{value:'1T6'},rwAnimationMotion:{value,disabled:!migrated}};
 const requests=[],alerts=[];
 const c={activeUser:()=>({admin}),ruleWeapons:[row],$:key=>fields[key],
  canonicalWeaponProjectileKey:()=>row.projectile_key,ruleProjectileFromKey:()=>true,
  ruleWeaponNumberValue:()=>null,combatCropQuadrant:()=>null,ruleWeaponImageDraft:null,
  alert:v=>alerts.push(v),dbJson:async(url,{method,body})=>requests.push([url,method,JSON.parse(body)]),
  clearRuleWeaponImageDraft(){},closeAdminEditor(){},loadRuleWeapons:async()=>[],renderAdminWeapons(){},renderAdminOverviewCounts(){},current:null,
 };
 runInNewContext(source+'\nthis.save=saveRuleWeapon;this.editor=ruleWeaponAnimationMotionEditor;',c);
 return {c,row,requests,alerts};
}
describe('weapon animation metadata in the admin editor',()=>{
 it('exposes three choices and loads the stored one',()=>{
  const {c,row}=fixture();
  const html=c.editor(row);
  expect(html).toContain('Animationsrörelse');
  expect(html).toContain('value="sweep">Svep');
  expect(html).toContain('value="thrust">Stöt');
  expect(html).toContain('value="projectile" selected>Projektil');
  expect(html).toContain('value="">Ej vald');
 });
 it.each(['sweep','thrust','projectile',''])('saves %s without changing category, skill, or ammo',async value=>{
  const {c,requests}=fixture({value});await c.save('w');
  expect(requests[0]?.slice(0,2)).toEqual(['rule_weapons?id=eq.w','PATCH']);
  expect(requests[0]?.[2]).toMatchObject({animation_motion:value||null,category:'projectile',projectile_key:'arrow',skill_id:'s',damage:'1T6'});
 });
 it('keeps older catalogs editable while migration is pending',async()=>{
  const {c,row,requests}=fixture({migrated:false});
  expect(c.editor(row)).toContain(' disabled');await c.save('w');
  expect(requests[0]?.[2]).not.toHaveProperty('animation_motion');
 });
 it('rejects unknown values and non-admin writes',async()=>{
  const illegal=fixture({value:'unexpected'});await illegal.c.save('w');
  expect(illegal.alerts).toEqual(['Välj en giltig animationsrörelse.']);
  expect(illegal.requests).toEqual([]);
  const denied=fixture({admin:false});await denied.c.save('w');expect(denied.requests).toEqual([]);
 });
 it('stores and clears the optional value in Postgres, rejects other values, and preserves existing rows',async()=>{
  const db=new PGlite();
  try{
   await db.exec("create table public.rule_weapons (id text primary key, category text, projectile_key text); insert into public.rule_weapons values ('w','projectile','arrow');");
   await db.exec(migration);
   for(const expected of [null,'sweep','thrust','projectile',null]){
    await db.query("update public.rule_weapons set animation_motion=$1 where id='w'",[expected]);
    expect((await db.query("select * from public.rule_weapons where id='w'")).rows[0]).toEqual({id:'w',category:'projectile',projectile_key:'arrow',animation_motion:expected});
   }
   await expect(db.exec("update public.rule_weapons set animation_motion='invalid'")).rejects.toMatchObject({code:'23514'});
  }finally{await db.close()}
 });
});
