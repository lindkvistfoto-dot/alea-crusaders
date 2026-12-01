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

DEV_SESSION = """localStorage.setItem('alea:dev:alea_supabase_session_dev',JSON.stringify({
      access_token:'fixture.'+btoa(JSON.stringify({iss:'https://wkiuyklzzroavclnsxna.supabase.co/auth/v1',exp:Date.now()/1000+300}))+'.fixture'
    }))"""

def trial(browser, url, width, height, preview_ok):
    page = browser.new_page(viewport={"width": width, "height": height})
    errors = []
    actions = []
    history_reads = []
    archive_checks = []
    alert_reads = 0
    development_sha = "b" * 40
    verified_prs = []
    delayed_status = []
    hold_next = False
    auth_outage = True
    candidate_blocked = True
    mergeability_probe = None
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(DEV_SESSION)
    pr = {"number": 41, "title": "Verifiera kandidat", "head": {"sha": HEAD}, "base": {"ref": "development"}, "state": "open"}
    parent = {**pr, "number": 40, "state": "closed", "merged_at": "2026-11-20T12:00:00Z", "merge_commit_sha": HEAD,
              "liveCandidateActive": True, "title": "DEV-merge och LIVE-kandidat"}
    review = {"number": 988, "title": "Troférummets migration", "draft": True, "state": "open", "base": {"ref": "main"},
              "head": {"sha": HEAD, "ref": "review/trophy-live-migration", "repo": {"full_name": "lindkvistfoto-dot/alea-crusaders"}},
              "body": "Underlag för Zeus granskning av databassteget till OLYMPIA PR-987. Den här PR:n är ett utkast mot main."}
    old_search = []
    def route(request):
        nonlocal alert_reads, hold_next, auth_outage
        if request.request.url.startswith("http://127.0.0.1:"):
            return request.continue_()
        if "/functions/v1/olympia-control" not in request.request.url:
            return request.abort()
        action = request.request.post_data_json["action"]
        actions.append(action)
        result = {"ok": True}
        if action == "auto_candidate_diagnostics":
            result["devEvidence"] = {"ci":"success","deployed":True}
        if action == "session_check" and auth_outage:
            auth_outage = False
            return request.fulfill(status=503, json={"ok":False,"message":"Supabase Auth är tillfälligt otillgängligt (503)."},
                                   headers={"Access-Control-Allow-Origin":"*"})
        if action == "pull_request_list":
            result.update(developmentSha=development_sha,pullRequests=[pr, review, {**pr, "number":971, "title":"Grön CI med mergekonflikt"},
                                       {**pr,"number":46,"title":"DEV-status under omräkning"}], historicalCandidates=[{"number": 930, "title": "Äldre bas", "body": "- Source DEV PRs: #927"},
                                      {"number": 943, "title":"Äldre Kartakademin", "body":"- Source DEV PRs: #940"}])
        elif action == "system_alert_list":
            alert_reads += 1
            if alert_reads == 2:
                return request.fulfill(status=503, json={"ok":False,"message":"Larmregistret svarade inte."},
                                       headers={"Access-Control-Allow-Origin":"*"})
            alerts = [{"id":"fixture","status":"active","severity":"critical"}] if alert_reads == 3 else []
            result.update(alerts=alerts, health=[])
        elif action == "pull_request_candidate_parents":
            result["pullRequests"] = [parent, {**parent,"number":799,"title":"ARCANE Spelmöte"}, {**parent,"number":972,"title":"Objektfabriken"},
                                      {**parent,"number":940,"title":"Kartakademin","hasBaseDependencies":True},
                                      {**parent,"number":999,"title":"Releasestatus"}]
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
            verified_prs.append(request.request.post_data_json["pullRequestNumber"])
            result["developmentSha"] = development_sha
            result.update(pullRequest={"state": "open", "draft": False, "baseRef": "development", "headSha": HEAD, "mergeable": True, "mergeableState": "clean"},
                          previewUrl=PREVIEW if preview_ok else None, statuses=[], statusSha=HEAD, checkRunsTotalCount=4,
                          checkRuns=[{"name": n, "app": {"id": 85455 if n == "Cloudflare Pages" else 15368}, "head_sha": HEAD,
                                      "status": "completed", "conclusion": "success"} for n in ["check","preview","guard","Cloudflare Pages"]])
            if request.request.post_data_json["pullRequestNumber"] == 971:
                result["pullRequest"].update(mergeable=False,mergeableState="dirty")
                result["previewUrl"] = None
            if request.request.post_data_json["pullRequestNumber"] == 46:
                result["pullRequest"].update(mergeable=mergeability_probe,mergeableState="blocked" if mergeability_probe else "unknown")
                result["previewUrl"] = None
            if hold_next and request.request.post_data_json["pullRequestNumber"] == 41:
                hold_next = False
                result["pullRequest"].update(mergeable=False,mergeableState="dirty")
                delayed_status.append((request,result))
                return
        elif action == "prepare_merged_dev_candidate":
            assert request.request.post_data_json["pullRequestNumber"] == 987
            return request.fulfill(status=409,json={"ok":False,"message":"Granska aktuell DEV-version av bildens köfil."},
                                   headers={"Access-Control-Allow-Origin":"*"})
        elif action == "auto_candidate_diagnostics" and request.request.post_data_json["pullRequestNumber"] == 987:
            result.update(state="not_started",locked=False,issue=None)
        elif action == "auto_candidate_diagnostics" and request.request.post_data_json["pullRequestNumber"] == 999:
            result["candidate"] = ({"ready":False,"blocked":True,"stage":"blocked",
                 "message":"Konflikt mellan DEV och LIVE i supabase/functions/olympia-control/index.ts och vite.config.js.",
                 "nextAction":"Granska filerna före ett nytt bygge.",
                 "candidateRunUrl":"https://github.com/lindkvistfoto-dot/alea-crusaders/actions/runs/46314158312"}
                 if candidate_blocked else {"ready":False,"stage":"content_present","message":"Källändringen finns i LIVE."})
        elif action == "auto_candidate_diagnostics" and request.request.post_data_json["pullRequestNumber"] == 799:
            result["candidate"] = {"ready":False,"published":True,"stage":"published","releasePr":850,
                                   "liveMergeSha":"c"*40,"publishedSha":"d"*40,"remaining":[]}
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
        page.locator("#connection-health").get_by_text("Supabase Auth svarar inte just nu.", exact=False).wait_for()
        assert actions == ["session_check"]
        # Half of the trials recover hands-free, the others use the existing manual control.
        if preview_ok:
            page.locator("#refresh").click()
        conflict = page.locator("[data-pr='971']")
        conflict.locator("summary .pill").get_by_text("Godkänd CI · mergekonflikt i DEV",exact=True).wait_for()
        assert conflict.locator(".progress .step").nth(1).get_attribute("class") == "step done"
        assert conflict.locator(".progress .step").nth(2).get_attribute("class") == "step blocked"
        assert conflict.locator("[data-dev-approve]").is_disabled()
        assert actions.count("session_check") == 2
        assert actions.count("pull_request_list") == 1
        assert actions.count("system_alert_list") == 1
        assert "decision" not in actions and "approve_and_merge_dev" not in actions
        first_button = page.locator("[data-dev-approve='41']")
        first_button.wait_for(state="attached")
        before_reads = verified_prs.count(41)
        # Switching filters reuses a fresh status only while the observed DEV ref matches.
        page.locator("#filter").select_option("41")
        page.locator("[data-pr='41'] > summary").wait_for()
        assert verified_prs.count(41) == before_reads
        development_sha = "c" * 40
        page.locator("#filter").select_option("all")
        page.wait_for_function("document.querySelector('[data-dev-approve=\"41\"]')?.dataset.developmentSha === 'c'.repeat(40)")
        assert verified_prs.count(41) == before_reads + 1
        alert_state = page.locator("#system-alert-state")
        alert_state.get_by_text("Inga aktiva larm",exact=True).wait_for()
        assert page.locator("#system-alert-indicator").is_hidden()
        for expected in ["Larmstatus kunde inte verifieras", "1 aktivt larm", "Inga aktiva larm"]:
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            page.locator("#system-alerts").get_by_text(expected,exact=False).filter(visible=True).first.wait_for()
        assert page.locator("#system-alert-indicator").is_hidden()
        undecided = page.locator("#cards > [data-pr='46']")
        undecided.locator(".pill").get_by_text("Godkänd CI · mergebarhet ej verifierad",exact=True).wait_for()
        assert undecided.locator("[data-dev-approve]").is_disabled()
        mergeability_probe = True
        failed = page.locator("#cards > [data-pr='999']")
        reason = failed.locator("summary [data-live-reason]")
        reason.get_by_text("vite.config.js",exact=False).wait_for()
        assert "Granska filerna" in reason.inner_text()
        assert failed.get_attribute("open") is None
        candidate_blocked = False
        before=actions.count("pull_request_list")
        page.locator("#refresh").click()
        conflict.locator("summary .pill").wait_for()
        assert actions.count("pull_request_list")==before+1
        undecided.locator(".pill").get_by_text("Godkänd CI · GitHub blockerar merge",exact=True).wait_for()
        assert undecided.locator("[data-dev-approve]").is_disabled()
        failed.locator("summary .pill").get_by_text("Ingen ny koddifferens",exact=True).wait_for()
        assert reason.is_hidden() and reason.text_content() == ""
        button = page.locator("[data-dev-approve='41']")
        button.wait_for(state="attached")
        page.locator("[data-pr='41'] > summary").click()
        assert button.is_enabled() is preview_ok, (width, height, preview_ok)
        if preview_ok:
            page.once("dialog", lambda dialog: dialog.dismiss())
            button.click()
            page.get_by_text("DEV-godkännande avbrutet.",exact=True).wait_for()
            development_sha = "e" * 40
            prompts=[]
            def unexpected_confirmation(dialog):
                prompts.append(dialog.message)
                dialog.dismiss()
            page.on("dialog", unexpected_confirmation)
            button.click()
            page.wait_for_function("document.querySelector('[data-dev-approve=\"41\"]')?.dataset.developmentSha === 'e'.repeat(40)")
            page.locator("#dev-decision-status").get_by_text("Development har ändrats",exact=False).wait_for()
            page.remove_listener("dialog",unexpected_confirmation)
            assert not prompts and "approve_and_merge_dev" not in actions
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
        published = page.locator("#completed-cards > [data-pr='799']")
        published.wait_for(state="attached")
        assert published.locator(".pill").text_content() == "Publicerad i LIVE", published.inner_html()
        assert published.locator(".progress .done").count() == 5
        assert page.locator("#cards > [data-pr='799']").count() == 0
        assert published.locator(".pr-safety-note").is_hidden()
        assert published.get_by_role("button",name="Godkänn LIVE").count() == 0
        page.locator("#cards > [data-pr='940']").get_by_text("Blockerad", exact=True).wait_for()
        blocked = page.locator("#cards > [data-pr='972']")
        blocked.locator("summary [data-live-reason]").get_by_text("Objektbiblioteket:",exact=False).wait_for()
        assert blocked.get_attribute("open") is None
        blocked.locator("summary").first.click()
        blocked.locator(".pr-body").get_by_text("Objektbiblioteket:",exact=False).first.wait_for()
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
        page.locator('#merged-items [data-inspect-history="987"]').click()
        row = page.locator('#merged-items [data-prepare-live="987"]')
        row.wait_for(state="attached")
        details = page.locator('#merged-items .candidate-details')
        if details.count():
            details.locator("summary").click()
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
        if preview_ok:
            # Returning an obsolete read after a newer good result must not repaint the card.
            hold_next = True
            with page.expect_request(lambda req: req.method=="POST" and req.post_data_json.get("action")=="pull_request_status" and req.post_data_json.get("pullRequestNumber")==41):
                page.locator("#refresh").click()
            page.wait_for_function("!document.querySelector('#refresh').disabled")
            assert len(delayed_status)==1
            development_sha = "f" * 40
            page.locator("#refresh").click()
            page.wait_for_function("document.querySelector('[data-dev-approve=\"41\"]')?.dataset.developmentSha === 'f'.repeat(40)")
            late, reply = delayed_status[0]
            with page.expect_event("requestfinished",predicate=lambda req:req==late.request):
                late.fulfill(json=reply,headers={"Access-Control-Allow-Origin":"*"})
            page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
            assert button.is_enabled()
            assert page.locator("[data-pr='41'] > summary .pill").inner_text()=="För granskning"
            # Age the evidence without waiting two minutes, then run the actual expiry callback.
            page.evaluate("Date.now = ((previous) => () => previous()+121000)(Date.now)")
            page.locator("[data-pr='41'] > summary .pill").get_by_text("DEV-status behöver verifieras igen",exact=True).wait_for(timeout=7500)
            assert button.is_disabled()
    finally:
        page.close()

def verify_denied_session(browser, url, status):
    page = browser.new_page()
    actions = []
    page.add_init_script(DEV_SESSION)
    page.clock.install()
    def deny(route):
        actions.append(route.request.post_data_json["action"])
        message = {401: "Supabase Auth avvisade inloggningen (401).",
                   403: "Kontot är inte auktoriserat att fatta OLYMPIA-beslut."}[status]
        route.fulfill(status=status, json={"ok":False, "message":message},
                      headers={"Access-Control-Allow-Origin":"*"})
    page.route("**/functions/v1/olympia-control", deny)
    try:
        page.goto(url)
        page.locator("#connection-health").get_by_text("Zeus-behörighet · problem",exact=False).wait_for()
        page.clock.fast_forward(120000)
        assert actions == ["session_check"]
        assert not page.evaluate("window.olympiaV2ZeusVerified")
    finally:
        page.close()

def verify_packages(browser, url, width, height):
    page = browser.new_page(viewport={"width":width,"height":height})
    page.add_init_script(DEV_SESSION)
    published = False
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def row(number, title, merged=False):
        return {"number":number,"title":title,"base":{"ref":"development" if merged else "main"},
                "head":{"sha":HEAD},"state":"closed" if merged else "open",
                "merged_at":"2026-11-30" if merged else None, "merge_commit_sha":HEAD if merged else None,
                "liveCandidateActive":merged}
    sources = [row(n,t,True) for n,t in [(931,"Kartkontroller"),(1013,"OLYMPIA DEV"),(971,"Chronicle"),(964,"Spelarkartan")]]
    def route(request):
        if request.request.url.startswith("http://127.0.0.1:"):
            return request.continue_()
        if "/functions/v1/olympia-control" not in request.request.url:
            return request.abort()
        payload = request.request.post_data_json
        action = payload["action"]
        result = {"ok":True}
        if action == "pull_request_list":
            result.update(developmentSha=HEAD,pullRequests=[] if published else [row(1027,"Kartor och Chronicle")])
        elif action == "pull_request_candidate_parents":
            result["pullRequests"] = sources
        elif action == "auto_candidate_diagnostics":
            number = payload["pullRequestNumber"]
            if number in (931,1013):
                result["candidate"] = {"stage":"empty_merge" if number == 931 else "dev_only"}
            else:
                result["state"] = "grouped"
                result["candidate"] = {"releasePr":1027,"stage":"group_review"}
                if published:
                    result["candidate"].update(stage="group_published" if number == 964 else "publication_incomplete",
                                               liveMergeSha=HEAD,publishedSha="d"*40,remaining=["Verifiera Chronicle"])
        elif action == "pull_request_history":
            result.update(pullRequests=[*sources,row(1027,"Kartor och Chronicle")],totalCount=5)
        request.fulfill(json=result,headers={"Access-Control-Allow-Origin":"*"})
    page.route("**/*",route)
    try:
        page.goto(url)
        group = page.locator('#active-packages [data-release-package="1027"]')
        group.locator('summary').first.get_by_text("Samlad granskning · 2 ingående PR").wait_for()
        assert page.locator('#filter option').count() == 2
        group.locator('summary').first.click()
        for number in [971,964]:
            assert group.locator(f'.package-members > [data-pr="{number}"]').is_visible()
        assert page.locator('#cards > [data-pr]').count() == 0
        assert page.locator('#completed-cards > [data-pr]').count() == 2
        page.locator('#filter').select_option('1027')
        page.wait_for_function("!document.querySelector('#refresh').disabled")
        assert group.is_visible()
        published = True
        page.locator('#refresh').click()
        archive = page.locator('#completed-cards [data-release-package="1027"]')
        archive.wait_for(state="attached")
        page.locator('#merged-history > summary').click()
        if not archive.evaluate("element=>element.open"):
            archive.locator('summary').first.click()
        archive.locator('[data-pr="971"] .pill').get_by_text('Publicerat paket · verifiering återstår').wait_for()
        assert page.locator('#filter option').count() == 1
        assert page.locator('#active-packages > *, #cards > [data-pr]').count() == 0
        page.locator('#history-query').fill('971')
        page.locator('#history-search button').click()
        assert archive.locator('[data-pr="971"]').is_visible()
        assert archive.locator('[data-pr="964"]').is_hidden()
        page.locator('#refresh').click()
        page.wait_for_function("!document.querySelector('#refresh').disabled")
        assert page.locator('[data-release-package="1027"]').count() == 1
        assert page.locator('#merged-items [data-history-pr="971"]').count() == 0
        assert not errors, errors
    finally:
        page.close()


if __name__ == "__main__":
    with serve() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=environ.get("CHROMIUM_BIN"))
        for status in [401,403]:
            verify_denied_session(browser,url,status)
            print("Avvisad verifiering",status,"OK",flush=True)
        for viewport in [(390,844),(844,390),(1440,900)]:
            verify_packages(browser,url,*viewport)
            for ready in [False, True]:
                trial(browser,url,*viewport,ready)
                print(viewport,"godkännbar" if ready else "blockerad","OK",flush=True)
        browser.close()
