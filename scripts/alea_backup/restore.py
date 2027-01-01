"""Offline recovery. Never connects to any database or Storage endpoint."""
import argparse
import getpass
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile


def check(condition):
    if not condition:
        raise ValueError("Backup integrity or format check failed")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def unpack(folder, receipt, out, decrypt):
    raw = receipt.read_bytes()
    check(receipt.name == "done-"+digest(raw)+".json")
    point = json.loads(raw)
    check(point["format"]==1)
    links = point["files"]
    name, = [n for n in links if n.startswith("point-")]

    def load(n):
        check(re.fullmatch(r"(point|blob)-[0-9a-f]{64}\.age",n))
        data = (folder/n).read_bytes()
        check(digest(data)==links[n])
        return decrypt(data)

    check(name=="point-"+links[name]+".age")
    payload = load(name)
    out.mkdir(mode=0o700,exist_ok=False)
    pending = out/"INCOMPLETE"
    pending.touch()
    with tarfile.open(fileobj=io.BytesIO(payload),mode="r:gz") as tar:
        for member in tar:
            path = out/member.name
            check(member.isfile() and not Path(member.name).is_absolute() and ".." not in path.parts
                  and ":" not in member.name and "\\" not in member.name and not path.exists())
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(tar.extractfile(member).read())
    for n,h in json.loads((out/"checksums.json").read_text()).items():
        check((out/n).resolve().is_relative_to(out.resolve()) and digest((out/n).read_bytes())==h)
    refs = json.loads((out/"references.json").read_text())
    cat = json.loads((out/"storage.json").read_text())
    check(len(refs)==len(cat["objects"]) and {name}|{v[0] for v in refs.values()}==set(links))
    objects = out/"objects"
    objects.mkdir()
    for row in cat["objects"]:
        ident = row["id"]
        check(re.fullmatch("[0-9a-f-]{36}",ident))
        n,h = refs[ident]
        check(n.startswith("blob-") and links[n]==h)
        data = load(n)
        check(len(data)>=32 and digest(data[32:])==data[:32].hex()
              and len(data)-32==int(row["metadata"]["size"]))
        with (objects/ident).open("xb") as f:
            f.write(data[32:])
    pending.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt",type=Path)
    parser.add_argument("new_private_directory",type=Path)
    parser.add_argument("--identity",type=Path,help="age key file. Omit for password mode with pyrage 1.4.")
    args = parser.parse_args()
    os.umask(0o077)
    if args.identity:
        def decrypt(data):
            return subprocess.run(["age","-d","-i",str(args.identity)],input=data,
                                  check=True,stdout=subprocess.PIPE).stdout
    else:
        import pyrage
        password = getpass.getpass("Recovery password: ")
        def decrypt(data):
            return pyrage.passphrase.decrypt(data,password)
    unpack(args.receipt.parent,args.receipt,args.new_private_directory,decrypt)
    print("Offline extraction and integrity checks passed. Database import remains separate.")


if __name__=="__main__":
    main()
