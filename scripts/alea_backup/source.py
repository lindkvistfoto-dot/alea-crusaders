"""Read LIVE through a consistent PostgreSQL snapshot and the authenticated Storage API."""
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
from urllib.parse import unquote, urlsplit

from drive import require, request

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from supabase_storage_seed_dev import SOURCE_REF, SOURCE_URL, storage_url, validate_db_url

CATALOG = """select json_build_object(
 'buckets',(select coalesce(json_agg(b order by id),'[]') from storage.buckets b),
 'objects',(select coalesce(json_agg(o order by id),'[]') from
   (select id,bucket_id,name,version,updated_at,owner_id,metadata,user_metadata from storage.objects) o))"""
INFO = """select json_build_object(
 'time',transaction_timestamp(),'version',current_setting('server_version_num'),
 'schemas',(select json_agg(nspname order by nspname) from pg_namespace where
   nspname !~ '^pg_' and nspname not in ('information_schema','extensions','graphql','graphql_public',
   'net','vault','pgbouncer','pgsodium','pgsodium_masks','supabase_functions','cron')),
 'extensions',(select json_agg(x) from (select extname,extversion from pg_extension) x),
 'roles',(select json_agg(r) from pg_roles r where rolname !~ '^pg_'),
 'memberships',(select json_agg(x) from (select pg_get_userbyid(roleid) granted_role,
    pg_get_userbyid(member) member,admin_option,inherit_option,set_option from pg_auth_members) x),
 'publications',(select json_agg(p) from pg_publication p),
 'published_tables',(select json_agg(t) from pg_publication_tables t),
 'vault_count',(select count(*) from vault.secrets),
 'users',(select count(*) from auth.users),'identities',(select count(*) from auth.identities),
 'migrations',(select count(*) from supabase_migrations.schema_migrations))"""


def pg_env():
    raw = os.environ["DATABASE_URL"]
    validate_db_url(raw, SOURCE_REF)
    u = urlsplit(raw)
    require(u.path in ("", "/", "/postgres") and u.port in (None, 5432)
            and u.password and u.username and re.fullmatch(r"[a-z0-9.-]+", u.hostname), "USE_SESSION_PORT_5432")
    return dict(PATH=os.environ["PATH"], PGHOST=u.hostname, PGPORT="5432", PGDATABASE="postgres",
                PGUSER=unquote(u.username), PGPASSWORD=unquote(u.password), PGSSLMODE="require",
                PGCONNECT_TIMEOUT="20", PGCLIENTENCODING="UTF8",
                PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=300000 -c lock_timeout=10000")


def sql(env, statement):
    return json.loads(sp.run(["psql","-XAtqw","-v","ON_ERROR_STOP=1","-c",statement],
                             env=env, capture_output=True, timeout=180, check=True).stdout)


def snapshot(env):
    # A session pooler keeps this read-only transaction open while pg_dump imports its snapshot.
    with sp.Popen(["psql","-XAtqw","-v","ON_ERROR_STOP=1"], env=env, stdin=sp.PIPE,
                  stdout=sp.PIPE, stderr=sp.DEVNULL) as p:
        def ask(statement):
            p.stdin.write((statement + ";\n").encode())
            p.stdin.flush()
            line = p.stdout.readline()
            require(line, "PG_CONNECT_OR_CATALOG_QUERY")
            return json.loads(line)
        try:
            sid = ask("begin isolation level repeatable read read only; select to_json(pg_export_snapshot())")
            info = ask(INFO + "::jsonb")
            catalog = ask(CATALOG + "::jsonb")
            require(int(info["version"]) // 10000 == 17, "CHECK_POSTGRES_VERSION")
            require(info["vault_count"] == 0, "VAULT_REQUIRES_SEPARATE_RECOVERY")
            require({"public","private","auth","storage","supabase_migrations"} <= set(info["schemas"]), "MISSING_SCHEMA")
            args = ["pg_dump","-w","-Fc","--snapshot=" + sid,"--lock-wait-timeout=10000"]
            for name in info["schemas"]:
                require(re.fullmatch("[a-z_][a-z0-9_]*", name), "REVIEW_SCHEMA")
                args.append("--schema=" + name)
            result = sp.run(args, env=env, capture_output=True, timeout=600)
            if result.returncode:
                for marker, code in ((b"permission denied","PG_DUMP_PERMISSION"),
                                     (b"snapshot","PG_DUMP_SNAPSHOT"),
                                     (b"row-level security","PG_DUMP_RLS"),
                                     (b"timeout","PG_DUMP_TIMEOUT")):
                    if marker in result.stderr:
                        raise RuntimeError(code)
                raise RuntimeError("PG_DUMP_FAILED")
            dump = result.stdout
            toc = sp.run(["pg_restore","--list"], input=dump, env=env,
                         capture_output=True, check=True, timeout=60).stdout
            # Read every compressed data block without writing SQL to disk or executing it.
            sp.run(["pg_restore","--file=/dev/null"],input=dump,env=env,
                   capture_output=True,check=True,timeout=300)
            for table in (b"auth users", b"auth identities", b"storage objects", b"supabase_migrations schema_migrations"):
                require(b"TABLE DATA " + table + b" " in toc, "INCOMPLETE_DUMP")
            return info, catalog, dump, toc
        finally:
            p.stdin.close()
            p.wait(timeout=15)


def download(row):
    path = row["name"]
    require(all(part not in (".","..") for part in path.split("/")), "UNSAFE_PATH")
    key = os.environ["STORAGE_KEY"]
    headers = {"apikey":key, "Cache-Control":"no-cache"}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = "Bearer " + key
    endpoint = storage_url(SOURCE_URL, row["bucket_id"], path, "authenticated")
    data, h = request(endpoint, headers=headers)
    require(len(data) == int(row["metadata"]["size"]), "OBJECT_SIZE")
    expected = row["metadata"].get("eTag")
    if expected and h.get("ETag"):
        require(expected.strip('"') == h["ETag"].strip('"'), "OBJECT_CHANGED")
    return data


def deployed_files(token):
    """Optional management-plane export. Only GET the fixed LIVE project."""
    base = "https://api.supabase.com/v1/projects/" + SOURCE_REF
    headers = {"Authorization": "Bearer " + token}

    def get(path):
        return request(base + path, headers=headers)

    files = {}
    missing = []

    def note(category, exc):
        # Only static categories and status codes may reach the public job summary.
        code = str(exc) if type(exc) is RuntimeError and re.fullmatch(r"HTTP_[1-5][0-9]{2}|NETWORK|FUNCTION_(BODY|CHANGED|NAME)", str(exc)) else "UNAVAILABLE"
        print("Management coverage:", category, code, flush=True)
        if category not in missing:
            missing.append(category)

    try:
        raw, _ = get("/functions")
        functions = json.loads(raw)
        files["management/functions.json"] = raw
        for function in functions:
            slug = function["slug"]
            require(re.fullmatch("[A-Za-z0-9_-]+", slug), "FUNCTION_NAME")
            try:
                data, h = get("/functions/" + slug + "/body")
                require(data and not h.get("Content-Type","").startswith("text/html"), "FUNCTION_BODY")
                files["management/functions/" + slug + ".bundle"] = data
            except Exception as exc:
                note("function bodies", exc)
        after = json.loads(get("/functions")[0])
        versions = lambda items: sorted((f["slug"],f["version"]) for f in items)
        require(versions(functions)==versions(after), "FUNCTION_CHANGED")
    except Exception as exc:
        note("functions", exc)
    for path in ("config/auth","config/storage","config/realtime","secrets"):
        try:
            data = json.loads(get("/"+path)[0])
            if path=="secrets":
                data = [s["name"] for s in data]
            files["management/"+path+".json"] = json.dumps(data).encode()
        except Exception as exc:
            note(path, exc)
    return files, missing
