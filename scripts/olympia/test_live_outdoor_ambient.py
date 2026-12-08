import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import hashlib
import os
import subprocess

spec = importlib.util.spec_from_file_location('operator', Path(__file__).with_name('live-outdoor-ambient.py'))
operator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(operator)


class LiveOutdoorOperator(unittest.TestCase):
    def test_project_and_role_are_fixed(self):
        self.assertTrue(operator.approved_target('postgresql://postgres:fake@db.wbmosmkirsitkonejzpg.supabase.co/postgres'))
        self.assertTrue(operator.approved_target('postgres://postgres.wbmosmkirsitkonejzpg:fake@pooler.region.pooler.supabase.com/postgres'))
        for url in ('https://db.wbmosmkirsitkonejzpg.supabase.co/postgres',
                    'postgres://postgres:fake@db.other.supabase.co/postgres',
                    'postgres://postgres.wbmosmkirsitkonejzpg:fake@pooler.supabase.com.evil/postgres',
                    'postgres://admin:fake@db.wbmosmkirsitkonejzpg.supabase.co/postgres'):
            self.assertFalse(operator.approved_target(url))

    def test_exact_plan_and_execution_boundary(self):
        approved = f'Would push these migrations:\n • {operator.MIGRATION}\nFinished supabase db push.\n'
        self.assertTrue(operator.checked_plan(approved))
        self.assertFalse(operator.checked_plan(approved.replace('Finished', ' • unrelated.sql\nFinished')))
        self.assertFalse(operator.checked_plan('Remote database is up to date.'))
        self.assertFalse(operator.checked_plan(approved + '\nWould push these migrations:\n'))

        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            candidate = root / 'candidate-1176' / 'supabase' / 'migrations'
            candidate.mkdir(parents=True)
            local = root / 'supabase' / 'migrations'
            local.mkdir(parents=True)
            (local / 'unrelated.sql').write_text('must never execute', encoding='utf8')
            (root / 'supabase' / 'config.toml').write_text('project_id = "fixture"', encoding='utf8')
            verified = b'-- fixture matching digest\n'
            (candidate / operator.MIGRATION).write_bytes(verified)

            def fake_cli(directory, url, dry):
                stage = Path(directory) / 'supabase' / 'migrations'
                self.assertEqual((stage / 'unrelated.sql').read_text(encoding='utf8'), operator.BLOCK)
                self.assertEqual((stage / operator.MIGRATION).read_bytes(), verified)
                if not dry:
                    return subprocess.CompletedProcess([], 0, stdout=f'Applying migration {operator.MIGRATION}...')
                return subprocess.CompletedProcess([], 0, stdout=approved)

            params = {'LIVE_DATABASE_URL': 'postgresql://postgres:fixture@db.wbmosmkirsitkonejzpg.supabase.co/postgres',
                      'CANDIDATE_SHA': 'a' * 40, 'OPERATION': 'plan'}
            with patch.dict(os.environ, params), patch.object(operator.Path, 'cwd', return_value=root), \
                 patch.object(operator.subprocess, 'check_output', return_value='a'*40), \
                 patch.object(operator, 'SHA256', hashlib.sha256(verified).hexdigest()), \
                 patch.object(operator, 'run_cli', side_effect=fake_cli) as cli:
                operator.main()
                self.assertEqual([call.args[-1] for call in cli.call_args_list], [True])
                cli.reset_mock()
                os.environ['OPERATION'] = 'apply'
                operator.main()
                self.assertEqual([call.args[-1] for call in cli.call_args_list], [True, False])
                cli.reset_mock()
                (candidate / operator.MIGRATION).write_text('unreviewed changes', encoding='utf8')
                with self.assertRaisesRegex(SystemExit, 'reviewed bytes'):
                    operator.main()
                cli.assert_not_called()
