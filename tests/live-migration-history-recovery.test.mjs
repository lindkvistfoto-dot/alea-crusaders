import { describe, expect, it } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const migrationsDir = resolve(root, 'supabase/migrations');
const manifestPath = resolve(root, 'supabase/legacy-migrations/live-history-recovery-manifest.json');

describe('LIVE migration history recovery', () => {
  it('represents every verified LIVE ledger version with an inert marker', async () => {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    expect(manifest.live_project_id).toBe('wbmosmkirsitkonejzpg');
    expect(manifest.ledger_entry_count).toBe(178);
    expect(manifest.historical_migrations).toHaveLength(manifest.ledger_entry_count);

    for (const migration of manifest.historical_migrations) {
      const expectedName = `${migration.version}_${migration.name}.sql`;
      expect(migration.active_marker).toBe(`supabase/migrations/${expectedName}`);
      const sql = await readFile(resolve(root, migration.active_marker), 'utf8');
      expect(sql.replace(/--[^\n]*(?:\n|$)/g, '').trim()).toBe('');
      expect(createHash('sha256').update(sql).digest('hex')).toBe(migration.marker_sha256);
      if (migration.source_path) {
        const source = await readFile(resolve(root, migration.source_path));
        expect(createHash('sha256').update(source).digest('hex')).toBe(migration.source_sha256);
      }
    }
  });

  it('leaves only the explicitly approved forward migrations executable', async () => {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    const activeFiles = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();
    const historical = new Set(manifest.historical_migrations.map((migration) => migration.active_marker.split('/').at(-1)));
    const expected = [...historical, ...manifest.pending_candidate_migrations].sort();
    expect(activeFiles).toEqual(expected);
    expect(manifest.pending_candidate_migrations).toHaveLength(86);
    const serviceColumns = await readFile(resolve(migrationsDir, '20261208063031_adventure_raster_service_columns.sql'));
    expect(createHash('sha256').update(serviceColumns).digest('hex')).toBe('be1e5ca8977049f5da8989a9dab3a569d2bbcbb7dd6b925f2276f6f72b5350ae');
    const combat = await readFile(resolve(root, 'ops/ares/SHA256SUMS'), 'utf8');
    expect(createHash('sha256').update(combat).digest('hex')).toBe('06daf14bd69292f4577cfcc59fa30c5a342dbdd5d68d169a61c49ad47fb3d071');
    const combatSql = combat.trim().split('\n').filter(line => line.endsWith('.sql'));
    expect(combatSql).toHaveLength(18);
    for (const entry of combatSql) {
      const [sha, path] = entry.split(/\s+/);
      expect(manifest.pending_candidate_migrations).toContain(path.split('/').at(-1));
      expect(createHash('sha256').update(await readFile(resolve(root, path))).digest('hex')).toBe(sha);
    }
    const productMigrations = [
      ['20261215050927_live_place_battles.sql', 'ab98ba23d54d7247d15821696b1e4aba5bdbdce28b1380756eeaf17c194261e1'],
      ['20261214233426_live_encounter_sync.sql', '0f04e7032b23b7eca700d6aaab795a21ebdf087a320469742827fa679ceed4ce'],
      ['20261214215747_live_icarus.sql', '7d81e9ab51b8bc06920ec3603f3ee2c38715d9235d970ebc382bb6234b6d1fba'],
      ['20261214201544_live_motion_and_cue_plans.sql', '7bedcebc02e61c7df5419db1375473b162a59cb9e63e67c6bd4f5b303e138e9f'],
      ['20261214192547_live_spell_concentration_mishaps.sql', '0e6038f9bc23f99d77c1eed3091d7e637c17c3b0c01e84f7b1c1a17e8744d1cc'],
      ['20261214093258_live_player_turns.sql', '1f20f740e3d131db93738ccce666037cc6f468a71003a77b273bb32f48cedc4d'],
      ['20261214113500_live_server_turns.sql', 'ec768fb34ef92ea4025f80084bf45d300395367b79cac98ef285faf8ea27a762'],
      ['20261214115747_live_shared_vitals_initiative.sql', 'ded9ebba4628c5625282b7df14321cf709c09e928155f835000f76b6626d3b72'],
      ['20261214122538_live_combat_decisions.sql', 'f0a6a3cad05064921e1eff47506ca8f179b923cd92413caa2a66909d67ca87cb'],
      ['20261214130637_live_salamander_rounds.sql', 'f583c6d08bc2a608db9b82a155807fdec5cbac6231c01e45c98a0775b4f07b05'],
      ['20261214072635_live_battle_reports_and_steps.sql', '452caf9f34b7bb605d663762433259b8ed55e4ca6507f2299d6444c2990e1f30'],
      ['20261214051842_rule_registry_news_ingress.sql', 'b026964cca9d9e68d48f89a3181a67eb0cbba6c21bfeaea92d9c5b48ef357c68'],
      ['20261209003000_visible_encounter_art.sql', 'b913222c6d2aa9c974a704cc345adc8ed08d7e076b52e711296019e0244bc2db'],
      ['20261208203000_encounter_live_motion.sql', '9182fe6e91a811ea0d90dd58e8e875876f9d5909d09d4cf9abfe8ce28b7748c6'],
      ['20261208190000_campaign_location_clips.sql', 'a64cd97b19a680df7e86f1cbb18994184380ab4b6b9536320f6afdc589e21c85'],
      ['20261208004137_live_kartakademin_outdoor_ambient.sql', 'f25764bc82cf2ff46d765433c8c9022237fa6aed3a46663e27fbfb9bbb656018'],
      ['20261206110800_campaign_presentation.sql', '08353a5c8b2fd65b9390a4add86463dd3e778cd9264c8c11ecfef92226ddbc56'],
      ['20261206212500_create_campaign_from_admin.sql', '3bfd1054220f286a788a7b4392d0e946ce3aa71b06e48ecaedce090705c75258'],
      ['20261206213500_campaign_scene_event_scope.sql', '1c8238f002f0127ede7de2a977774e540409201bc22774bf0f975cbad1cc6320'],
      ['20261206223000_campaign_admin_archive.sql', '463d3b428e2ae2c9ef7607444f13a4adfcdb5429e7f426542e1795e9648e4633'],
      ['20261207001000_campaign_place_actor_scope.sql', 'a97c98054300f0098d4cc692af6f1543f590265465be69e2d6aab17af170de49'],
      ['20261207193100_campaign_suite_publish_gate.sql', 'a26d3e22af840265cd20043c8968ce33468792afa6c9ce07ca208156ef6ae13d'],
      ['20261117070000_arcane_object_library.sql', 'f12bcd983139865306cc7a742ef325c7965a788f5aa981ea33786fe8d6eb08be'],
      ['20261117225000_arcane_kartakademin.sql', 'af947204424eb164e5b685832a42299ffae511b8d59db3b60f99e43f28491250'],
      ['20261121143000_kartakademin_light_surfaces.sql', '225549331f6e419a6c523705657bdfc568669eda681a4d2231537647c1252829'],
      ['20261121162549_arcane_polygon_studio_operations.sql', '82ca533a553e4ac7a570d0d8f6b0ed2352bd7d7806a6b8b0b5a9b36157de4a94'],
      ['20261121164630_arcane_polygon_explicit_replay.sql', '1eaa2dbd15b9cf4f9f46279216916cdb02c462e582e3be56f72b7b4e5fac4b8c'],
      ['20261122212206_adventure_map_figures.sql', '1dbf9b473fd3b2af735db628128d8c115438738bc89cb55c73d005755683660f'],
      ['20261122224535_adventure_player_projection.sql', 'c229f68d5e519b5c0264d5750d1436cec4726216f3002c3917b4a66e6ad51a89'],
      ['20261122225242_adventure_preview_lighting.sql', '63dc17262b8116364b00b4693d41f20825e381bf036f7e18daf07740a34eb68b'],
      ['20261123055229_session_gather.sql', '27c9badca3b81feda3d100be859463a4c34ba3ef869869636ae93daf39c71c7f'],
      ['20261123060702_session_gather_cascade.sql', 'afdcaecd555ad298e6a37d660e279cfb4778f810f7e5b9b85d5d0d065400388b'],
      ['20261127223913_party_login_presence.sql', 'd1955befe0c68742c6905984553d75413b81a40837ed93254fffcdfb3b9de1dc'],
      ['20261128134311_arcane_messenger.sql', '0d15363750d926483b3c2933ecbe9df3cb48a91075cf06823f6acd4b4485dff0'],
      ['20261128153943_messenger_session_sections.sql', '0bf7021f92b99742402c36927f4af6d7bcfb35fe51bb25e6b5f5b057f1ecc5c3'],
    ];
    for (const [name, sha256] of productMigrations) {
      const sql = await readFile(resolve(migrationsDir, name));
      expect(createHash('sha256').update(sql).digest('hex')).toBe(sha256);
    }
    const trophyArt = await readFile(resolve(migrationsDir, '20261129105521_trophy_room_art_recovery.sql'));
    expect(createHash('sha256').update(trophyArt).digest('hex')).toBe('ec113099030ef8493ffefde6394f65164b06dcdb66e31dd02f991cbfcc38ca8f');
    const awardTier = await readFile(resolve(migrationsDir, '20261129233724_honor_grant_award_tier.sql'));
    expect(createHash('sha256').update(awardTier).digest('hex')).toBe('ea432103ce370d085db30af510fa7f9fc8978e78b471f134532c2b52108d7c62');
    const accountDirectory = await readFile(resolve(migrationsDir, '20261207001500_central_admin_account_directory.sql'));
    expect(createHash('sha256').update(accountDirectory).digest('hex')).toBe('4ed3457325536e7dd9d14d1427d54e658df1651d301fc0007eae8c3ae87baab5');
  });
});
