#!/usr/bin/env python3
"""Compare a DEV merge's first-parent delta with a verified deployed tree. No ref updates."""
import argparse
import json
import re
import subprocess


def git(*args):
    return subprocess.run(['git', '--no-lazy-fetch', *args], capture_output=True)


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


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('published_live_sha')
    parser.add_argument('dev_merge_sha')
    args = parser.parse_args()
    print(json.dumps(rehearse(args.published_live_sha, args.dev_merge_sha), ensure_ascii=False))
