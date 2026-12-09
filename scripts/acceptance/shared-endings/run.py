"""Run at the repo root after a DEV build. The PostgreSQL image must be cached locally."""
import argparse
import functools
import http.server
import os
from pathlib import Path
import subprocess
import threading
import time
import uuid

HERE = Path(__file__).resolve().parent
NAME = 'alea-shared-endings-' + uuid.uuid4().hex
IMAGE = 'postgres@sha256:cc4e2396139bef278ab10859a6c70354cdf388d845381a01ca0aadce12f104c0'
ENV = {k: v for k, v in os.environ.items() if k not in
       ('DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')}
DOCKER = ['docker', '--host=unix:///var/run/docker.sock']

def docker(*args, **kwargs):
    return subprocess.run(DOCKER + list(args), env=ENV, text=True, check=True, **kwargs)

def sql(statement):
    docker('exec', '-i', NAME, 'psql', '-U', 'postgres', '-d', 'postgres', '-Xq',
           '-v', 'ON_ERROR_STOP=1', input=statement, stdout=subprocess.DEVNULL)

class LocalFiles(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def run(devastating_blow):
    assert Path('dist/index.html').is_file(), 'Build the DEV client first'
    docker('run', '-d', '--rm', '--pull=never', '--network=none', '--name', NAME,
           '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', IMAGE, stdout=subprocess.DEVNULL)
    try:
        for _ in range(120):
            try:
                if docker('exec', NAME, 'pgrep', '-x', 'postgres', capture_output=True).stdout.split()[0] == '1':
                    sql('select 1;')
                    break
            except (IndexError, subprocess.CalledProcessError):
                pass
            time.sleep(.25)
        sql('create role authenticated; create role anon; create role service_role bypassrls;'
            'create role supabase_admin superuser; create role dashboard_user; create role authenticator;')
        sql((HERE / 'host.sql').read_text())
        for path in sorted(Path('supabase/migrations').glob('*.sql')):
            source = path.read_text()
            if path.name.startswith('20261030091654'):
                # Hosted Storage policies are outside this fixture. The old export has malformed literals there.
                source = source.split('  create policy "alea_campaign_maps_storage_delete"', 1)[0]
                source = source.replace('CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";', '')
            sql('begin;\n' + source + '\ncommit;')
        fixture = "set local fixture.devastating_blow='on';" if devastating_blow else ''
        sql('begin;\n' + fixture + (HERE / 'seed.sql').read_text() + '\ncommit;')
        if devastating_blow:
            sql((HERE / 'devastating-blow.sql').read_text())
        sql((HERE / 'report.sql').read_text())
        with http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(LocalFiles, directory='dist')) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            subprocess.run(['node', str(HERE / 'browser.mjs'), f'http://127.0.0.1:{server.server_port}', NAME, 'postgres']
                           + (['--devastating-blow'] if devastating_blow else []),
                           check=True, env=ENV)
    finally:
        docker('rm', '-f', '-v', NAME, stdout=subprocess.DEVNULL)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--devastating-blow', action='store_true')
    run(parser.parse_args().devastating_blow)
