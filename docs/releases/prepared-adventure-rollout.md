# Prepared combat LIVE release checkpoint

This is a checklist, not a migration runner. Backend is #1171; app is #1179. This change stays inactive until the last capability gate is explicitly applied. Do not bulk-merge development or run a general LIVE migration push.

## Before any LIVE write

- Rebase onto current main and require exact-head CI. Freeze the prerequisite and app SHAs used for the rehearsal.
- Verify a fresh manual extra backup and recovery receipt for the exact LIVE project. Preserve existing gameplay rows, campaigns, actors, owner/controller fields and discoveries. Never create a real session or move a real figure for smoke tests.
- Compare actual remote history and catalog with the pinned plan below. Read-only capture found none of the 15 exact core versions applied. Base move, map activation, gather, map signals, figure discovery, legacy objects and legacy raster RPCs exist. The fixture's unused discovery-operation shim is not a dependency; the pristine 15-file rehearsal also passes with it removed.
- Reconcile only three missing object-layout prerequisites: `campaign_maps.objects_initialized_at` (timestamptz), `campaign_map_objects.live` (boolean, not null, default false), and `campaign_map_objects.scale_factor` (numeric, not null, default 1, finite/positive check). Retain ordinary legacy rendering and existing ACL/RLS. Do not apply the entire Living Objects migration or mark it applied by adding compatibility columns. If those columns already exist, check exact definitions; do not silently accept mismatched definitions.
- Do not overwrite the existing saved legacy encounter. The prepared start RPC rejects a hero that also appears in another setup/active/paused fight, including a mapless legacy fight. The SL preflight is advisory; the transactional check stays authoritative.

## Exact sequence

1. Keep `read_prepared_adventure_capability` unavailable. Run the reviewed compatibility step before core geometry and only the listed core migrations, under an owner-approved exact plan. Check each resulting version and object signature, including grants. Stop on additional pending files or mismatched catalog; do not assume all branch changes belong to this release.
2. Install the hashed protected Edge function. Test old overview raster compatibility, and before any gate enablement, test exact prepared map + encounter scope with two authorized isolated accounts, approved test map, and the packed image route. Wrong campaign/encounter, stale response or hidden figure must not expose data. Do not count the isolated browser rehearsal as a real sign-in.
3. Confirm the prepared UI build on exact `main` candidate with gate disabled/classic preserved and with gate verified/modern enabled in a safe rehearsal. No query flag or test hook can enable the production module.
4. Only after the role/Edge proof, deploy the separately reviewed campaign-scoped capability as the final switch. A missing or stale decision selects the classic map once. On rollback first disable the capability, keep user saves, and restore the last verified app/Edge only after their legacy-only smoke checks. Any inverse DDL is a new reviewed migration, not ledger edits or deleting user data.

## Pinned core bytes in apply order

```text
20261124220311_adventure_living_hex.sql f35e4c4a392f4d78ab62e198ecfc04c41727ffa80fc85c8bbdd13d0e51baa2a2
20261124220727_adventure_hex_trail_boundary.sql ef1eef41761e805737434ae352c601e4ce3620a2733ce9af0984c98923416d20
20261125060944_adventure_mode_switch.sql 8c86f18eb22b1f21aeb85da01574cce9a27b253b45a3b5d62f725727b24b257d
20261125183150_adventure_encounters.sql d5a0a929af7d35668d72b6a7ac61c4ecab5a6298ef56993d76fd372bfb71c1c5
20261125194403_adventure_encounter_pause.sql 39b69cb2d43b9b1e727e2b208f0117c0041736b7e9ed56f2684966d8783353ac
20261205214500_adventure_detail_maps.sql 86d4ebd4fbc65c1adf8d54f6f97c83f7dca5906ee23477c17266a971a4062f53
20261206194000_adventure_battle_preparation.sql 10442ae2131f2bc2a27e4a030ffd5ce91deb24f31b8d9983357ca0bc6c5106d0
20261206195500_campaign_combat_character_slots.sql 8b6daea8a4c6800598bcea92924743ccdc0e602ffb91d676b87535a8fcb49337
20261206210500_adventure_battle_preparation_per_map.sql 5eff0afd2a7e3f470a68343188b6f68c24a3f8f5ed76f6a602ebc40c784bd186
20261206232000_adventure_raster_visibility_levels.sql 626bfe72d2d80c25d0be9b8226f9caf5466bbeabc458eb5c6ca4320cc622aef7
20261206235500_adventure_player_figure_render_scale.sql 163a217d25cff6012cf7ee8a688e725549d9b261196537836b4198be0df37d63
20261206235700_prepared_adventure_raster_plan.sql 92501eeda64e65086a361d0a27f9c2cd188bd2c3b8169815e5d12a6b32ad0d9c
20261206235900_start_prepared_adventure_encounter.sql 085178a8f3dbfbf6a623aa464e1aab41bffc5636fef9aefbc529043a159f159c
20261207063000_stage_prepared_adventure_initiative.sql cbe0a098323af3a5a4d909d1bbc4f71fd9c3e7810764c44ca0cfeb91382b3a45
20261207074000_play_current_adventure_battle_map.sql 90d26fae17d62cd3d3c7b052ce7a0fdb576be6f485d8269aeae1b5f4705de2b0
```
