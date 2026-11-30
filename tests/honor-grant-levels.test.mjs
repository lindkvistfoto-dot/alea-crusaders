import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {expect, it} from 'vitest';

it('preserves historical grants, projects the explicit metal and respects membership and revocation', async () => {
  const db = new PGlite();
  const [campaign, member, character, award, historical] = Array.from({length:5},randomUUID);
  const migration = readFileSync(new URL('../supabase/migrations/20261129233724_honor_grant_award_tier.sql',import.meta.url),'utf8');
  try {
    await db.exec(`create schema private; create schema auth; create role anon; create role authenticated;
      grant usage on schema private,auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create table characters(id uuid primary key, campaign_id uuid);
      create table campaign_members(campaign_id uuid,user_id uuid);
      create table honor_definitions(id uuid primary key, category text, status text, visibility text, campaign_id uuid);
      create table honor_grants(id uuid primary key, honor_id uuid, character_id uuid, granted_at timestamptz default now(), revoked_at timestamptz, earned_gold_stars smallint default 0);
      create view arcane_trophy_public_grants with(security_invoker=true) as select honor_id,character_id,granted_at,earned_gold_stars from honor_grants;
      grant select on arcane_trophy_public_grants to authenticated;`);
    await db.query('insert into characters values ($1,$2)',[character,campaign]);
    await db.query('insert into campaign_members values ($1,$2)',[campaign,member]);
    await db.query("insert into honor_definitions values ($1,'award','active','public',$2)",[award,campaign]);
    const insert = 'insert into honor_grants(id,honor_id,character_id) values ($1,$2,$3)';
    await db.query(insert,[historical,award,character]);
    const before = await db.query('select to_jsonb(g) as row from honor_grants g');
    await db.exec(migration);
    await db.exec(migration);
    expect((await db.query("select to_jsonb(g)-'award_tier' as row from honor_grants g")).rows).toEqual(before.rows);
    for (const tier of ['bronze','silver','gold']) {
      const id = randomUUID();
      await db.query('insert into honor_grants(id,honor_id,character_id,award_tier) values ($1,$2,$3,$4)',[id,award,character,tier]);
    }
    await expect(db.query("update honor_grants set award_tier='platinum'")).rejects.toThrow();
    await db.query('update honor_grants set revoked_at=now() where award_tier=$1',['silver']);
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[member]);
    const read = async () => (await db.query('select grant_id,award_tier from arcane_trophy_public_grants')).rows;
    const grants = await read();
    expect(grants).toContainEqual({grant_id:historical,award_tier:null});
    expect(grants.map(g=>g.award_tier)).toEqual(expect.arrayContaining(['bronze','gold']));
    expect(grants).toHaveLength(3);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[randomUUID()]);
    expect(await read()).toEqual([]);
  } finally { await db.close(); }
});
