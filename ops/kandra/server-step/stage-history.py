"""Build an isolated Supabase CLI workdir from verified DEV history.

Input is the read-only version/name/digest projection, never SQL bodies.
Unknown history, product collisions and changed fingerprints fail closed.
"""
from pathlib import Path
import re
import shutil
import sys

def stage(root, target, records):
    source = root / 'supabase'
    local = {p.name.split('_', 1)[0] for p in (source / 'migrations').glob('*.sql')}
    checks = (root / 'ops/kandra/server-step/check-history.sql').read_text()
    expected = {version: (name, digest) for version, name, digest in re.findall(
        r"\('(\d{14})','(kandra_dev_[a-z0-9_]+|dev_115_ordered_rolls|dev_116_encounter_rehearsal)','([0-9a-f]{32})'\)", checks)}
    operator_names = {name for name, _ in expected.values()}
    if not expected or local.intersection(expected):
        raise SystemExit('Missing Kandra fingerprints or a collision with a product migration')
    seen = set()
    for line in records:
        version, name, digest = line.rstrip('\n').split('|')
        if version in local and not name.startswith('kandra_dev_') and name not in operator_names:
            continue
        if not version.isdigit() or version in seen or expected.get(version) != (name, digest):
            raise SystemExit('Unknown or changed DEV migration. Check the operator history.')
        seen.add(version)
    if seen and seen != set(expected):
        raise SystemExit('Incomplete Kandra history. Verify it before deploying.')
    work = target / 'supabase'
    work.mkdir()
    shutil.copyfile(source / 'config.toml', work / 'config.toml')
    shutil.copytree(source / 'migrations', work / 'migrations')
    for version in sorted(seen):
        # The CLI matches installed migrations by version. If a match ever
        # disappears, abort rather than registering or running a fake change.
        guard = work / 'migrations' / (version + '_kandra_history_guard.sql')
        guard.write_text("do $$ begin raise exception 'Missing DEV operator history'; end $$;\n")
    print(f'Verified {len(seen)} installed DEV operator steps')

if __name__ == '__main__':
    stage(Path.cwd(), Path(sys.argv[1]), sys.stdin)
