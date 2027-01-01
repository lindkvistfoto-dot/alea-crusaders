-- Read-only preflight for the isolated DEV operator history. These are
-- fingerprints of the original applied statements, not product migrations.
begin read only;
select kandra.assert_dev(kandra.campaign());
with expected(version,name,digest) as (
  values
    ('20261212071449','kandra_dev_isolated_step_trial','d77cdbcc324344ef0c65d1ec0f6fa31c'),
    ('20261212080530','kandra_dev_step_profile','26226d48040b1ce751ab96a244758632'),
    ('20261212090148','kandra_dev_short_routes','c0a9f83e59a348cfd8964dc39bd53e79'),
    ('20261212095607','kandra_dev_turn_handoff','e149f6d7b499a7ac9849cc2fc5e46966'),
    ('20261212103324','kandra_dev_player_decision','3e059d7413703d2b6b7810f957128d56'),
    ('20261212104303','kandra_dev_player_board_receipt','461615b7a8e7b1fbd06d351e74c3bad3'),
    ('20261212121248','kandra_dev_guard_decision','2b36083ce1e2ef1b2209ce7c3d107bc8'),
    ('20261212125344','kandra_dev_two_actor_round','273263ebf025cde4349a062d9cb6a2e1'),
    ('20261212174605','kandra_dev_single_visible_round','10bee809ecc9beedbc44a34d396b7796'),
    ('20261212175516','kandra_dev_player_round_receipt','a05e7fc8a48f931b854e99bce0e4a0de'),
    ('20261212183902','kandra_dev_initiator_round_receipt','5fcf4161022c91619e07ca437c24330e'),
    ('20261212192608','kandra_dev_timed_combat_plans','92e4315af992e912ee6f0fd4fa41a604'),
    ('20261212212315','kandra_dev_sync_board','9c71a2278d611c6426447a61091f1952'),
    ('20261212215743','kandra_dev_login_rules','fd265885da22ca8ccd8cacea1ac19028'),
    -- Existing DEV-only steps from ops/latency/dev-115-rolls.sql and dev-116-rehearsal.sql.
    ('20261225135932','dev_115_ordered_rolls','2d7873cd3c01bd4a8763ef6927bdb084'),
    ('20261225150655','dev_116_encounter_rehearsal','64542d9c63b6a635cec3980988cdcbf1')
), installed as (
  select version,name,md5(array_to_string(statements,E'\n')) digest
    from supabase_migrations.schema_migrations
    where left(name,11)='kandra_dev_' or version in (select version from expected)
       or name in (select name from expected)
)
select coalesce(e.version,i.version) as version,coalesce(e.name,i.name) as name,
  case when e.version is null then 'unexpected'
       when i.version is null then 'missing'
       when (e.name,e.digest) is distinct from (i.name,i.digest) then 'changed'
       else 'match' end as status
from expected e full join installed i using(version)
order by 1;
rollback;
