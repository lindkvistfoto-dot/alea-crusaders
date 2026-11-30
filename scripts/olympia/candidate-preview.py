"""Select and stage the tested static artifact for an OLYMPIA preview."""
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile


SHA = r"[a-f0-9]{40}"
REPO = "lindkvistfoto-dot/alea-crusaders"
BRANCH = re.compile(rf"olympia/(pr-[1-9]\d*|pilot-\d{{3}})/issue-([1-9]\d*)-live-({SHA})")
PREVIEW = r"https://[a-f0-9]{8}\.alea-crusaders\.pages\.dev"
CSP = ("connect-src 'self' https://wkiuyklzzroavclnsxna.supabase.co "
       "wss://wkiuyklzzroavclnsxna.supabase.co; form-action 'self'; object-src 'none'; frame-src 'self'")


def require(value, message):
    if not value:
        raise ValueError(message)
    return value


def api(path, paginate=False):
    cmd = ["gh", "api", f"repos/{REPO}/{path}"]
    if paginate:
        pages = json.loads(subprocess.check_output(cmd + ["--paginate", "--slurp"]))
        return [item for page in pages for item in page]
    return json.loads(subprocess.check_output(cmd))


def identity(pr, base):
    match = BRANCH.fullmatch(pr["head"]["ref"])
    if not (match and match[3] == base and pr["base"]["ref"] == "main" and
            pr["base"]["sha"] == base and pr["state"] == "open" and not pr["draft"] and
            pr["head"]["repo"] and pr["head"]["repo"]["full_name"] == REPO and
            pr["user"]["login"] == "olympia-dev-decision-bridge[bot]" and
            not any(label["name"].startswith("olympia:replaced-by-") for label in pr["labels"]) and
            re.fullmatch(SHA, pr["head"]["sha"]) and
            f"- Zeus decision journal: #{match[2]}" in pr["body"].splitlines()):
        return None
    return dict(pr=pr["number"], item=match[1].upper(), issue=int(match[2]), sha=pr["head"]["sha"], base=base)


def select(sha):
    require(not sha or re.fullmatch(SHA, sha), "Invalid candidate SHA")
    base = api("git/ref/heads/main")["object"]["sha"]
    prs = api("pulls?base=main&state=open&per_page=100", paginate=True)
    candidates = [target for pr in prs if (target := identity(pr, base)) and (not sha or target["sha"] == sha)]
    require(not sha or len(candidates) == 1, "No unique current candidate for this SHA")
    return candidates


def current(target):
    pr = api(f"pulls/{target['pr']}")
    base = api("git/ref/heads/main")["object"]["sha"]
    require(identity(pr, base) == target, "Candidate head, state or LIVE base changed")


def inspect(target):
    current(target)
    commit = api(f"git/commits/{target['sha']}")
    require([p["sha"] for p in commit["parents"]] == [target["base"]], "Candidate parent changed")
    tree = commit["tree"]["sha"]
    comments = api(f"issues/{target['issue']}/comments?per_page=100", paginate=True)
    bodies = [c["body"].splitlines() for c in reversed(comments) if c["user"]["login"] == "github-actions[bot]"]
    report = next((r for r in bodies if r and r[0] == "## OLYMPIA release candidate"), [])
    required = ["- Status: READY_FOR_REVIEW", f"- Release head SHA: {target['sha']}",
                f"- Candidate tree SHA: {tree}", f"- LIVE rollback baseline: {target['base']}",
                f"- Release PR: #{target['pr']} · https://github.com/{REPO}/pull/{target['pr']}"]
    require(all(line in report for line in required), "Latest candidate report does not attest this head, tree and base")
    def field(pattern):
        matches = [m[1] for line in report if (m := re.fullmatch(pattern, line))]
        require(len(matches) == 1, "Invalid journal field")
        return matches[0]
    dev = field(rf"- Verified DEV SHA: ({SHA})")
    run_id = field(rf"- Workflow run: https://github\.com/{REPO}/actions/runs/([1-9]\d*)")
    run = api(f"actions/runs/{run_id}")
    require(run["event"] == "push" and run["path"] == ".github/workflows/olympia-release-candidate.yml" and
            run["head_branch"] == f"olympia/release-requests/decision-{target['issue']}", "Wrong artifact producer")
    # A reusable preview job runs after its own producer job has succeeded. A
    # failed preview can also be recovered from that same successful producer.
    jobs = api(f"actions/runs/{run_id}/jobs?filter=latest&per_page=100")["jobs"]
    require(any(j["name"] == "candidate" and j["conclusion"] == "success" for j in jobs), "Candidate job did not succeed")
    name = f"OLYMPIA-{target['item']}-LIVE-candidate"
    artifacts = api(f"actions/runs/{run_id}/artifacts?name={name}&per_page=100")["artifacts"]
    usable = [a for a in artifacts if a["name"] == name and not a["expired"]]
    require(len(usable) == 1 and re.fullmatch("sha256:[0-9a-f]{64}", usable[0].get("digest", "")), "Missing unique artifact or archive digest")
    receipt = next((b for b in bodies if b and b[0] == "## OLYMPIA verified preview" and
                    f"- Release head SHA: {target['sha']}" in b and f"- Release PR: #{target['pr']}" in b), [])
    existing = next((m[1] for line in receipt if (m := re.fullmatch(rf"- Preview: ({PREVIEW})/?", line))), "")
    return dict(target, tree=tree, dev=dev, artifact=usable[0]["id"], digest=usable[0]["digest"], existing=existing)


class EntryPoints(HTMLParser):
    def __init__(self, root):
        super().__init__()
        self.root = root

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            reference = attrs.get("src")
        elif tag == "link" and "stylesheet" in attrs.get("rel", "").lower().split():
            reference = attrs.get("href")
        else:
            return
        url = urlsplit(reference or "")
        if not url.path or url.scheme or url.netloc:
            return
        path = (self.root / unquote(url.path).lstrip("/")).resolve()
        require(path.is_relative_to(self.root) and path.is_file(), f"Missing static entry point: {url.path}")


CSS_IMPORT = re.compile(r"""@import\s+(?:url\(\s*)?["']([^"']+)["']""", re.I)


def restore_gallery_imports(dest):
    # Vite can retain relative imports when moving the gallery CSS to assets/.
    # Serve a relative import back to the original sheet to preserve the base
    # URL used by its images, fonts and nested imports.
    gallery = dest / "features/material/arcane-gallery.css"
    known = set(CSS_IMPORT.findall(gallery.read_text())) if gallery.is_file() else set()
    for bundle in (dest / "assets").glob("index-*.css"):
        for reference in CSS_IMPORT.findall(bundle.read_text()):
            url = urlsplit(reference)
            if url.scheme or url.netloc or not url.path:
                continue
            target = (bundle.parent / unquote(url.path)).resolve()
            require(target.is_relative_to(dest.resolve()), "Invalid CSS import")
            if target.is_file():
                continue
            require(reference in known and re.fullmatch(r"\./[A-Za-z0-9_-]+\.css", url.path) and
                    (gallery.parent / target.name).is_file(), f"Missing bundled CSS dependency: {reference}")
            target.write_text(f'@import url("../features/material/{target.name}");\n')


def verify_entry_points(dest):
    index = dest / "index.html"
    require(index.is_file(), "Missing candidate entry point")
    html = index.read_text()
    if not (dest / "dev-storage-scope.js").exists():
        # LIVE Pages strips this legacy same-origin DEV shim during assembly.
        # Preview origins are isolated. Preserve the rest of the built HTML.
        html, count = re.subn(r"""<script src=["']\./dev-storage-scope\.js(?:\?[^"']*)?["']>\s*</script>""", "", html)
        if count:
            index.write_text(html)
    EntryPoints(dest.resolve()).feed(html)


def stage(info, archive, dest):
    with open(archive, "rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    require(info["digest"] == "sha256:" + digest, "Archive digest differs from GitHub")
    dest = Path(dest)
    dest.mkdir(exist_ok=False)
    with ZipFile(archive) as package:
        require(len(package.namelist()) == len(set(package.namelist())), "Duplicate archive entry")
        report = json.loads(package.read("release-candidate.json"))
        expected = dict(schema="olympia-release-candidate/v1", status="READY_FOR_REVIEW", change_id=info["item"],
                        release_pr_number=info["pr"], release_head_sha=info["sha"], tested_dev_sha=info["dev"],
                        candidate_tree_sha=info["tree"], live_base_sha=info["base"], publication="NOT_PERFORMED")
        require(all(report.get(k) == v for k, v in expected.items()), "Artifact does not match the selected candidate")
        for entry in package.infolist():
            if not entry.filename.startswith("package/") or entry.is_dir():
                continue
            parts = entry.filename.removeprefix("package/").split("/")
            require(all(p and p not in (".", "..") and "\\" not in p for p in parts) and
                    not stat.S_ISLNK(entry.external_attr >> 16), "Unsafe archive entry")
            require(parts[0] not in ("_worker.js", "_routes.json", "_redirects", "functions", ".assetsignore", ".wrangler"), "Static previews cannot use routing or server functions")
            if parts in (["_headers"], ["deployment-manifest.json"]):
                continue
            out = dest.joinpath(*parts)
            out.parent.mkdir(parents=True, exist_ok=True)
            with package.open(entry) as source, out.open("xb") as sink:
                shutil.copyfileobj(source, sink)
    restore_gallery_imports(dest)
    verify_entry_points(dest)
    (dest / "_headers").write_text(f"/*\n  Content-Security-Policy: {CSP}\n")
    (dest / "deployment-manifest.json").write_text(json.dumps(dict(
        environment="preview", branch="candidate-" + info["sha"], source_sha=info["sha"], deployment_url="")))


if __name__ == "__main__":
    command = sys.argv[1]
    if command == "select":
        print(json.dumps(select(os.environ.get("CANDIDATE_SHA", ""))))
    elif command == "inspect":
        print(json.dumps(inspect(json.loads(os.environ["TARGET"]))))
    elif command == "current":
        current(json.loads(os.environ["TARGET"]))
    elif command == "stage":
        stage(json.loads(os.environ["INFO"]), sys.argv[2], sys.argv[3])
    else:
        raise ValueError("Unknown command")
