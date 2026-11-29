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
    history_reads = []
    archive_checks = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""localStorage.setItem('alea:dev:alea_supabase_session_dev',JSON.stringify({
      access_token:'fixture.'+btoa(JSON.stringify({iss:'https://wkiuyklzzroavclnsxna.supabase.co/auth/v1',exp:Date.now()/1000+300}))+'.fixture'
    }))""")
    pr = {"number": 41, "title": "Verifiera kandidat", "head": {"sha": HEAD}, "base": {"ref": "development"}, "state": "open"}
    parent = {**pr, "number": 40, "state": "closed", "merged_at": "2026-11-20T12:00:00Z", "merge_commit_sha": HEAD,
              "liveCandidateActive": True, "title": "DEV-merge och LIVE-kandidat"}
    review = {"number": 988, "title": "Troférummets migration", "draft": True, "state": "open", "base": {"ref": "main"},
              "head": {"sha": HEAD, "ref": "review/trophy-live-migration", "repo": {"full_name": "lindkvistfoto-dot/alea-crusaders"}},
              "body": "Underlag för Zeus granskning av databassteget till OLYMPIA PR-987."}
    old_search = []
    def route(request):
        if request.request.url.startswith("http://127.0.0.1:"):
            return request.continue_()
        if "/functions/v1/olympia-control" not in request.request.url:
            return request.abort()
        action = request.request.post_data_json["action"]
        actions.append(action)
        result = {"ok": True}
        if action == "pull_request_list":
            result.update(pullRequests=[pr, review], historicalCandidates=[{"number": 930, "title": "Äldre bas", "body": "- Source DEV PRs: #927"},
                                      {"number": 943, "title":"Äldre Kartakademin", "body":"- Source DEV PRs: #940"}])
        elif action == "pull_request_candidate_parents":
            result["pullRequests"] = [parent, {**parent,"number":799,"title":"ARCANE Spelmöte"}, {**parent,"number":972,"title":"Objektfabriken"},
                                      {**parent,"number":940,"title":"Kartakademin","hasBaseDependencies":True}]
        elif action == "pull_request_history":
            query = request.request.post_data_json["query"]
            if query == "":
                old_search.append(request)
                return
            if query == "987":
                return request.fulfill(json={"ok": True, "pullRequests": [{**parent, "number": 987, "title": "Troférummet"}]},
                                       headers={"Access-Control-Allow-Origin":"*"})
            assert query == "927"
            history_reads.append(request)
            if len(history_reads) == 1:
                return
            result["pullRequests"] = [{**parent, "number": 927, "merge_commit_sha": "b" * 40}]
        elif action == "pull_request_status":
            result.update(pullRequest={"state": "open", "draft": False, "baseRef": "development", "headSha": HEAD, "mergeable": True, "mergeableState": "clean"},
                          previewUrl=PREVIEW if preview_ok else None, statuses=[], statusSha=HEAD, checkRunsTotalCount=4,
                          checkRuns=[{"name": n, "app": {"id": 85455 if n == "Cloudflare Pages" else 15368}, "head_sha": HEAD,
                                      "status": "completed", "conclusion": "success"} for n in ["check","preview","guard","Cloudflare Pages"]])
        elif action == "prepare_merged_dev_candidate":
            assert request.request.post_data_json["pullRequestNumber"] == 987
            return request.fulfill(status=409,json={"ok":False,"message":"Granska aktuell DEV-version av bildens köfil."},
                                   headers={"Access-Control-Allow-Origin":"*"})
        elif action == "auto_candidate_diagnostics" and request.request.post_data_json["pullRequestNumber"] == 799:
            result["candidate"] = {"ready":False,"published":True,"stage":"published","releasePr":850,
                                   "liveMergeSha":"c"*40,"publishedSha":"d"*40}
        elif action == "auto_candidate_diagnostics" and request.request.post_data_json["pullRequestNumber"] in (940,972):
            result.update(issue={"number":998},candidate={"ready":False,"blocked":True,"stage":"blocked","reasonCode":"LIVE_BASE_DEPENDENCIES_MISSING",
                          "message":"Objektbiblioteket: förbered en gemensam kandidat med grundfunktionen."})
        elif action == "auto_candidate_diagnostics" and request.request.post_data_json["pullRequestNumber"] == 927:
            assert request.request.post_data_json["testedDevSha"] == "b" * 40
            archive_checks.append(request)
            if len(archive_checks) == 1:
                return request.abort("failed")
            result.update(testedDevSha="c" * 40, issue={"number": 929}, candidate={
                "ready": False, "blocked": True, "releasePr": 930, "stage": "stale",
                "reasonCode": "LIVE_BASELINE_CHANGED", "message": "LIVE har ändrats sedan kandidaten skapades."})
        elif action == "auto_candidate_diagnostics":
            result.update(testedDevSha=HEAD, issue={"number": 42}, candidate={"ready": preview_ok, "readinessVersion": 3,
                          "releasePr": 43, "releasePrSha": HEAD, "candidateTreeSha": HEAD, "releaseUrl": "https://github.com/example/pull/43",
                          "previewUrl": PREVIEW, "blocked": not preview_ok, "reasonCode": None if preview_ok else "LIVE_BASE_PROTECTION_UNVERIFIED",
                          "message": "Grenskydd för main krävs"})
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
            live.locator(".candidate-details > summary").click()
            preview = live.get_by_role("link", name="Förhandsvisa LIVE-kandidat #43")
            assert preview.is_visible() and preview.get_attribute("href") == PREVIEW
            assert live.get_by_role("button", name="Godkänn LIVE").count() == 0
        published = page.locator("#cards > [data-pr='799']")
        published.get_by_text("Publicerad", exact=True).wait_for()
        assert published.locator(".progress .done").count() == 5
        published.locator("summary").first.click()
        assert published.locator(".pr-safety-note").is_hidden()
        assert published.get_by_role("button",name="Godkänn LIVE").count() == 0
        page.locator("#cards > [data-pr='940']").get_by_text("Blockerad", exact=True).wait_for()
        blocked = page.locator("#cards > [data-pr='972']")
        blocked.locator("summary").first.click()
        blocked.get_by_text("Objektbiblioteket:",exact=False).first.wait_for()
        assert blocked.locator("[data-live-stage='test'].blocked").count() == 1
        assert blocked.get_by_role("button",name="Återuppta blockerad LIVE-kandidat").count() == 0
        review_card = page.locator("#cards > [data-pr='988']")
        assert review_card.get_by_text("Utkast · databasgranskning").is_visible()
        assert review_card.get_by_role("link", name="Granska migrationsunderlag").get_attribute("href").endswith("/pull/988/files")
        assert review_card.get_by_role("button", name="Godkänn LIVE").count() == 0
        page.locator("#merged-history > summary").click()
        page.wait_for_function("document.getElementById('history-more').disabled")
        with page.expect_response(lambda response: response.request.method == "POST" and
                                  response.request.post_data_json.get("query") == "987"):
            review_card.get_by_role("button", name="Visa DEV-ärende #987").click()
        assert page.locator('#history-query').input_value() == "987"
        row = page.locator('#merged-items [data-prepare-live="987"]')
        row.wait_for()
        assert len(old_search) == 1
        with page.expect_response(lambda response: response.request.method == "POST" and
                                  response.request.post_data_json.get("query") == ""):
            old_search[0].fulfill(json={"ok": True, "pullRequests": []},headers={"Access-Control-Allow-Origin":"*"})
        assert row.is_visible()
        assert "prepare_merged_dev_candidate" not in actions
        page.once("dialog", lambda dialog: dialog.accept())
        row.click()
        page.locator("#merged-items [data-preparation-status]").get_by_text("Granska aktuell DEV-version",exact=False).wait_for()
        assert row.is_enabled()
        assert actions.count("prepare_merged_dev_candidate") == 1
        page.locator("#deployment-status > summary").click()
        page.get_by_text("LIVE · GitHub Pages",exact=False).wait_for()
        page.locator("#old-releases > summary").click()
        assert page.get_by_text("#930 Äldre bas").is_visible()
        archive = page.locator("#old-releases")
        previous_lists = actions.count("pull_request_candidate_parents")
        archive.get_by_role("button", name="Granska senaste beslut för DEV #927").click()
        archive.get_by_text("Hämtar DEV #927…", exact=True).wait_for()
        page.wait_for_function("document.querySelector('#old-releases button').disabled")
        assert len(history_reads) == 1
        history_reads[0].abort("failed")
        retry = archive.get_by_role("button", name="Försök igen för DEV #927")
        retry.wait_for()
        assert "Anslutningen avbröts" in archive.inner_text()
        retry.click()
        retry.wait_for()
        assert len(archive_checks) == 1
        retry.click()
        rebuild = archive.get_by_role("button", name="Skapa ny LIVE-kandidat från aktuell LIVE")
        rebuild.wait_for()
        assert rebuild.is_enabled() and archive.get_by_text("Inaktuell", exact=True).is_visible()
        assert archive.locator("[data-pr='927']").count() == 1
        assert archive.get_by_role("button", name="Godkänn LIVE", exact=True).count() == 0
        assert len(archive_checks) == 2 and actions.count("pull_request_candidate_parents") == previous_lists
        assert "resume_stale_candidate" not in actions
        assert actions.count("decision") == int(preview_ok)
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
