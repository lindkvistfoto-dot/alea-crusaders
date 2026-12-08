"""Install only the reviewed delta after its green release PR reaches main."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from urllib.parse import unquote, urlparse

PROJECT = 'wbmosmkirsitkonejzpg'
BLOCK = "DO $$ BEGIN RAISE EXCEPTION 'Historical migration blocked'; END $$;\n"


def approved_target(value):
    parsed = urlparse(value)
    identity = unquote(parsed.username or '')
    host = parsed.hostname or ''
    return (parsed.scheme in {'postgres', 'postgresql'} and parsed.path == '/postgres'
            and ((host == f'db.{PROJECT}.supabase.co' and identity == 'postgres')
                 or (host.endswith('.pooler.supabase.com') and identity == f'postgres.{PROJECT}')))


def exact_plan(output, names):
    plain = re.sub(r'\x1b\[[0-9;]*m', '', output)
    found = [s.strip()[1:].strip() for s in plain.splitlines() if s.strip().startswith('•')]
    if not names or found != names or plain.splitlines().count('Would push these migrations:') != 1:
        return False
    reports = [json.loads(line) for line in plain.splitlines() if line.startswith('{')]
    if reports:
        return len(reports) == 1 and reports[0].get('dryRun') is True and reports[0].get('migrations') == names and not reports[0].get('seeds') and not reports[0].get('roles') and reports[0].get('message') == 'Finished supabase db push.'
    return 'Finished supabase db push.' in plain.splitlines()


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def stage(root, target, files):
    if not files or any(not re.fullmatch(r'[0-9]{14}_[a-z0-9_]+\.sql', name) for name in files):
        raise ValueError('Expected an explicit set of versioned migrations')
    target.mkdir(parents=True)
    for path in (root / 'supabase/migrations').glob('*.sql'):
        if path.is_symlink() or not path.is_file():
            raise ValueError('Expected regular migration files')
        data = path.read_bytes() if path.name in files else BLOCK.encode()
        if path.name in files and hashlib.sha256(data).hexdigest() != files[path.name]:
            raise ValueError('Migration fingerprint mismatch')
        (target / path.name).write_bytes(data)
    if not all((target / name).is_file() for name in files):
        raise ValueError('Missing migration')


def main():
    root = Path.cwd()
    batch = json.loads((root / 'scripts/olympia/live-batch.json').read_text())
    base, files = batch['base'], batch['files']
    url = os.environ.get('LIVE_DATABASE_URL', '')
    if not approved_target(url) or base != os.environ.get('BEFORE') or git('rev-parse', 'HEAD^') != base:
        raise SystemExit('Wrong project or release parent')
    changes = git('diff', '--name-status', '--no-renames', base, 'HEAD', '--', 'supabase/migrations').splitlines()
    expected = ['A\tsupabase/migrations/'+name for name in sorted(files)]
    # Only this partially installed release can resume. Its first migration
    # is already registered. Only the unapplied draft seed may differ.
    if base == '0f7ecff009f5739c90c90f28d782b75c91de6ff5':
        previous = json.loads(git('show',base+':scripts/olympia/live-batch.json'))['files']
        previous.pop('20261204123000_chronicle_bane_badges.sql')
        seed = '20261204171959_live_chronicle_draft_targets.sql'
        previous[seed] = files[seed]
        if previous != files:
            raise SystemExit('Unexpected recovery files')
        expected = ['M\tsupabase/migrations/'+seed]
    if sorted(changes) != expected:
        raise SystemExit('Unexpected migration changes')
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / 'supabase'
        stage(root, folder / 'migrations', files)
        shutil.copyfile(root/'supabase/config.toml', folder/'config.toml')
        for flag in ['--dry-run', '--yes']:
            remote = subprocess.check_output(['gh','api','repos/'+os.environ['GITHUB_REPOSITORY']+'/commits/main','--jq','.sha'],text=True).strip()
            if remote != git('rev-parse','HEAD'):
                raise SystemExit('main advanced')
            result = subprocess.run(['supabase','db','push','--include-all','--db-url',url,flag],cwd=tmp,
                                    stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
            if result.returncode:
                raise SystemExit('Database command failed. Inspect the ledger before retrying.')
            if flag == '--dry-run' and not exact_plan(result.stdout, sorted(files)):
                raise SystemExit('Unexpected migration plan')
            if flag == '--yes' and not all('Applying migration '+name+'...' in result.stdout for name in files):
                raise SystemExit('Incomplete confirmation. Inspect the ledger.')
            print(flag, PROJECT, *sorted(files), flush=True)


if __name__ == '__main__':
    main()
