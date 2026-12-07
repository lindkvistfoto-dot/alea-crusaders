"""ALEA LIVE only. No plaintext export files, artifacts or sensitive exception output."""
from concurrent.futures import ThreadPoolExecutor
import datetime as dt
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tarfile
from zoneinfo import ZoneInfo

from drive import Drive, encode, require, sha
import source

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
STOCKHOLM = ZoneInfo("Europe/Stockholm")
UTC = dt.timezone.utc
DAY = dt.timedelta(days=1)
STAGE = "configuration"


def now():
    return dt.datetime.now(UTC)


def report(message):
    print(message, flush=True)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
            print(message, file=out)


def mode(request, configured, nightly):
    if request == "test-alert":
        raise RuntimeError("INTENTIONAL_ALERT_TEST")
    if request == "schedule":
        return "night" if configured and nightly else "off"
    if request == "push":
        return "extra" if configured else "check"
    require(request in ("check","extra"), "INVALID_OPERATION")
    return request


def cipher(recipient, password):
    import pyrage
    require(bool(recipient) != bool(password), "CHOOSE_ONE_KEY")
    if recipient:
        recipient = "".join(recipient.split())
        require(re.fullmatch(r"age1[a-z0-9]{50,2200}", recipient), "PUBLIC_AGE_KEY_ONLY")
        # The official binary supports both classic X25519 and age 1.4 hybrid recipients.
        def seal(data):
            return sp.run(["age", "-r", recipient], input=data, capture_output=True,
                          check=True, timeout=180, env={"PATH": os.environ["PATH"]}).stdout
        seal(b"recipient validation")
        return sha(recipient.encode()), seal
    require(32 <= len(password) <= 128 and password.isascii() and password.isprintable()
            and password == password.strip() and len(set(password)) >= 12, "USE_RANDOM_32_PLUS")
    # Separate generations on password changes without exposing a fast password verifier.
    generation = hashlib.scrypt(password.encode(), salt=b"alea-backup-generation-v1",
                                n=2**15, r=8, p=1, maxmem=128*1024**2).hex()
    return generation, lambda data: pyrage.passphrase.encrypt(data, password)


def blob_name(generation, row):
    require(row.get("version") and int(row["metadata"]["size"]) >= 0, "OBJECT_VERSION")
    return "blob-" + sha(encode([generation, row])) + ".age"


def archive(info, catalog, dump, toc, refs):
    files = {"database.dump":dump, "contents.txt":toc, "database.json":encode(info),
             "storage.json":encode(catalog), "references.json":encode(refs),
             "restore.py":(HERE/"restore.py").read_bytes(),
             "README.md":(ROOT/"docs/backup/README.md").read_bytes(),
             "revision.txt":os.environ.get("GITHUB_SHA","test").encode()}
    token = os.getenv("MANAGEMENT_TOKEN")
    deployed, missing = source.deployed_files(token) if token else ({}, ["management API"])
    files.update(deployed)
    files["management/coverage.json"] = encode({"missing_or_partial":missing})
    if missing:
        report("Ofullständig kompletterande export av " + ", ".join(missing) + ". Se management/coverage.json.")
    if token:
        report("Antal hämtade funktionspaket " + str(sum(k.endswith(".bundle") for k in deployed)))
    if not missing:
        report("Driftsatta funktionspaket och tillgängliga projektinställningar hämtades. Externa hemligheter behöver egen förvaring.")
    for p in [ROOT/"supabase/config.toml", *(ROOT/"supabase/functions").rglob("*")]:
        if p.is_file() and not p.is_symlink() and not p.name.startswith("."):
            files[str(p.relative_to(ROOT))] = p.read_bytes()
    files["checksums.json"] = encode({k:sha(v) for k,v in files.items()})
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz") as tar:
        for name, data in files.items():
            entry = tarfile.TarInfo(name)
            entry.size, entry.mode = len(data), 0o600
            tar.addfile(entry,io.BytesIO(data))
    return out.getvalue()


def history(drive, files):
    points = {}
    for name, f in files.items():
        if not name.startswith("done-"):
            continue
        raw = drive.read(f)
        require(name == "done-" + sha(raw) + ".json", "RECEIPT_HASH")
        point = json.loads(raw)
        require(point["format"] == 1 and point["kind"] in ("night","extra"), "RECEIPT_FORMAT")
        when = dt.datetime.fromisoformat(point["time"])
        require(when.tzinfo and when <= now()+dt.timedelta(minutes=5), "RECEIPT_TIME")
        refs = point["files"]
        require(sum(n.startswith("point-") for n in refs)==1, "POINT_COUNT")
        for n, digest in refs.items():
            require(n.startswith(("point-","blob-")) and n in files
                    and files[n]["sha256Checksum"] == digest, "MISSING_OR_CHANGED_BACKUP_FILE")
        points[name] = (when,point)
    return points


def prune(drive, files, points, latest, clock):
    # Remove expired receipts first. Any interruption leaves every visible receipt usable.
    require(latest in points, "NO_NEW_POINT")
    keep = {latest} | {n for n,(t,_) in points.items() if t >= clock-30*DAY}
    referenced = set().union(*(points[n][1]["files"] for n in keep))
    for name in sorted(set(points)-keep):
        drive.remove(files[name])
    for name,f in files.items():
        if name.startswith(("point-","blob-")) and name not in referenced:
            created = dt.datetime.fromisoformat(f["createdTime"].replace("Z","+00:00"))
            if created < clock-30*DAY:
                drive.remove(f)


def received():
    # Runner traffic is an estimate, never the organization's billable egress.
    try:
        return sum(int(p.read_text()) for p in Path("/sys/class/net").glob("*/statistics/rx_bytes")
                   if p.parents[1].name != "lo")
    except (OSError, ValueError):
        return 0


def save(drive, env, operation, generation, encrypt, allow_prune):
    global STAGE
    STAGE = "Drive inventory"
    files = drive.inventory()
    points = history(drive, files)
    local = now().astimezone(STOCKHOLM)
    if operation == "night":
        require(local.hour >= 4, "BEFORE_LOCAL_TARGET")
        for when,p in points.values():
            t = when.astimezone(STOCKHOLM)
            if t.date()==local.date() and t.hour>=4 and p["generation"]==generation:
                report("Dagens återställningspunkt finns och samtliga Drive-kontrollsummor stämmer.")
                return
    STAGE = "PostgreSQL snapshot"
    before = received()
    info,catalog,dump,toc = source.snapshot(env)
    after = received()
    db_rx = after-before if after > before > 0 else None
    rows = catalog["objects"]
    require(rows and catalog["buckets"], "EMPTY_LIVE_STORAGE")
    needed = sum(int(r["metadata"]["size"]) for r in rows if blob_name(generation,r) not in files)
    free = drive.quota()
    require(free is None or free > needed+len(dump)+100_000_000, "DRIVE_HEADROOM")
    require(needed <= 500_000_000, "REVIEW_EGRESS_OVER_500_MB")
    STAGE = "Storage transfer"
    refs = {}
    pending = []
    for row in rows:
        name = blob_name(generation,row)
        if name in files:
            refs[row["id"]] = [name,files[name]["sha256Checksum"]]
        else:
            pending.append((name,row))

    def transfer(item):
        name,row = item
        data = source.download(row)
        encrypted = encrypt(bytes.fromhex(sha(data))+data)
        return row["id"], [name,drive.put(name,encrypted)["sha256Checksum"]]

    # Bound both memory and requests after a failure. Password mode uses a memory-hard KDF.
    workers = 1 if os.getenv("PASSPHRASE") else 4
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i in range(0,len(pending),workers):
            refs.update(pool.map(transfer,pending[i:i+workers]))
            if i%100 == 0:
                print("Storage",min(i+workers,len(pending)),"/",len(pending),flush=True)
    require(len(refs)==len(rows), "DUPLICATE_OBJECT")
    STAGE = "Storage consistency"
    before = received()
    require(source.sql(env,source.CATALOG)==catalog, "STORAGE_CHANGED_RETRY")
    after = received()
    db_rx = db_rx+after-before if db_rx and after >= before > 0 else None
    if db_rx:
        report(f"Mottaget på körmiljön under databasläsningarna, ungefär {db_rx/1e6:.2f} MB. Supabases faktiska debiteringsunderlag kan avvika.")
    report(f"Storage hämtade {len(pending)} objekt och återanvände {len(rows)-len(pending)}.")
    STAGE = "encrypted database"
    payload = encrypt(archive(info,catalog,dump,toc,refs))
    name = "point-" + sha(payload) + ".age"
    f = drive.put(name,payload)
    require(drive.read(f)==payload,"POINT_READBACK")
    links = {n:h for n,h in refs.values()}
    links[name] = sha(payload)
    STAGE = "commit recovery point"
    fresh = drive.inventory()
    require(all(n in fresh and fresh[n]["sha256Checksum"]==h for n,h in links.items()), "INCOMPLETE_POINT")
    receipt = encode(dict(format=1,kind=operation,time=info["time"],generation=generation,files=links,
                          db_rx_estimate=db_rx,storage_bytes=needed,new_objects=len(pending)))
    done = "done-" + sha(receipt) + ".json"
    require(drive.read(drive.put(done,receipt))==receipt,"COMMIT_READBACK")
    fresh = drive.inventory()
    verified = history(drive,fresh)
    require(done in verified,"COMMIT_MISSING")
    report("Krypterad återställningspunkt verifierad i Drive. Ny Storage-trafik i MB: " + str(round(needed/1e6,1)))
    if allow_prune:
        STAGE = "retention"
        prune(drive,fresh,verified,done,now())


def main():
    global STAGE
    os.umask(0o077)
    cfg = json.loads((HERE/"config.json").read_text())
    recipient = os.getenv("PUBLIC_RECIPIENT") or cfg["recipient"]
    require(not cfg["recipient"] or recipient.strip()==cfg["recipient"], "RECIPIENT_CONFLICT")
    op = sys.argv[1]
    if op=="plan":
        selected = mode(os.environ["REQUEST"],bool(recipient) or os.getenv("HAS_PASSWORD")=="true",cfg["nightly"])
        with open(os.environ["GITHUB_OUTPUT"],"a") as out:
            print("mode="+selected,file=out)
        if selected=="off":
            report("Vilande. Ingen nattkopia skapades. Kontrollera nyckel och aktivering.")
        return
    require(op in ("night","extra","check"),"INVALID_OPERATION")
    STAGE = "Google OAuth and pinned Drive folder"
    drive = Drive()
    if op=="check":
        STAGE = "Drive read/write/delete"
        drive.probe()
        free = drive.quota()
        report("Drive-provet godkänt. " + ("Kvot saknar angiven gräns." if free is None else
               "Minst 2 GB ledigt." if free>=2_000_000_000 else "Mindre än 2 GB ledigt. Kontrollera kvoten."))
        STAGE = "read-only database export"
        info,cat,dump,toc = source.snapshot(source.pg_env())
        STAGE = "private Storage sample"
        private = {b["id"] for b in cat["buckets"] if not b["public"]}
        source.download(min((r for r in cat["objects"] if r["bucket_id"] in private),key=lambda r:int(r["metadata"]["size"])))
        if os.getenv("MANAGEMENT_TOKEN"):
            print("Management credential configured. Coverage is checked during encrypted export.")
        else:
            print("::warning::No optional management export credential available.")
        report("Databasexporten kunde läsas i sin helhet. Privat läsprov godkänt. Ingen backup sparad.")
        return
    STAGE = "key"
    generation,encrypt = cipher(recipient,os.environ.get("PASSPHRASE",""))
    save(drive,source.pg_env(),op,generation,encrypt,cfg["prune"])


if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        # Never emit raw exceptions, process output, database text, file names or tokens.
        code = str(exc) if type(exc) is RuntimeError and re.fullmatch("[A-Z0-9_]{2,64}",str(exc)) else type(exc).__name__
        print("::error::ALEA backup failed at " + STAGE + " (" + code + ")")
        sys.exit(1)
