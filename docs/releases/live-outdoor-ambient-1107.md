# LIVE outdoor ambient projection (DEV #1107)

The editor shows 0% ambient darkness for outdoor maps but retains the configured indoor percentage. The player projection independently returns 0 outdoors. No map, figure, lighting row, role, storage object, policy, or discovery mask is modified by the migration.

Release procedure:

1. Confirm exact #1176 head and green checks on the current main merge candidate. The migration is `20261208004137_live_kartakademin_outdoor_ambient.sql`, SHA-256 `f25764bc82cf2ff46d765433c8c9022237fa6aed3a46663e27fbfb9bbb656018`.
2. On main, the owner runs the scoped OLYMPIA outdoor-lighting workflow from #1177 in `plan` mode with that exact candidate head. Proceed only if the output lists this single version. Run the same candidate in `apply` mode. Never use a general LIVE migration push.
3. Independently verify one exact version in the LIVE migration ledger and the guarded function body/permissions. If the operation is uncertain, inspect the ledger and function read-only before retrying. This repository's hosted CI and isolated role fixtures cover outdoors, indoors, underground, non-members and the inverse. At preflight there were no LIVE lighting configurations; do not alter a real map merely to demonstrate the feature.
4. Merge the tested candidate and verify both served map modules. Only count DEV #1107 as released after database and app verification.

For rollback: revert the app as needed. Use the guarded exact inverse in `tests/fixtures/live-outdoor-ambient-rollback.sql` as a separately registered forward repair if the DB must be reverted. Do not rewrite prior migration history. The inverse stops rather than overwriting any later change to the player projection.
