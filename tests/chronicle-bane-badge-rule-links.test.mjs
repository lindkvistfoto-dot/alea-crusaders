import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, test } from 'vitest';

const migration = readFileSync(new URL('../supabase/migrations/20261204172000_chronicle_bane_badge_rule_links.sql', import.meta.url), 'utf8');
const skeleton = 'a57b39bb-7b0d-404d-8b45-814e03f1c76a';
const orc = '8362b23b-d6aa-447f-94bf-d64a86d1cafe';
const other = 'ddbac914-4550-4b54-af01-7050f2a2eb8b';

let db;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema private; create role authenticated; create role anon;
    create table public.chronicle_bane_rules (rule_key text primary key, bronze int, silver int, gold int);
    insert into public.chronicle_bane_rules values ('skelettbane',1,10,25),('orcherbane',1,10,25);
    create table public.honor_definitions (
      id uuid primary key, name text, category text, status text, campaign_id uuid,
      grant_mode text, published_variant_id uuid
    );
    insert into public.honor_definitions values
      ('${skeleton}','Skelettbane','badge','draft',null,'manual',null),
      ('${orc}','Orcherbane','badge','draft',null,'manual',null),
      ('${other}','Skelettbane','badge','draft',null,'manual',null);
    create table public.chronicle_bane_bindings (enabled boolean);
    create table public.honor_grants (id uuid);
  `);
  await db.exec(migration);
}, 30000);
afterAll(async () => db?.close());

test('links the two specific drafts to the 1/10/25 rules without matching another badge by name', async () => {
  const { rows } = await db.query(`
    select id, d.rule_key as chronicle_bane_rule_key, bronze, silver, gold, status, grant_mode, published_variant_id
    from public.honor_definitions h
    left join private.chronicle_bane_badge_defaults d on d.honor_id=h.id
    left join public.chronicle_bane_rules r on r.rule_key=d.rule_key
  `);
  for (const [id, key] of [[skeleton, 'skelettbane'], [orc, 'orcherbane']]) {
    expect(rows.find(r => r.id === id)).toMatchObject({
      chronicle_bane_rule_key: key, bronze: 1, silver: 10, gold: 25,
      status: 'draft', grant_mode: 'manual', published_variant_id: null,
    });
  }
  expect(rows.find(r => r.id === other).chronicle_bane_rule_key).toBeNull();
});

test('rejects unknown rules and keeps the defaults private', async () => {
  await expect(db.query("insert into private.chronicle_bane_badge_defaults values ('unknown',$1)", [other])).rejects.toThrow(/foreign key/);
  const { rows } = await db.query("select has_table_privilege('authenticated','private.chronicle_bane_badge_defaults','select') as exposed");
  expect(rows[0].exposed).toBe(false);
});

test('adds no automatic campaign bindings or awards', async () => {
  expect((await db.query('select * from public.chronicle_bane_bindings')).rows).toEqual([]);
  expect((await db.query('select * from public.honor_grants')).rows).toEqual([]);
});
