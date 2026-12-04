# Chronicle: detailed event history

The database records finalized game outcomes using the existing combat actions,
sessions and campaign data. It does not change combat rules or create a second
session system. The older Chronicle migration in `legacy-migrations` is archived;
do not reapply it. The active migration is
`20261204050000_chronicle_detailed_event_ledger.sql`.

## Captured events

| Event | When it is recorded |
| --- | --- |
| `combat.attack_resolved` | On a finalized attack, including misses and fumbles. An attack still waiting for a parry does not count. |
| `combat.parry_resolved` | On the resolved defensive roll. The attack result can also refer to the parry; do not count both as two parries. |
| `combat.spell_resolved` | On a resolved spell action with a recorded outcome, including failures. Pending antimagic does not count yet. |
| `combat.spell_target` | One recorded target outcome for each resolvable target entry in a multi-target spell, including repetitions. The parent contains the spell roll; count it once. |
| `combat.defeat` | A recorded attack or spell damage result explicitly reports defeat and a transition from positive KP to zero. Further damage to a target already at zero is not a new defeat. |
| `session.status_changed` | A session is created or its status changes, using the existing session system. |

Combat facts snapshot the time, campaign, session (if linked), combat, map, round,
phase, participants and their source IDs. Target snapshots retain race and the
monster catalog key/type when available, not an inference from the display name.
The versioned payload retains the resolved dice, FV, weapon/spell, hit location,
parry, damage rolls, modifier, protection, net damage, KP before/after, and any
other fields the current outcome actually supplies. Missing fields are unknown,
not zero. The game outcomes are recorded as accepted by the current application;
Chronicle does not independently replay or validate the rules.

Actions that never finalize, standalone rolls and skill checks outside combat,
effects without a recorded combat action, badge rules and historical backfill are
not part of this phase. Healing attached to a resolved spell is preserved in
that result, not counted as a separate outcome. Kandra's historical reset
fixtures do not yet include Chronicle; do not use rehearsals as real award history.

## Corrections and access

Use `chronicle_effective_events` for current facts and `chronicle_events` for an
audit. A repeated save of an unchanged action doesn't write a second fact.
Resetting or revising a recorded action appends a correction; its target/defeat
facts are excluded with their parent. A subsequent resolution is a new fact.
Deleting the entire combat does not discard its historical facts. An explicit
action deletion while its combat and actor still exist acts as a retraction.
Intentionally deleting a campaign removes its Chronicle rows.

Raw history and the effective view are read-only to the owning campaign's GM
and administrators. Players do not receive the raw snapshots: a resolved spell
may include hidden targets. Any future player statistics must use a separate
projection scoped to the viewer. Clients cannot insert or alter ledger rows.

## Verification

Run `npm test -- tests/chronicle-detailed-event-ledger.test.mjs` to exercise the
migration with a disposable Postgres database (PGlite), including replay/undo,
multiple targets, nonfatal damage, sessions and access isolation. After DEV
deployment, verify the migration first, then resolve and undo a controlled
attack in a test campaign before treating the ledger as a source of badges.

## First statistics API

`chronicle_character_statistics(character_id, scope, scope_id)` returns
observed totals for career, campaign, speltillfälle (`session`), or combat. It
runs as the caller, so a GM's career query includes only campaigns they may
inspect. No row means no recorded evidence, not proof of zero.

The first metrics are attacks (including by weapon), hits, parry and spell
attempts, perfect rolls, fumbles, reported net damage, and distinct defeats.
Defeats can be grouped by the captured monster key or target race; repeated
downings of the same combatant in one encounter do not inflate the total. The
first use case is the eventual Skelett badge: a career query for defeats in
target race `Skelett`, with thresholds 1/10/25 applied by the badge evaluator
when it is implemented. No award rule is installed by this migration.
