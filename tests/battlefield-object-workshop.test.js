import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
const app=read('legacy/app.js');
const workshop=read('features/combat/battlefield-object-workshop.js');
const runtime=read('features/combat/runtime.js');
const migration=read('supabase/migrations/20261116131457_shared_product_schema_contract.sql');

describe('Battlefield object workshop',()=>{
 it('opens the existing admin entry point for the map library',()=>{
  expect(html).toContain('<script type="module" src="./features/combat/battlefield-object-workshop.js">');
  expect(html).toContain("openAdminSection('battlefieldWorkshop')");
  expect(html).toContain('data-admin-section="battlefieldWorkshop"');
  expect(app).toContain("battlefieldWorkshop:['Objektverkstaden'");
  expect(app).toContain("window.aleaBattlefieldObjectWorkshop?.mount?.()");
  expect(workshop).toContain("const table = 'arcane_object_definitions'");
  expect(workshop).toContain('objectCategories');
  expect(workshop).toContain("targetKind:'map-object'");
  expect(workshop).not.toContain('arcane_battlefield_library?');
 });

 it('persists reusable templates separately from placements and limits private instances to GMs',()=>{
  expect(migration).toContain('create table if not exists public.arcane_battlefield_library');
  expect(migration).toContain('create table if not exists public.combat_battlefield_objects');
  expect(migration).toContain('using (active or private.is_admin())');
  expect(migration).toContain('(visible_to_players and private.is_campaign_member(campaign_id))');
  expect(migration).toContain('private.is_campaign_gm(campaign_id) or private.is_admin()');
  expect(migration).toContain('after insert or update or delete on public.combat_battlefield_objects');
  expect(migration).toContain('update public.combat_instances set updated_at = now() where id = v_combat');
  expect(migration).not.toContain('insert into public.arcane_battlefield_library');
  expect(runtime).toContain('combat_battlefield_objects?combat_id=eq.');
  expect(runtime).toContain('combatRuntimeHexCells');
  expect(runtime).not.toContain('sl_control_board_instances');
 });
});
