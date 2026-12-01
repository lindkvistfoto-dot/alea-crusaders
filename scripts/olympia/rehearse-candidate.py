#!/usr/bin/env python3
"""Compare a DEV merge's first-parent delta with a verified deployed tree. No ref updates."""
import argparse
import json
import re
import subprocess


def git(*args):
    return subprocess.run(['git', *args], capture_output=True)


def rehearse(live, source):
    if not all(re.fullmatch(r'[0-9a-f]{40}', value) for value in (live, source)):
        raise ValueError('Full commit SHAs required')
    command = git('merge-tree', '--write-tree', '--name-only', '--no-messages', '-z',
                  '--merge-base=' + source + '^1', live, source)
    if command.returncode not in (0, 1):
        raise ValueError('Required Git objects or merge-tree support unavailable')
    tree, *paths = command.stdout.decode().rstrip('\0').split('\0')
    deployed = git('rev-parse', live + '^{tree}').stdout.decode().strip()
    if not re.fullmatch(r'[a-f0-9]{40}', tree) or not deployed:
        raise ValueError('Incomplete Git response')
    return {'state': 'conflict' if command.returncode else 'no_delta' if tree == deployed else 'applies',
            'baseline': live, 'source': source, 'tree': tree, 'conflicts': paths}


def verify_receipt(path, fetch=False):
    with open(path, encoding='utf-8') as stream:
        receipt = json.load(stream)
    commits = [receipt['published']] + [source['source'] for source in receipt['sources']]
    if not all(isinstance(value, str) and re.fullmatch(r'[0-9a-f]{40}', value) for value in commits):
        raise ValueError('Invalid commit in receipt')
    if fetch:
        subprocess.run(['git', 'fetch', '--no-tags', '--depth=2', '--filter=blob:none', 'origin', *commits], check=True)
    for source in receipt['sources']:
        result = rehearse(receipt['published'], source['source'])
        if 'releasePr' in receipt:
            group_path = f"olympia/release-groups/pr-{receipt['releasePr']}.json"
            group = json.loads(git('show', receipt['published'] + ':' + group_path).stdout)
            if not any(j == {'issue': source['journal'], 'sourcePr': source['pr'], 'testedDevSha': source['tested']}
                       for j in group['journals']):
                raise ValueError('Missing source decision in published release group')
            paths = git('diff', '--name-only', source['source'] + '^1', source['source']).stdout.decode().splitlines()
            if source['scope'] != 'documentation' or sorted(paths) != sorted(source['paths']) or not all(
                    path.endswith('.md') or path == 'hermes/core/manifest.json' for path in paths):
                raise ValueError('Unreviewed release requirement or path')
        if result['state'] != 'no_delta' or result['tree'] != receipt['tree']:
            raise ValueError('Receipt does not reproduce for PR #' + str(source['pr']))
    print('Verified', len(receipt['sources']), 'source deltas against', receipt['published'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('published_live_sha', nargs='?')
    parser.add_argument('dev_merge_sha', nargs='?')
    parser.add_argument('--verify')
    parser.add_argument('--fetch', action='store_true', help='Fetch validated receipt commits from origin')
    args = parser.parse_args()
    if args.verify:
        verify_receipt(args.verify, args.fetch)
    elif args.published_live_sha and args.dev_merge_sha:
        print(json.dumps(rehearse(args.published_live_sha, args.dev_merge_sha), ensure_ascii=False))
    else:
        parser.error('Supply both SHAs or a receipt to verify')
