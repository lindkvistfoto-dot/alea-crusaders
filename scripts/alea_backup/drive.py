"""Drive v3. No credentials, server bodies, paths or account totals in public logs."""
import hashlib
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse as url
import urllib.request as http

API = "https://www.googleapis.com/drive/v3"
PIN = "6e7f376c7ede2fc2afbe2706c5c7ebe1aab8f39cf538e8f177ff54ab29942752"
FIELDS = "id,name,parents,sha256Checksum,size,createdTime,appProperties,trashed"
TAG = "alea-live-v1"


def require(ok, code):
    if not ok:
        raise RuntimeError(code)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode()


class NoRedirect(http.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(endpoint, method="GET", data=None, headers=None):
    for attempt in range(4):
        try:
            req = http.Request(endpoint, data, headers or {}, method=method)
            with http.build_opener(NoRedirect).open(req, timeout=120) as response:
                return response.read(), response.headers
        except urllib.error.HTTPError as exc:
            if method != "GET" or exc.code not in (429, 500, 502, 503, 504) or attempt == 3:
                raise RuntimeError("HTTP_" + str(exc.code)) from None
        except (OSError, TimeoutError):
            if method != "GET" or attempt == 3:
                raise RuntimeError("NETWORK") from None
        time.sleep(2 ** attempt)


class Drive:
    def __init__(self):
        self.expires = 0
        fid = os.getenv("FOLDER_ID")
        if not fid:
            query = "trashed=false and mimeType='application/vnd.google-apps.folder' and name='ALEA LIVE – krypterad backup'"
            fid = next((f["id"] for f in self.list(query) if sha(f["id"].encode()) == PIN), "")
        require(sha(fid.encode()) == PIN, "FOLDER_NOT_VISIBLE")
        self.folder = fid
        f = self.get("/files/" + fid, fields="trashed,capabilities(canAddChildren)")
        require(not f["trashed"] and f["capabilities"]["canAddChildren"], "FOLDER_READ_ONLY")

    def call(self, endpoint, method="GET", data=None, mime=None):
        if time.monotonic() >= self.expires:
            form = url.urlencode(dict(client_id=os.environ["CLIENT_ID"],
                                      client_secret=os.environ["CLIENT_SECRET"],
                                      refresh_token=os.environ["REFRESH_TOKEN"],
                                      grant_type="refresh_token")).encode()
            token = json.loads(request("https://oauth2.googleapis.com/token", "POST", form)[0])
            self.token = token["access_token"]
            self.expires = time.monotonic() + int(token["expires_in"]) - 180
        headers = {"Authorization": "Bearer " + self.token}
        if mime:
            headers["Content-Type"] = mime
        return request(endpoint, method, data, headers)

    def get(self, path, **params):
        return json.loads(self.call(API + path + "?" + url.urlencode(params))[0])

    def list(self, q):
        params = dict(q=q, pageSize=1000, fields="incompleteSearch,nextPageToken,files(" + FIELDS + ")")
        while True:
            page = self.get("/files", **params)
            require(not page.get("incompleteSearch"), "PARTIAL_LIST")
            yield from page["files"]
            if not page.get("nextPageToken"):
                return
            params["pageToken"] = page["nextPageToken"]

    def quota(self):
        q = self.get("/about", fields="storageQuota")["storageQuota"]
        return int(q["limit"]) - int(q["usage"]) if "limit" in q else None

    def inventory(self):
        files = {}
        for f in self.list("'" + self.folder + "' in parents and trashed=false"):
            if f.get("appProperties", {}).get("owner") != TAG:
                continue
            name = f["name"]
            require(name not in files and re.fullmatch(r"(blob|point|done|probe)-[0-9a-f]{64}\.(age|json|bin)", name), "AMBIGUOUS_FILE")
            require(f["sha256Checksum"] == f["appProperties"]["digest"], "DRIVE_INTEGRITY")
            files[name] = f
        return files

    def read(self, f):
        data = self.call(API + "/files/" + f["id"] + "?alt=media")[0]
        require(sha(data) == f["sha256Checksum"], "READBACK_HASH")
        return data

    def put(self, name, data):
        meta = dict(name=name, parents=[self.folder], appProperties=dict(owner=TAG, digest=sha(data)))
        endpoint = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=" + url.quote(FIELDS)
        loc = self.call(endpoint, "POST", encode(meta), "application/json")[1]["Location"]
        require(url.urlsplit(loc).scheme == "https" and url.urlsplit(loc).netloc == "www.googleapis.com", "UPLOAD_HOST")
        f = json.loads(self.call(loc, "PUT", data, "application/octet-stream")[0])
        require(f["name"] == name and f["parents"] == [self.folder] and f["sha256Checksum"] == sha(data)
                and f["appProperties"] == meta["appProperties"], "WRITE_HASH")
        return f

    def remove(self, f, probe=False):
        path = "/files/" + f["id"]
        current = self.get(path, fields=FIELDS)
        require(current["parents"] == [self.folder] and current["name"] == f["name"]
                and current["appProperties"].get("owner") == TAG and not current["trashed"]
                and current["sha256Checksum"] == f["sha256Checksum"], "DELETE_GUARD")
        if probe:
            require(f["name"].startswith("probe-"), "PROBE_ONLY")
            self.call(API + path, "DELETE")
        else:
            result = self.call(API + path, "PATCH", b'{"trashed":true}', "application/json")[0]
            require(json.loads(result)["id"] == f["id"] and self.get(path, fields="trashed")["trashed"], "TRASH_FAILED")

    def probe(self):
        data = secrets.token_bytes(64)
        f = self.put("probe-" + sha(data) + ".bin", data)
        try:
            require(self.read(f) == data, "PROBE_READ")
        finally:
            self.remove(f, probe=True)
