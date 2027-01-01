#!/usr/bin/env bash
# Synthetic local PostgreSQL only. No cloud credentials or existing cluster.
set -euo pipefail
cd "$(dirname "$0")"
unset PGHOST PGUSER PGPASSWORD PGSERVICE PGDATABASE PGOPTIONS PGHOSTADDR
tmp=$(mktemp -d)
trap 'pg_ctl -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
initdb -D "$tmp/db" --auth=trust --no-locale -E UTF8 >/dev/null
export PGHOST="$tmp" PGPORT=55432 PGDATABASE=postgres
bind="-k $tmp -h ''"
if [[ ${LOCAL_TEST_TCP:-} == yes ]]; then
  export PGHOST=127.0.0.1
  bind="-k '' -h 127.0.0.1"
fi
pg_ctl -D "$tmp/db" -l "$tmp/log" -o "$bind -p $PGPORT" start
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create schema auth;
create schema storage;
create schema private;
create schema vault;
create schema supabase_migrations;
create table vault.secrets(id int);
create table auth.users(id int primary key,encrypted_password text);
insert into auth.users values (1,'synthetic');
create table auth.identities(user_id int references auth.users);
insert into auth.identities values (1);
create table supabase_migrations.schema_migrations(id int);
create table storage.buckets(id text,public boolean);
insert into storage.buckets values ('private',false),('empty',true);
create table storage.objects(id uuid,bucket_id text,name text,version uuid,updated_at timestamptz,owner_id text,metadata jsonb,user_metadata jsonb);
insert into storage.objects values(gen_random_uuid(),'private','test',gen_random_uuid(),now(),'1','{"size":4}','{}');
alter table storage.objects enable row level security;
create policy owner_read on storage.objects for select using (owner_id=current_user);
create table private.settings(id serial primary key);
insert into private.settings default values;
create table public.campaign(id int);
insert into public.campaign values(42);
SQL
python3 - "$tmp" <<'PY'
import os,sys,subprocess,json
from pathlib import Path
from unittest.mock import patch
import backup,source,restore,pyrage
from test_backup import FakeDrive
env=dict(os.environ,PGOPTIONS="-c default_transaction_read_only=on")
d=FakeDrive()
k=pyrage.x25519.Identity.generate()
g,encrypt=backup.cipher(str(k.to_public()),"")
with patch.object(source,"download",return_value=b"data"):
    backup.save(d,env,"extra",g,encrypt,True)
root=Path(sys.argv[1])
for n,data in d.data.items():
    (root/n).write_bytes(data)
out=root/"restored"
restore.unpack(root,next(root.glob("done-*")),out,lambda data:pyrage.decrypt(data,[k]))
assert next((out/"objects").iterdir()).read_bytes()==b"data"
assert len(json.loads((out/"storage.json").read_text())["buckets"])==2
subprocess.run(["createdb","isolated"],check=True)
# Keep the target's built-in public schema. Do not drop any schema.
toc=(out/"contents.txt").read_text().splitlines()
selected="\n".join(line for line in toc if " SCHEMA - public " not in line)+"\n"
subprocess.run(["pg_restore","-e","-L","/dev/stdin","-d","isolated",str(out/"database.dump")],input=selected.encode(),check=True)
q="select (select encrypted_password from auth.users),(select user_id from auth.identities),(select id from public.campaign),(select id from private.settings),(select count(*) from pg_policies where policyname='owner_read')"
assert subprocess.check_output(["psql","-XAt","-d","isolated","-c",q]).strip()==b"synthetic|1|42|1|1"
print("Synthetic PostgreSQL round trip passed")
PY
