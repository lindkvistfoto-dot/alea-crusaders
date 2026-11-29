"""Run from the repository root with Playwright and Chromium. No real session is used."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from os import environ
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
HEAD = "a" * 40
PREVIEW = "https://abc01234.alea-crusaders.pages.dev/"

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

@contextmanager
def serve():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/olympia-v2/"
    finally:
        server.shutdown()
        server.server_close()
        thread.join()

def trial(browser, url, width, height, preview_ok):
    page = browser.new_page(viewport={"width": width, "height": height})
    errors = []
    actions = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""localStorage.setItem('alea:dev:alea_supabase_session_dev',JSON.stringify({
      access_token:'fixture.'+btoa(JSON.stringify({iss:'https://wkiuyklzzroavclnsxna.supabase.co/auth/v1',exp:Date.now()/1000+300}))+'.fixture'
    }))""")
    pr = {"number": 41, "title": "Verifiera kandidat", "head": {"sha": HEAD}, "base": {"ref": "development"}, "state": "open"}
    parent = {**pr, "number": 40, "state": "closed", "merged_at": "2026-11-20T12:00:00Z", "merge_commit_sha": HEAD,
              "liveCandidateActive": True, "title": "DEV-merge och LIVE-kandidat"}
    def route(request):
        if request.request.url.startswith("http://127.0.0.1:"):
            return request.continue_()
        if "/functions/v1/olympia-control" not in request.request.url:
            return request.abort()
        action = request.request.post_data_json["action"]
        actions.append(action)
        result = {"ok": True}
        if action == "pull_request_list":
            result.update(pullRequests=[pr], historicalCandidates=[{"number": 42, "title": "Äldre bas", "body": ""}])
        elif action == "pull_request_candidate_parents":
            result["pullRequests"] = [parent]
        elif action == "pull_request_status":
            result.update(pullRequest={"state": "open", "draft": False, "baseRef": "development", "headSha": HEAD, "mergeable": True, "mergeableState": "clean"},
                          previewUrl=PREVIEW if preview_ok else None, statuses=[], statusSha=HEAD, checkRunsTotalCount=4,
                          checkRuns=[{"name": n, "app": {"id": 85455 if n == "Cloudflare Pages" else 15368}, "head_sha": HEAD,
                                      "status": "completed", "conclusion": "success"} for n in ["check","preview","guard","Cloudflare Pages"]])
        elif action == "auto_candidate_diagnostics":
            result.update(testedDevSha=HEAD, issue={"number": 42}, candidate={"ready": preview_ok, "readinessVersion": 3,
                          "releasePr": 43, "releasePrSha": HEAD, "candidateTreeSha": HEAD, "releaseUrl": "https://github.com/example/pull/43",
                          "previewUrl": PREVIEW if preview_ok else None, "blocked": not preview_ok, "message": "Preview saknas"})
        elif action == "decision":
            assert request.request.post_data_json["decision"] == "final_approval"
            assert request.request.headers.get("authorization","").startswith("Bearer fixture.")
            result.update(mergeSha=HEAD)
        elif action == "publication_status":
            result["environments"] = {k: {"sha": HEAD, "publishedSha": HEAD, "version": "0.35.239"} for k in ("development", "main")}
        elif action not in {"idea_list","session_check","system_alert_list"}:
            errors.append("Unexpected operation "+action)
        request.fulfill(json=result,headers={"Access-Control-Allow-Origin":"*"})
    page.route("**/*", route)
    try:
        page.goto(url)
        button = page.locator("[data-dev-approve]")
        button.wait_for(state="attached")
        page.locator("[data-pr='41'] > summary").click()
        assert button.is_enabled() is preview_ok, (width, height, preview_ok)
        if preview_ok:
            page.once("dialog", lambda dialog: dialog.dismiss())
            button.click()
        live = page.locator("[data-pr='40']")
        live.locator("summary").first.click()
        if preview_ok:
            live.locator(".candidate-details > summary").click()
            approve = live.get_by_role("button", name="Godkänn LIVE", exact=True)
            assert approve.is_enabled()
            page.once("dialog", lambda dialog: dialog.accept())
            with page.expect_response(lambda response: response.request.method == "POST" and
                                      response.request.post_data_json.get("decision") == "final_approval"):
                approve.click()
            assert actions.count("decision") == 1
        else:
            assert live.get_by_role("button", name="Godkänn LIVE").count() == 0
        page.locator("#deployment-status > summary").click()
        page.get_by_text("LIVE · GitHub Pages",exact=False).wait_for()
        page.locator("#old-releases > summary").click()
        assert page.get_by_text("#42 Äldre bas").is_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
        assert not errors, errors
        assert "approve_and_merge_dev" not in actions
    finally:
        page.close()

if __name__ == "__main__":
    with serve() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=environ.get("CHROMIUM_BIN"))
        for viewport in [(390,844),(844,390),(1440,900)]:
            for ready in [False, True]:
                trial(browser,url,*viewport,ready)
                print(viewport,"godkännbar" if ready else "blockerad","OK",flush=True)
        browser.close()
