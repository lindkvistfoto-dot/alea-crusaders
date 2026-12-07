import hashlib
import importlib.util
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("runner", Path(__file__).with_name("live-account-directory.py"))
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
OLD = "20261206000000_existing.sql"
SHA = "1" * 40
LIVE = "postgresql://postgres@db.wbmosmkirsitkonejzpg.supabase.co/postgres"


class ExactMigrationTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        cwd = Path.cwd()
        self.addCleanup(os.chdir, cwd)
        os.chdir(temp.name)
        main = Path("supabase/migrations")
        main.mkdir(parents=True)
        (main / OLD).write_text("SELECT 1;")
        (main.parent / "config.toml").write_text("[db]\nmajor_version=17\n")
        candidate = Path("candidate-1122/supabase/migrations")
        candidate.mkdir(parents=True)
        self.sql = b"SELECT 'exact';"
        self.path = candidate / runner.MIGRATION
        self.path.write_bytes(self.sql)
        self.env = {"LIVE_DATABASE_URL": LIVE, "CANDIDATE_SHA": SHA, "OPERATION": "plan"}
        self.output = f"Would push these migrations:\n • {runner.MIGRATION}\nFinished supabase db push.\n"
        self.calls = []

    def cli(self, directory, url, dry):
        self.calls.append(dry)
        self.assertEqual(LIVE, url)
        staged = Path(directory) / "supabase" / "migrations"
        self.assertEqual(runner.BLOCK, (staged / OLD).read_text())
        self.assertEqual(self.sql, (staged / runner.MIGRATION).read_bytes())
        return SimpleNamespace(returncode=0, stdout=self.output if dry else f"Applying migration {runner.MIGRATION}...")

    def run_guard(self):
        with patch.dict(os.environ, self.env, clear=True), \
             patch.object(runner.subprocess, "check_output", return_value=SHA), \
             patch.object(runner, "SHA256", hashlib.sha256(self.sql).hexdigest()), \
             patch.object(runner, "run_cli", self.cli):
            runner.main()

    def test_exact_plan_is_read_only(self):
        self.run_guard()
        self.assertEqual([True], self.calls)

    def test_only_exact_apply_touches_writer(self):
        self.env["OPERATION"] = "apply"
        self.run_guard()
        self.assertEqual([True, False], self.calls)

    def test_second_pending_migration_stops_apply(self):
        self.env["OPERATION"] = "apply"
        self.output = self.output.replace("Finished", f" • {OLD}\nFinished")
        with self.assertRaises(SystemExit):
            self.run_guard()
        self.assertEqual([True], self.calls)

    def test_modified_bytes_block_before_network(self):
        self.path.write_bytes(b"SELECT 'changed';")
        with self.assertRaises(SystemExit):
            self.run_guard()
        self.assertEqual([], self.calls)

    def test_wrong_project_blocks_before_network(self):
        self.env["LIVE_DATABASE_URL"] = LIVE.replace("wbmosmkirsitkonejzpg", "wkiuyklzzroavclnsxna")
        with self.assertRaises(SystemExit):
            self.run_guard()
        self.assertEqual([], self.calls)


if __name__ == "__main__":
    unittest.main()
