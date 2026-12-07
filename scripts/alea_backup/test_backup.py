import copy
import datetime as dt
import json
import os
from pathlib import Path
import subprocess as sp
import tempfile
import unittest
from unittest.mock import patch
import uuid

import pyrage
import backup as b
import source
import restore
from drive import sha

class FakeDrive:
    def __init__(self):
        self.files,self.data,self.removed = {},{},[]
    def inventory(self):
        return copy.deepcopy(self.files)
    def put(self,n,data):
        self.data[n]=data
        self.files[n]=dict(name=n,sha256Checksum=sha(data),createdTime=b.now().isoformat())
        return self.files[n]
    def read(self,f):
        return self.data[f["name"]]
    def remove(self,f):
        self.removed.append(f["name"])
        del self.files[f["name"]]
    def quota(self):
        return 9_000_000_000

class Tests(unittest.TestCase):
    def setUp(self):
        # A synthetic run must never emit production receipts or touch the GitHub summary.
        reporting=patch.object(b,"report")
        reporting.start()
        self.addCleanup(reporting.stop)
        management=patch.dict(os.environ, MANAGEMENT_TOKEN="")
        management.start()
        self.addCleanup(management.stop)
        self.d=FakeDrive()
        self.t=dt.datetime(2026,1,1,4,tzinfo=b.UTC)
        self.cat=dict(buckets=[dict(id="private")],objects=[dict(id=str(uuid.uuid4()),version="v1",metadata=dict(size=4))])
        self.key=pyrage.x25519.Identity.generate()
        self.g,self.enc=b.cipher(str(self.key.to_public()),"")
        self.dec=lambda x:pyrage.decrypt(x,[self.key])

    def save(self,days=0,kind="night",cat=None):
        t=self.t+days*b.DAY
        with patch.object(b,"now",return_value=t), patch.object(source,"snapshot",return_value=(
            {"time":t.isoformat()},self.cat,b"db",b"toc")),patch.object(source,"sql",return_value=cat or self.cat),patch.object(source,"download",return_value=b"data") as get:
            b.save(self.d,{},kind,self.g,self.enc,True)
            return get.call_count

    def test_shared_history_rotation_and_extra(self):
        self.assertEqual(self.save(),1)
        self.assertEqual(self.save(),0)
        self.assertEqual(self.save(kind="extra"),0)
        self.assertEqual(len(b.history(self.d,self.d.files)),2)
        self.assertEqual(self.save(29),0)
        self.assertEqual(self.save(31),0)
        self.assertEqual(len(b.history(self.d,self.d.files)),2)
        self.cat["objects"][0]["version"]="v2"
        self.assertEqual(self.save(32),1)
        self.assertEqual(self.save(63),0)
        self.assertEqual(sum(n.startswith("blob-") for n in self.d.files),1)

    def test_changed_storage_no_commit(self):
        with self.assertRaises(RuntimeError):
            self.save(cat={"changed":True})
        self.assertFalse(b.history(self.d,self.d.files))
        self.assertEqual(self.save(),0)

    def test_missing_blob_prevents_prune(self):
        self.save()
        del self.d.files[next(n for n in self.d.files if n.startswith("blob-"))]
        with self.assertRaises(RuntimeError):
            self.save(40)
        self.assertFalse(self.d.removed)

    def test_offline_restore_and_corruption(self):
        self.save()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for n,data in self.d.data.items():
                (root/n).write_bytes(data)
            done=next(root.glob("done-*"))
            restore.unpack(root,done,root/"ok",self.dec)
            self.assertEqual((root/"ok/database.dump").read_bytes(),b"db")
            self.assertEqual(next((root/"ok/objects").iterdir()).read_bytes(),b"data")
            next(root.glob("blob-*")).write_bytes(b"bad")
            with self.assertRaises(ValueError):
                restore.unpack(root,done,root/"bad",self.dec)
            self.assertTrue((root/"bad/INCOMPLETE").exists())

    def test_age_14_default_hybrid_key(self):
        key=sp.check_output(["age-keygen"],stderr=sp.DEVNULL)
        recipient=sp.check_output(["age-keygen","-y"],input=key).decode()
        self.assertTrue(recipient.startswith("age1pq1"))
        _,seal=b.cipher(recipient,"")
        fd=os.memfd_create("disposable-test-identity")
        try:
            os.write(fd,key)
            os.lseek(fd,0,0)
            plain=sp.check_output(["age","-d","-i",f"/proc/self/fd/{fd}"],
                                  input=seal(b"roundtrip"),pass_fds=[fd])
            self.assertEqual(plain,b"roundtrip")
        finally:
            os.close(fd)

    def test_password_and_wrong_key(self):
        password=uuid.uuid4().hex+uuid.uuid4().hex
        g,enc=b.cipher("",password)
        encrypted=enc(b"example")
        self.assertEqual(pyrage.passphrase.decrypt(encrypted,password),b"example")
        with self.assertRaises(Exception):
            pyrage.passphrase.decrypt(encrypted,password+"x")
        with self.assertRaises(RuntimeError):
            b.cipher("","short")
        with self.assertRaises(RuntimeError):
            b.cipher("age1",password)

    def test_schedule_and_dst(self):
        self.assertEqual(b.mode("schedule",False,True),"off")
        self.assertEqual(b.mode("push",False,True),"check")
        self.assertEqual(b.mode("push",True,True),"extra")
        self.assertEqual(b.mode("schedule",True,True),"night")
        for month,day,utc in [(3,29,2),(10,25,3)]:
            self.assertEqual(dt.datetime(2026,month,day,4,tzinfo=b.STOCKHOLM).astimezone(b.UTC).hour,utc)

    def test_management_export_is_scoped_and_reports_missing_config(self):
        def fake(endpoint,headers):
            self.assertTrue(endpoint.startswith("https://api.supabase.com/v1/projects/"+source.SOURCE_REF+"/"))
            if endpoint.endswith("/functions"):
                return b'[{"slug":"test","version":1}]',{}
            if endpoint.endswith("/body"):
                return b"bundle",{}
            if endpoint.endswith("/secrets"):
                return b'[{"name":"EXAMPLE","value":"omit"}]',{}
            if endpoint.endswith("/config/auth"):
                raise RuntimeError("denied")
            return b"{}",{}
        with patch.object(source,"request",side_effect=fake):
            files,missing=source.deployed_files("fake")
        self.assertEqual(missing,["config/auth"])
        self.assertEqual(files["management/secrets.json"],b'["EXAMPLE"]')
        self.assertEqual(files["management/functions/test.bundle"],b"bundle")

    def test_wrong_db_and_transaction_pooler(self):
        for url in ("postgres://postgres:x@db.wkiuyklzzroavclnsxna.supabase.co/postgres",
                    "postgres://postgres:x@db.wbmosmkirsitkonejzpg.supabase.co:6543/postgres"):
            with patch.dict(os.environ,DATABASE_URL=url),self.assertRaises(RuntimeError):
                source.pg_env()

    def test_quota_stops_before_write(self):
        self.d.quota=lambda:1
        with self.assertRaises(RuntimeError):
            self.save()
        self.assertFalse(self.d.files)

if __name__=="__main__":
    unittest.main()
