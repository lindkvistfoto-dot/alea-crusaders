"""Owner-only operator for the six fixed #1153 SQL files. Candidate code never runs."""
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from urllib.parse import unquote, urlparse
from urllib.request import Request, urlopen

OWNER = "lindkvistfoto-dot"
REPO = f"{OWNER}/alea-crusaders"
PROJECT = "wbmosmkirsitkonejzpg"
ACCOUNT_VERSION = "20261207001500"
# Verified #1122 apply job 147025414338 logged the exact SQL apply; use its completion time.
ACCOUNT_APPLY_RUN = "47932797778"
ACCOUNT_APPLIED_BEFORE = "2026-12-07T22:20:21Z"
BACKUP_MAX_AGE = timedelta(hours=2)
BACKUP_PATH = ".github/workflows/alea-backup.yml"
BACKUP_TREE = {
    BACKUP_PATH: "0acac4542aa66d37d60648edfcd69293b66e0d2b",
    "scripts/alea_backup/backup.py": "7e6474325a259106d75b6ce38acc807650d68ffd",
    "scripts/alea_backup/config.json": "bd0a37ddb32d74fb764fecd74b27bc0757ad3477",
    "scripts/alea_backup/drive.py": "d46908d58273e460521404628c73bb06daeb501c",
    "scripts/alea_backup/requirements.txt": "fdf6e847f99f909036613bb522b20dfa9e2eb344",
    "scripts/alea_backup/source.py": "9f18777b41b0b0d3a6ad8bdb403bb6f077b7bba8",
}
MIGRATIONS = {
    "20261206110800_campaign_presentation.sql": "08353a5c8b2fd65b9390a4add86463dd3e778cd9264c8c11ecfef92226ddbc56",
    "20261206212500_create_campaign_from_admin.sql": "3bfd1054220f286a788a7b4392d0e946ce3aa71b06e48ecaedce090705c75258",
    "20261206213500_campaign_scene_event_scope.sql": "1c8238f002f0127ede7de2a977774e540409201bc22774bf0f975cbad1cc6320",
    "20261206223000_campaign_admin_archive.sql": "463d3b428e2ae2c9ef7607444f13a4adfcdb5429e7f426542e1795e9648e4633",
    "20261207001000_campaign_place_actor_scope.sql": "a97c98054300f0098d4cc692af6f1543f590265465be69e2d6aab17af170de49",
    "20261207193100_campaign_suite_publish_gate.sql": "a26d3e22af840265cd20043c8968ce33468792afa6c9ce07ca208156ef6ae13d",
}
BLOCK = "DO $$ BEGIN RAISE EXCEPTION 'Only the six ALEA campaign suite migrations are authorized'; END $$;\n"
FULL_SHA = re.compile(r"[0-9a-f]{40}\Z")
RUN_ID = re.compile(r"[1-9][0-9]{0,14}\Z")

class Stop(Exception):
    """Fixed, non-sensitive failure text safe for workflow logs."""

def require(flag, message):
    if not flag:
        raise Stop(message)

def approved_target(value):
    try:
        parts = urlparse(value)
        host = parts.hostname or ""
        role = unquote(parts.username or "")
        return (
            parts.scheme in {"postgres", "postgresql"} and parts.path == "/postgres"
            and not parts.fragment and parts.query in {"", "sslmode=require"}
            and ((host == f"db.{PROJECT}.supabase.co" and role == "postgres" and parts.port in {None, 5432})
                 or (host.endswith(".pooler.supabase.com") and role == f"postgres.{PROJECT}"
                     and parts.port in {None, 5432, 6543}))
        )
    except ValueError:
        return False

def run_internal(command, cwd):
    env = {k: v for k, v in os.environ.items() if k not in {"GH_TOKEN", "LIVE_DATABASE_URL"}}
    env["PGSSLMODE"] = "require"
    return subprocess.run(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=360, check=False)

def git(root, *args):
    result = run_internal(["git", *args], root)
    require(result.returncode == 0, "Pinned Git history or blob unavailable.")
    return result.stdout.strip()

def api(path):
    # All callers construct fixed API routes or validate numeric IDs first.
    request = Request(f"https://api.github.com/repos/{REPO}/{path}", headers={
        "Authorization": "Bearer " + os.environ["GH_TOKEN"],
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    })
    with urlopen(request, timeout=20) as response:
        return json.load(response)

def stamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))

def pinned_backup(root, sha, main):
    git(root, "merge-base", "--is-ancestor", sha, main)
    return all(git(root, "rev-parse", f"{sha}:{name}") == digest
               for name, digest in BACKUP_TREE.items())

def verify_backup(run_id, main, root, now):
    require(RUN_ID.fullmatch(run_id), "Supply the numeric manual backup run ID.")
    require(ACCOUNT_APPLY_RUN and ACCOUNT_APPLIED_BEFORE,
            "Verified #1122 applied-run reference is not configured.")
    run = api(f"actions/runs/{run_id}")
    sha = run.get("head_sha", "")
    require(
        str(run.get("id")) == run_id and run.get("name") == "ALEA BACKUP"
        and run.get("path") == BACKUP_PATH and run.get("event") == "workflow_dispatch"
        and run.get("head_branch") == "main" and run.get("run_attempt") == 1
        and (run.get("head_repository") or {}).get("full_name") == REPO
        and (run.get("actor") or {}).get("login") == OWNER
        and (run.get("triggering_actor") or {}).get("login") == OWNER
        and run.get("status") == "completed" and run.get("conclusion") == "success"
        and FULL_SHA.fullmatch(sha) and pinned_backup(root, sha, main),
        "Backup is not a trusted successful first owner dispatch on main.",
    )
    started = stamp(run["run_started_at"])
    require(stamp(ACCOUNT_APPLIED_BEFORE) < started <= now <= started + BACKUP_MAX_AGE,
            "Backup did not start after #1122 apply or is not fresh.")
    response = api(f"actions/runs/{run_id}/attempts/1/jobs?per_page=100")
    jobs = response.get("jobs", [])
    require(response.get("total_count") == 1 and len(jobs) == 1, "Backup job evidence not found.")
    job = jobs[0]
    require(
        job.get("name") == "backup" and job.get("status") == "completed"
        and job.get("conclusion") == "success" and str(job.get("run_id")) == run_id
        and job.get("head_sha") == sha and started <= stamp(job["completed_at"]) <= now,
        "Expected successful backup job not found.",
    )
    # In the pinned workflow check/test-alert never produce the verified step.
    for title in ("Verify access or save encrypted recovery point", "Verified recovery point"):
        steps = [s for s in job.get("steps", []) if s.get("name") == title]
        require(len(steps) == 1 and steps[0].get("status") == "completed"
                and steps[0].get("conclusion") == "success",
                "No separately verified extra recovery point.")
    return run_id

def plan_matches(output):
    plain = re.sub(r"\x1b\[[0-9;]*m", "", output).splitlines()
    files = [line.strip()[1:].strip() for line in plain if line.strip().startswith("•")]
    return (plain.count("Would push these migrations:") == 1
            and files == list(MIGRATIONS) and plain.count("Finished supabase db push.") == 1)

def check_database(root, value, after=False):
    versions = ",".join(f"'{name[:14]}'" for name in MIGRATIONS)
    # Psql is used only for fixed, read-only pre/postconditions; only Supabase CLI can write.
    query = f"""BEGIN READ ONLY;
SELECT (EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations
                WHERE version='{ACCOUNT_VERSION}' AND name='central_admin_account_directory')
        AND to_regprocedure('public.read_admin_account_directory()') IS NOT NULL)::int,
 (SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version IN ({versions})),
 (to_regprocedure('public.read_campaign_suite_version()') IS NOT NULL)::int,
 (SELECT count(*) FROM public.campaign_combat_scenes s JOIN public.campaign_events e
   ON s.source_event_id=e.id WHERE s.campaign_id IS DISTINCT FROM e.campaign_id);
ROLLBACK;"""
    result = run_internal(["psql", "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1",
                           "-d", value, "-c", query], root)
    expected = "1|6|1|0" if after else "1|0|0|0"
    require(result.returncode == 0 and result.stdout.strip() == expected,
            "LIVE ledger, RPC or scene integrity pre/postcondition did not match.")

def main():
    root = Path.cwd()
    candidate = root / "candidate-1153"
    operation = os.environ.get("OPERATION", "")
    database = os.environ.get("LIVE_DATABASE_URL", "")
    sha = os.environ.get("CANDIDATE_SHA", "")
    backup_id = os.environ.get("BACKUP_RUN_ID", "")
    require(
        operation in {"plan", "apply"} and approved_target(database)
        and os.environ.get("GITHUB_REPOSITORY") == REPO
        and os.environ.get("GITHUB_REF") == "refs/heads/main"
        and os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch"
        and os.environ.get("GITHUB_ACTOR") == OWNER and os.environ.get("TRIGGERING_ACTOR") == OWNER,
        "Expected owner dispatch on ALEA LIVE main.",
    )
    require(FULL_SHA.fullmatch(sha) and git(candidate, "rev-parse", "HEAD") == sha,
            "Candidate SHA did not match.")
    main_sha = git(root, "rev-parse", "HEAD")
    git(candidate, "merge-base", "--is-ancestor", main_sha, sha)
    require(api("git/ref/heads/main")["object"]["sha"] == main_sha,
            "Main moved; dispatch again on the current release base.")
    if operation == "apply":
        verified_backup = verify_backup(backup_id, main_sha, root, datetime.now(timezone.utc))
        print(f"Verified recent manual extra backup run {verified_backup} after #1122 apply run {ACCOUNT_APPLY_RUN}.", flush=True)
    check_database(root, database)
    reviewed = {}
    for name, digest in MIGRATIONS.items():
        source = candidate / "supabase" / "migrations" / name
        require(source.is_file() and not source.is_symlink(),
                "Expected a regular candidate migration file.")
        body = source.read_bytes()
        require(hashlib.sha256(body).hexdigest() == digest, "Reviewed migration hash mismatch.")
        reviewed[name] = body
    with tempfile.TemporaryDirectory(prefix="alea-live-1153-") as directory:
        state = Path(directory) / "supabase"
        staged = state / "migrations"
        staged.mkdir(parents=True)
        shutil.copyfile(root / "supabase" / "config.toml", state / "config.toml")
        # Preserve historical filenames, never executable bodies, from trusted main.
        for historical in (root / "supabase" / "migrations").glob("*.sql"):
            (staged / historical.name).write_text(BLOCK, encoding="utf-8")
        for name, body in reviewed.items():
            (staged / name).write_bytes(body)
        args = ["supabase", "db", "push", "--include-all", "--db-url", database]
        plan = run_internal([*args, "--dry-run"], directory)
        require(plan.returncode == 0 and plan_matches(plan.stdout),
                "LIVE does not report exactly the six reviewed SQL files. Nothing applied.")
        print(f"Verified LIVE plan for {sha}: {', '.join(reviewed)}.", flush=True)
        if operation == "plan":
            return
        require(api("git/ref/heads/main")["object"]["sha"] == main_sha,
                "Main moved after dry-run. Nothing applied.")
        check_database(root, database)
        result = run_internal([*args, "--yes"], directory)
        applied = re.findall(r"^Applying migration ([^\r\n]+)\.\.\.$", result.stdout, re.M)
        require(result.returncode == 0 and applied == list(MIGRATIONS),
                "Apply not confirmed. Inspect LIVE migration history read-only before any retry.")
        check_database(root, database, after=True)
        print("Applied and verified exactly the six campaign suite migrations. App publication is separate.")

if __name__ == "__main__":
    try:
        main()
    except Stop as exc:
        raise SystemExit(f"Stopped: {exc}") from None
    except Exception:
        # Never echo exception arguments or command output: they can contain credentials.
        raise SystemExit("Stopped: unexpected operator error. Verify LIVE history before retrying.") from None
