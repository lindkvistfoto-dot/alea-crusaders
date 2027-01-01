"""Maintenance runner for the single no-data outdoor ambient migration in #1176. No repository code from the candidate runs."""
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from urllib.parse import unquote, urlparse

PROJECT = "wbmosmkirsitkonejzpg"
MIGRATION = "20261208004137_live_kartakademin_outdoor_ambient.sql"
SHA256 = "f25764bc82cf2ff46d765433c8c9022237fa6aed3a46663e27fbfb9bbb656018"
BLOCK = "DO $$ BEGIN RAISE EXCEPTION 'Only the ALEA outdoor-ambient migration is authorized'; END $$;\n"


def approved_target(value):
    parsed = urlparse(value)
    identity = unquote(parsed.username or "")
    host = parsed.hostname or ""
    if parsed.scheme not in {"postgres", "postgresql"}:
        return False
    if parsed.path != "/postgres":
        return False
    return (host == f"db.{PROJECT}.supabase.co" and identity == "postgres") or (
        host.endswith(".pooler.supabase.com") and identity == f"postgres.{PROJECT}"
    )


def checked_plan(output):
    plain = re.sub(r"\x1b\[[0-9;]*m", "", output)
    return plain.splitlines().count("Would push these migrations:") == 1 and [
        line.strip()[1:].strip()
        for line in plain.splitlines() if line.strip().startswith("•")
    ] == [MIGRATION] and "Finished supabase db push." in plain.splitlines()


def run_cli(directory, url, dry):
    command = ["supabase", "db", "push", "--include-all", "--db-url", url]
    command.extend(["--dry-run"] if dry else ["--yes"])
    return subprocess.run(command, cwd=directory, text=True, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False)


def main():
    root = Path.cwd()
    candidate = root / "candidate-1176"
    url = os.environ.get("LIVE_DATABASE_URL", "")
    sha = os.environ.get("CANDIDATE_SHA", "")
    operation = os.environ.get("OPERATION", "")
    if not approved_target(url) or operation not in {"plan", "apply"}:
        raise SystemExit("Stopped: expected the LIVE database and plan/apply operation.")
    if not re.fullmatch(r"[a-f0-9]{40}", sha):
        raise SystemExit("Stopped: expected a full candidate SHA.")
    actual = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=candidate, text=True).strip()
    if actual != sha:
        raise SystemExit("Stopped: candidate SHA mismatch.")
    source = candidate / "supabase" / "migrations" / MIGRATION
    if source.is_symlink() or not source.is_file():
        raise SystemExit("Stopped: expected a regular migration file.")
    content = source.read_bytes()
    if hashlib.sha256(content).hexdigest() != SHA256:
        raise SystemExit("Stopped: migration does not match the reviewed bytes.")
    with tempfile.TemporaryDirectory(prefix="alea-live-1176-") as temp:
        state = Path(temp) / "supabase"
        staged = state / "migrations"
        staged.mkdir(parents=True)
        shutil.copyfile(root / "supabase" / "config.toml", state / "config.toml")
        # Keep names for CLI history comparison. A history race cannot execute
        # any of these migrations from this runner: their bodies only fail.
        for historical in (root / "supabase" / "migrations").glob("*.sql"):
            if historical.name != MIGRATION:
                (staged / historical.name).write_text(BLOCK, encoding="utf-8")
        (staged / MIGRATION).write_bytes(content)
        plan = run_cli(temp, url, True)
        if plan.returncode or not checked_plan(plan.stdout):
            raise SystemExit("Stopped: LIVE needs a different migration plan or is not reachable. Nothing applied.")
        print(f"Verified LIVE plan: {MIGRATION}; exact candidate: {sha}.", flush=True)
        if operation == "plan":
            return
        apply = run_cli(temp, url, False)
        if apply.returncode or f"Applying migration {MIGRATION}..." not in apply.stdout:
            raise SystemExit("Apply not confirmed. Inspect LIVE migration history read-only before any retry.")
        print(f"Applied only {MIGRATION}. Verify LIVE migration history and RPC before merging #1176.", flush=True)


if __name__ == "__main__":
    main()
