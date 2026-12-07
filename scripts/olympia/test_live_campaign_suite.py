"""Owner operator contract tests. No network, Git remote or database writes."""
import copy
from datetime import datetime, timezone
import importlib.util
import os
from pathlib import Path
from subprocess import CompletedProcess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("campaign_operator", Path(__file__).with_name("live-campaign-suite.py"))
operator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(operator)


class CampaignOperatorTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 7, 23, 0, tzinfo=timezone.utc)
        self.sha = "a" * 40
        self.backup_id = "1234"
        self.run = {
            "id": 1234, "name": "ALEA BACKUP", "path": operator.BACKUP_PATH, "event": "workflow_dispatch",
            "head_branch": "main", "run_attempt": 1, "head_repository": {"full_name": operator.REPO},
            "actor": {"login": operator.OWNER}, "triggering_actor": {"login": operator.OWNER},
            "status": "completed", "conclusion": "success", "head_sha": self.sha,
            "run_started_at": "2026-12-07T22:30:00Z",
        }
        self.steps = [{"name": title, "status": "completed", "conclusion": "success"}
                      for title in ("Verify access or save encrypted recovery point", "Verified recovery point")]
        self.job = {
            "run_id": 1234, "name": "backup", "status": "completed", "conclusion": "success", "head_sha": self.sha,
            "completed_at": "2026-12-07T22:31:00Z", "steps": self.steps,
        }

    def accepted(self, trust=True, bid=None):
        def fake_api(path):
            if path == f"actions/runs/{self.backup_id}":
                return self.run
            self.assertEqual(path, f"actions/runs/{self.backup_id}/attempts/1/jobs?per_page=100")
            return {"total_count": 1, "jobs": [self.job]}
        with patch.object(operator, "api", side_effect=fake_api), patch.object(operator, "pinned_backup", return_value=trust):
            return operator.verify_backup(bid or self.backup_id, self.sha, Path("."), self.now)

    def test_exact_fresh_owner_extra(self):
        self.assertEqual(self.accepted(), self.backup_id)

    def test_rejects_spurious_run_metadata(self):
        original = copy.deepcopy(self.run)
        for key, impostor in (
            ("id", 321), ("name", "Tests"), ("path", ".github/workflows/untrusted.yml"),
            ("event", "push"), ("event", "schedule"), ("head_branch", "development"), ("run_attempt", 2),
            ("head_repository", {"full_name": "fork/source"}), ("actor", {"login": "bot"}),
            ("triggering_actor", {"login": "someone"}), ("status", "in_progress"), ("conclusion", "failure"),
            ("run_started_at", operator.ACCOUNT_APPLIED_BEFORE), ("run_started_at", "2026-12-08T22:30:00Z"),
        ):
            with self.subTest(key=key, impostor=impostor):
                self.run[key] = impostor
                with self.assertRaises(operator.Stop):
                    self.accepted()
                self.run = copy.deepcopy(original)
        self.now = datetime(2026, 12, 8, 0, 31, tzinfo=timezone.utc)
        with self.assertRaises(operator.Stop):
            self.accepted()
        self.now = datetime(2026, 12, 7, 23, 0, tzinfo=timezone.utc)
        for args in ({"trust": False}, {"bid": "../workflows"}):
            with self.assertRaises(operator.Stop):
                self.accepted(**args)

    def test_green_access_check_not_extra(self):
        self.steps[-1]["conclusion"] = "skipped"
        with self.assertRaises(operator.Stop):
            self.accepted()

    def test_extra_receipt_step_or_job_from_wrong_run_rejected(self):
        self.job["run_id"] = 1235
        with self.assertRaises(operator.Stop):
            self.accepted()
        self.job["run_id"] = 1234
        self.job["steps"].pop()
        with self.assertRaises(operator.Stop):
            self.accepted()

    def test_exact_plan_order_and_count(self):
        render = lambda names: "\n".join(["Would push these migrations:", *(" • " + n for n in names),
                                           "Finished supabase db push."])
        exact = list(operator.MIGRATIONS)
        self.assertTrue(operator.plan_matches(render(exact)))
        for files in (exact[::-1], exact[:5], exact + ["surprise.sql"], exact + [exact[0]], []):
            self.assertFalse(operator.plan_matches(render(files)))
        self.assertFalse(operator.plan_matches(render(exact).replace("Finished", "Interrupted")))

    def test_live_target_only(self):
        p = operator.PROJECT
        self.assertTrue(operator.approved_target(f"postgresql://postgres:unknown@db.{p}.supabase.co:5432/postgres"))
        self.assertTrue(operator.approved_target(f"postgresql://postgres.{p}:unknown@example.pooler.supabase.com:6543/postgres?sslmode=require"))
        for bad in (
            "postgresql://postgres:unknown@db.dev.supabase.co/postgres",
            f"postgresql://postgres.{p}:unknown@pooler.supabase.com.attacker.invalid/postgres",
            f"postgresql://postgres.other:unknown@example.pooler.supabase.com/postgres",
            f"postgresql://postgres:unknown@db.{p}.supabase.co/another",
            f"postgresql://postgres:unknown@db.{p}.supabase.co:9999/postgres",
            f"postgresql://postgres:unknown@db.{p}.supabase.co/postgres?host=another.invalid",
        ):
            self.assertFalse(operator.approved_target(bad))

    def test_db_metadata_guard_is_read_only(self):
        approved = CompletedProcess([], 0, "1|0|0|0\n")
        with patch.object(operator, "run_internal", return_value=approved) as call:
            operator.check_database(Path("."), "fixture")
            query = call.call_args.args[0][-1]
            self.assertIn("BEGIN READ ONLY;", query)
            self.assertIn("ROLLBACK;", query)
            self.assertIn(operator.ACCOUNT_VERSION, query)
            with self.assertRaises(operator.Stop):
                operator.check_database(Path("."), "fixture", after=True)
        for unexpected in ("0|0|0|0", "1|1|0|0", "1|0|0|1", "1|0|1|0"):
            with patch.object(operator, "run_internal", return_value=CompletedProcess([], 0, unexpected)):
                with self.assertRaises(operator.Stop):
                    operator.check_database(Path("."), "fixture")

    def test_operator_stages_only_reviewed_bodies_and_never_applies_on_plan(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            histories = root / "supabase" / "migrations"
            histories.mkdir(parents=True)
            (histories.parent / "config.toml").write_text("trusted config")
            (histories / "old.sql").write_text("must not execute")
            files = root / "candidate-1153" / "supabase" / "migrations"
            files.mkdir(parents=True)
            for name in operator.MIGRATIONS:
                (files / name).write_bytes(b"fixture")
            (files / "additional.sql").write_bytes(b"must not copy")
            checks = []
            def fake_run(command, directory):
                self.assertIn("--dry-run", command)
                self.assertNotIn("--yes", command)
                staged = Path(directory) / "supabase" / "migrations"
                self.assertEqual((staged / "old.sql").read_text(), operator.BLOCK)
                self.assertFalse((staged / "additional.sql").exists())
                self.assertEqual({name: (staged / name).read_bytes() for name in operator.MIGRATIONS},
                                 {name: b"fixture" for name in operator.MIGRATIONS})
                checks.append("dry")
                return CompletedProcess([], 0, "\n".join(["Would push these migrations:",
                     *(" • " + n for n in operator.MIGRATIONS), "Finished supabase db push."]))
            env = {"OPERATION": "plan", "LIVE_DATABASE_URL": f"postgres://postgres@db.{operator.PROJECT}.supabase.co/postgres",
                   "GITHUB_REPOSITORY": operator.REPO, "GITHUB_REF": "refs/heads/main", "GITHUB_EVENT_NAME": "workflow_dispatch",
                   "GITHUB_ACTOR": operator.OWNER, "TRIGGERING_ACTOR": operator.OWNER, "CANDIDATE_SHA": self.sha}
            review = {n: operator.hashlib.sha256(b"fixture").hexdigest() for n in operator.MIGRATIONS}
            with patch.object(Path, "cwd", return_value=root), patch.dict(os.environ, env, clear=True), \
                 patch.object(operator, "api", return_value={"object": {"sha": self.sha}}), \
                 patch.object(operator, "git", return_value=self.sha), patch.object(operator, "check_database"), \
                 patch.object(operator, "MIGRATIONS", review), patch.object(operator, "run_internal", side_effect=fake_run), \
                 patch.object(operator, "verify_backup") as backup:
                operator.main()
                backup.assert_not_called()
            self.assertEqual(checks, ["dry"])

    def exercise_apply(self, *, reject_backup=False, different_plan=False, mutate=False):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            histories = root / "supabase" / "migrations"
            histories.mkdir(parents=True)
            (histories.parent / "config.toml").write_text("trusted config")
            (histories / "old.sql").write_text("must not execute")
            files = root / "candidate-1153" / "supabase" / "migrations"
            files.mkdir(parents=True)
            for name in operator.MIGRATIONS:
                (files / name).write_bytes(b"fixture")
            if mutate:
                (files / next(iter(operator.MIGRATIONS))).write_bytes(b"wrong")
            actions = []
            def fake_run(command, directory):
                staged = Path(directory) / "supabase" / "migrations"
                self.assertEqual((staged / "old.sql").read_text(), operator.BLOCK)
                self.assertIn("--include-all", command)
                if "--dry-run" in command:
                    actions.append("dry")
                    names = list(operator.MIGRATIONS)
                    if different_plan:
                        names.append("unexpected.sql")
                    return CompletedProcess([], 0, "\n".join(["Would push these migrations:",
                     *(" • " + n for n in names), "Finished supabase db push."]))
                self.assertIn("--yes", command)
                actions.append("apply")
                return CompletedProcess([], 0, "\n".join("Applying migration " + n + "..." for n in operator.MIGRATIONS))
            def backup(*args):
                actions.append("backup")
                if reject_backup:
                    raise operator.Stop("test backup rejection")
                return "1234"
            def database(*args, after=False):
                actions.append("db-post" if after else "db-pre")
            env = {"OPERATION": "apply", "LIVE_DATABASE_URL": f"postgres://postgres@db.{operator.PROJECT}.supabase.co/postgres",
                   "GITHUB_REPOSITORY": operator.REPO, "GITHUB_REF": "refs/heads/main", "GITHUB_EVENT_NAME": "workflow_dispatch",
                   "GITHUB_ACTOR": operator.OWNER, "TRIGGERING_ACTOR": operator.OWNER, "CANDIDATE_SHA": self.sha,
                   "BACKUP_RUN_ID": "1234"}
            review = {n: operator.hashlib.sha256(b"fixture").hexdigest() for n in operator.MIGRATIONS}
            with patch.object(Path, "cwd", return_value=root), patch.dict(os.environ, env, clear=True), \
                 patch.object(operator, "api", return_value={"object": {"sha": self.sha}}), \
                 patch.object(operator, "git", return_value=self.sha), patch.object(operator, "check_database", side_effect=database), \
                 patch.object(operator, "MIGRATIONS", review), patch.object(operator, "run_internal", side_effect=fake_run), \
                 patch.object(operator, "verify_backup", side_effect=backup):
                if reject_backup or different_plan or mutate:
                    with self.assertRaises(operator.Stop):
                        operator.main()
                else:
                    operator.main()
            return actions

    def test_apply_requires_backup_and_exact_plan_before_any_write(self):
        self.assertEqual(self.exercise_apply(), ["backup", "db-pre", "dry", "db-pre", "apply", "db-post"])
        self.assertEqual(self.exercise_apply(reject_backup=True), ["backup"])
        self.assertEqual(self.exercise_apply(different_plan=True), ["backup", "db-pre", "dry"])
        self.assertEqual(self.exercise_apply(mutate=True), ["backup", "db-pre"])

if __name__ == "__main__":
    unittest.main()
