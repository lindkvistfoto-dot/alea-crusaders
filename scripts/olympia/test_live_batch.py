import hashlib
from pathlib import Path
import tempfile
import unittest
from live_batch import approved_target, exact_plan, stage, PROJECT, BLOCK


class ReleaseTest(unittest.TestCase):
    def test_project(self):
        self.assertTrue(approved_target(f'postgres://postgres:x@db.{PROJECT}.supabase.co/postgres'))
        self.assertTrue(approved_target(f'postgres://postgres.{PROJECT}:x@eu.pooler.supabase.com/postgres'))
        self.assertFalse(approved_target('postgres://postgres:x@db.wkiuyklzzroavclnsxna.supabase.co/postgres'))
        self.assertFalse(approved_target(f'postgres://postgres:x@db.{PROJECT}.supabase.co.example.org/postgres'))

    def test_exact_plan(self):
        text = 'Would push these migrations:\n • a.sql\n • b.sql\nFinished supabase db push.\n'
        self.assertTrue(exact_plan(text, ['a.sql', 'b.sql']))
        for other in [[], ['a.sql'], ['b.sql', 'a.sql'], ['a.sql','b.sql','c.sql']]:
            self.assertFalse(exact_plan(text, other))

    def test_history_blocked(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root/'supabase/migrations'
            src.mkdir(parents=True)
            name = '20261208000000_example.sql'
            (src/name).write_bytes(b'select 1;')
            (src/'old.sql').write_bytes(b'select 2;')
            files = {name:hashlib.sha256(b'select 1;').hexdigest()}
            stage(root,root/'out',files)
            self.assertEqual((root/'out/old.sql').read_text(), BLOCK)
            self.assertEqual((root/'out'/name).read_bytes(), b'select 1;')
            (src/name).write_bytes(b'select 3;')
            with self.assertRaises(ValueError):
                stage(root,root/'changed',files)
            (src/name).unlink()
            with self.assertRaises(ValueError):
                stage(root,root/'missing',files)
