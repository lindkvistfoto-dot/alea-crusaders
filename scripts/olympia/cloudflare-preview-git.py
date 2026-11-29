"""Create an immutable Git delivery ref for Cloudflare's existing Pages project."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile


def git(*args, env=None, data=None):
    return subprocess.check_output(["git", *args], input=data, env=env).decode().strip()


def prepare(info, site):
    parent = info["sha"]
    if not re.fullmatch("[a-f0-9]{40}", parent) or git("rev-parse", parent+"^{tree}") != info["tree"]:
        raise ValueError("The package source commit or tree moved")
    if not re.fullmatch("sha256:[a-f0-9]{64}", info["digest"]) or not isinstance(info["pr"], int) or info["pr"] < 1:
        raise ValueError("Invalid package identity")
    metadata = dict(source_sha=parent, candidate_tree_sha=info["tree"], release_pr=info["pr"],
                    live_base_sha=info["base"], artifact_sha256=info["digest"].split(":")[1])
    package = dict(name="olympia-static-preview", version="1.0.0", private=True,
                   scripts={"build":"node build.mjs"})
    lock = dict(name=package["name"], version=package["version"], lockfileVersion=3,
                requires=True, packages={"":dict(name=package["name"], version=package["version"])})
    files = {name:(json.dumps(content, sort_keys=True)+"\n").encode() for name, content in
             [("candidate.json", metadata), ("package.json", package), ("package-lock.json", lock)]}
    files["build.mjs"] = Path(__file__).with_name("cloudflare-package-build.mjs").read_bytes()
    with tempfile.TemporaryDirectory() as temp:
        index = dict(os.environ, GIT_INDEX_FILE=temp+"/index")
        entries = bytearray()
        def add(name, data):
            blob = git("hash-object", "-w", "--stdin", data=data)
            entries.extend(b"100644 "+blob.encode()+b"\t"+name.encode()+b"\0")
        for name,data in files.items():
            add(name,data)
        for path in sorted(site.rglob("*")):
            if path.is_symlink():
                raise ValueError("Unexpected symbolic link in static package")
            if path.is_file() and path != site/"deployment-manifest.json":
                add("site/"+path.relative_to(site).as_posix(), path.read_bytes())
        git("update-index", "-z", "--index-info", env=index, data=entries)
        tree = git("write-tree", env=index)
    date = git("show", "-s", "--format=%aI", parent)
    identity = dict(os.environ)
    for role in ["AUTHOR", "COMMITTER"]:
        identity.update({f"GIT_{role}_NAME":"OLYMPIA preview", f"GIT_{role}_EMAIL":"preview@olympia.invalid",
                         f"GIT_{role}_DATE":date})
    commit = git("commit-tree", tree, "-p", parent, "-m", f"Preview package for #{info['pr']} at {parent}", env=identity)
    return dict(sha=commit, tree=tree, branch=f"olympia/preview/pr-{info['pr']}-{tree[:16]}")


def resolve(expected, parent):
    branch = expected["branch"]
    if not re.fullmatch(r"olympia/preview/pr-[1-9][0-9]*-[0-9a-f]{16}", branch) or not branch.endswith(expected["tree"][:16]):
        raise ValueError("Invalid delivery branch")
    ref = "refs/heads/" + branch
    if not git("ls-remote", "--heads", "origin", ref):
        return None
    git("fetch", "--quiet", "--depth=2", "origin", ref)
    sha = git("rev-parse", "FETCH_HEAD")
    if git("rev-parse", sha+"^{tree}") != expected["tree"] or git("show", "-s", "--format=%P", sha) != parent:
        raise ValueError("Existing delivery ref does not match the complete package tree and candidate parent")
    return dict(expected, sha=sha)


if __name__ == "__main__":
    info = json.loads(os.environ["INFO"])
    if sys.argv[1] == "resolve":
        found = resolve(json.loads(os.environ["EXPECTED"]), info["sha"])
        print(json.dumps(found) if found else "")
    else:
        print(json.dumps(prepare(info,Path(sys.argv[1]))))
