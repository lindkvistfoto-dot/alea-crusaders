import arcaneNewsPort from "./arcane-news-port.json" with { type: "json" };
import groupReceipt from "../../../olympia-v2/release-receipts.json" with { type: "json" };
import currentIntegrated from "./integrated-current.json" with { type: "json" };
import integrated from "./integrated-sources.json" with { type: "json" };
import { type CandidateStatus, candidateReports, collectPages, deliveredFiles, integratedSource, publicationReceipt, withdrawnCandidate, withdrawnJournal } from "./reconciliation.ts";
import { claimed, claimDecision, replacementLabel } from "./journal.ts";
import { baseDependencyBlocker, hasBaseDependencies, verifyInventory, requirementMessage } from "./requirements.ts";
import { readPublication, checkPreview, readPreviewReceipt, cloudflareCheckUrl } from "./publication.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";
import "../_shared/olympia-ci.js";

const assessCi = (globalThis as any).olympiaCiValidation.assess;

const OWNER = "lindkvistfoto-dot";
const REPO = "alea-crusaders";
const ALLOWED_ORIGIN = "https://lindkvistfoto-dot.github.io";
const DEV_ORIGIN = "https://development.alea-crusaders.pages.dev";
const ALLOWED_ORIGINS = new Set([ALLOWED_ORIGIN, DEV_ORIGIN]);
const PR_PREVIEW_ORIGIN = /^https:\/\/[a-f0-9]{8}\.alea-crusaders\.pages\.dev$/;
const isAllowedOrigin = (origin: string) => ALLOWED_ORIGINS.has(origin) || PR_PREVIEW_ORIGIN.test(origin);
const PAGES_BASE = ALLOWED_ORIGIN + "/alea-crusaders";
const DECISIONS = new Set(["accept", "pandoras_ask", "release_package", "karon", "needs_fix", "final_approval"]);
const responseHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...responseHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
const fail = (message: string, status: number) => json({ ok: false, message }, status);
const enc = (value: string) => btoa(value).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const encBytes = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};
function der(tag: number, value: Uint8Array) {
  const length = value.length;
  const lengthBytes = length < 128
    ? Uint8Array.of(length)
    : (() => {
        const bytes: number[] = [];
        let rest = length;
        while (rest > 0) {
          bytes.unshift(rest & 255);
          rest = Math.floor(rest / 256);
        }
        return Uint8Array.of(0x80 | bytes.length, ...bytes);
      })();
  return Uint8Array.of(tag, ...lengthBytes, ...value);
}
function joinBytes(...parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
function pemBytes(pem: string) {
  const match = pem.match(/-----BEGIN ([^-]+)-----([\s\S]+?)-----END \1-----/);
  if (!match) throw new Error("GITHUB_APP_KEY_INVALID");
  const derBytes = Uint8Array.from(atob(match[2].replace(/\s/g, "")), c => c.charCodeAt(0));
  if (match[1] === "PRIVATE KEY") return derBytes;
  if (match[1] !== "RSA PRIVATE KEY") throw new Error("GITHUB_APP_KEY_INVALID");
  // GitHub App downloads commonly use PKCS#1; WebCrypto imports PKCS#8.
  const algorithm = der(0x30, Uint8Array.of(0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00));
  return der(0x30, joinBytes(Uint8Array.of(0x02, 0x01, 0x00), algorithm, der(0x04, derBytes)));
}
async function appJwt(appId: string, privateKey: string) {
  const now = Math.floor(Date.now() / 1000);
  const header = enc(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = enc(JSON.stringify({ iat: now - 30, exp: now + 540, iss: appId }));
  const data = new TextEncoder().encode(header + "." + payload);
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(privateKey), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, data));
  return header + "." + payload + "." + encBytes(signature);
}
async function githubToken(decision: string) {
  const appId = Deno.env.get("OLYMPIA_GITHUB_APP_ID");
  const installationId = Deno.env.get("OLYMPIA_GITHUB_INSTALLATION_ID");
  const privateKey = Deno.env.get("OLYMPIA_GITHUB_APP_PRIVATE_KEY");
  if (!appId || !installationId || !privateKey) throw new Error("OLYMPIA_BACKEND_NOT_CONFIGURED");
  const jwt = await appJwt(appId, privateKey);
  const permissions: Record<string, string> = decision === "deployment_check" || decision === "current_refs"
    ? { contents: "read" }
    : decision === "pull_request_list"
    ? { pull_requests: "read", issues: "read", contents: "read" }
    : decision === "pull_request_history"
    ? { pull_requests: "read", issues: "read" }
    : decision === "pull_request_status"
    ? { pull_requests: "read" }
    : decision === "idea_verify_live"
    ? { contents: "read", issues: "read", pull_requests: "read" }
    : (decision === "candidate_check" || decision === "auto_candidate_diagnostics")
    ? { contents: "read", issues: "read", pull_requests: "read" }
    : decision === "resume_stale_candidate"
    ? { contents: "write", issues: "write", pull_requests: "read" }
    : decision === "prepare_merged_dev_candidate_write"
    ? { contents: "write", issues: "write", pull_requests: "read" }
    : decision === "review_pull_request"
    ? { pull_requests: "write" }
    : decision === "prepare_merged_dev_candidate"
    ? { pull_requests: "read", issues: "write", contents: "write" }
    : decision === "approve_and_merge_dev"
    ? { pull_requests: "write", issues: "write", contents: "write" }
    : decision === "set_pull_request_draft"
    ? { pull_requests: "write", issues: "write", contents: "write" }
    : { issues: "write", contents: "write" };
  if (decision === "final_approval") Object.assign(permissions, { pull_requests: "write" });
  const tokenUrl = "https://api.github.com/app/installations/" + encodeURIComponent(installationId) + "/access_tokens";
  const tokenHeaders = { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + jwt, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" };
  const res = await fetch(tokenUrl, {
    signal: AbortSignal.timeout(8000), method: "POST", headers: tokenHeaders, body: JSON.stringify({ permissions, repository_ids: [1403008145] }),
  });
  if (!res.ok) {
    const failure = await res.json().catch(() => ({}));
    console.error("OLYMPIA GitHub installation token rejected", res.status, String(failure.message || "").slice(0, 180));
    throw new Error("GITHUB_APP_TOKEN_FAILED_" + res.status);
  }
  const data = await res.json();
  if (Object.entries(permissions).some(([name, level]) => {
    const granted = data.permissions?.[name];
    return granted !== "write" && granted !== "admin" && !(level === "read" && granted === "read");
  })) throw new Error("GITHUB_APP_TOKEN_PERMISSIONS_UNVERIFIED");
  if (typeof data.token !== "string") throw new Error("GITHUB_APP_TOKEN_FAILED_RESPONSE");
  return data.token as string;
}
async function gh(token: string, path: string, init: RequestInit = {}) {
  let res: Response;
  try {
    res = await fetch("https://api.github.com" + path, {
      signal: AbortSignal.timeout(10000),
      ...init,
      headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...(init.headers || {}) },
    });
  } catch (_error) {
    throw new Error("GITHUB_REQUEST_FAILED_NETWORK");
  }
  const data = await res.json().catch(error => {
    if (error instanceof SyntaxError) return {};
    throw new Error("GITHUB_REQUEST_FAILED_NETWORK");
  });
  if (!res.ok) {
    const rateLimitReset = res.headers.get("x-ratelimit-reset");
    const retryAfter = Number(res.headers.get("retry-after"));
    const rateLimited = [403, 429].includes(res.status) &&
      (retryAfter > 0 || (res.status === 429 && Boolean(rateLimitReset)) || res.headers.get("x-ratelimit-remaining") === "0" || /(?:API|secondary) rate limit/i.test(String(data.message || "")));
    if (res.status === 403) {
      console.error("OLYMPIA GitHub read denied", JSON.stringify({
        method: init.method || "GET",
        path,
        reason: String(data.message || "unknown").slice(0, 180),
        remaining: res.headers.get("x-ratelimit-remaining"),
        resource: res.headers.get("x-ratelimit-resource"),
        reset: rateLimitReset,
        retryAfter: res.headers.get("retry-after"),
      }));
    }
    if (init.method === "PUT" && /\/pulls\/[0-9]+\/merge$/.test(path)) {
      console.error("OLYMPIA GitHub merge rejected", JSON.stringify({ status: res.status, reason: String(data.message || "unknown").slice(0, 240) }));
    }
    if (rateLimited) {
      const retryAt = retryAfter > 0 ? Math.ceil(Date.now() / 1000 + retryAfter) : 0;
      throw new Error("GITHUB_RATE_LIMITED_" + (Math.max(retryAt, Number(rateLimitReset) || 0) || ""));
    }
    throw new Error("GITHUB_REQUEST_FAILED_" + res.status);
  }
  return data;
}
async function ghReadWithRetry(token: string, path: string, maxRetries = 2) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await gh(token, path);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const rateLimit = code.match(/^GITHUB_RATE_LIMITED_(\d+)$/);
      const transient = error instanceof TypeError || /GITHUB_REQUEST_FAILED_(?:NETWORK|429|502|503|504)$/.test(code) || Boolean(rateLimit);
      if (!transient || attempt === maxRetries) throw error;
      if (rateLimit) {
        const resetAt = Number(rateLimit[1]) * 1000;
        const waitMs = resetAt - Date.now();
        if (waitMs > 2000) throw error;
        await new Promise(resolve => setTimeout(resolve, Math.max(200, waitMs)));
      } else {
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
  }
  throw new Error("GITHUB_READ_UNAVAILABLE");
}
function isTransientCandidateReadError(code: string) {
  return code.startsWith("GITHUB_RATE_LIMITED_") ||
    /^GITHUB_REQUEST_FAILED_(?:NETWORK|429|502|503|504)$/.test(code);
}
async function decisionJournal(token: string, login: string) {
  const issues = await collectPages(page => gh(token, "/repos/" + OWNER + "/" + REPO +
    "/issues?state=all&per_page=100&creator=" + encodeURIComponent(login) + "&page=" + page));
  return issues.filter(issue => !issue.pull_request && issue.user?.login === login);
}
async function developmentHead(token: string) {
  const ref = await ghReadWithRetry(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/development");
  const sha = ref.object?.sha;
  if (typeof sha !== "string" || !/^[0-9a-f]{40}$/.test(sha)) throw new Error("DEV_BASE_UNVERIFIED");
  return sha;
}

function pendingDevMergeability(pr: any) {
  if (pr.mergeable === false || pr.mergeable_state === "dirty") return false;
  return typeof pr.mergeable !== "boolean" || !pr.mergeable_state || pr.mergeable_state === "unknown";
}

async function readDevMergeability(token: string, number: number, headSha: string) {
  const path = "/repos/" + OWNER + "/" + REPO + "/pulls/" + number;
  let pr = await ghReadWithRetry(token, path);
  for (const delay of [500, 1000, 2000]) {
    if (pr.state !== "open" || pr.draft || pr.base?.ref !== "development" ||
        pr.head?.sha !== headSha || !pendingDevMergeability(pr)) break;
    await new Promise(resolve => setTimeout(resolve, delay));
    pr = await gh(token, path);
  }
  return pr;
}

async function currentDevPullRequest(token: string, number: number, headSha: string) {
  const pr = await readDevMergeability(token, number, headSha);
  if (pr.state !== "open") throw new Error("PR_NOT_OPEN");
  if (pr.draft) throw new Error("PR_IS_DRAFT");
  if (pr.base?.ref !== "development") throw new Error("PR_NOT_TARGETING_DEV");
  if (pr.head?.sha !== headSha) throw new Error("PR_HEAD_CHANGED");
  if (pendingDevMergeability(pr)) throw new Error("PR_MERGEABILITY_UNKNOWN");
  if (pr.mergeable === false || pr.mergeable_state === "dirty") throw new Error("PR_HAS_CONFLICTS");
  if (pr.mergeable !== true || pr.mergeable_state !== "clean") throw new Error("PR_NOT_MERGEABLE");
  return pr;
}
async function recordDevAcceptance(token: string, number: number, actor: string, testedDevSha: string, previewHeadSha?: string) {
  const item = await workItem(token, "PR-" + number);
  if (!await verifyReleaseSources(token, item, testedDevSha)) throw new Error("DEV_ACCEPTANCE_SOURCE_UNVERIFIED");
  const appLogin = await appBotLogin();
  const issues = await decisionJournal(token, appLogin);
  const existing = (issues as any[]).find(issue => {
    const body = String(issue.body || "");
    return !issue.pull_request && body.includes("- Beslut: ACCEPTANS") &&
      body.split("\n").includes("- Ärende-ID: PR-" + number) &&
      body.includes("- Testad DEV-commit (full SHA): " + testedDevSha);
  });
  if (existing) return { number: existing.number, url: existing.html_url, testedDevSha };
  const result = await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues", {
    method: "POST",
    body: JSON.stringify({ title: title(item, "accept"), body: issueBody(item, { decision: "accept", testedDevSha, previewHeadSha, releaseGroup: "PR #" + number }, actor) }),
  });
  return { number: result.number, url: result.html_url, testedDevSha };
}
async function automaticReleaseScope(token: string, item: any) {
  const paths: string[] = item.scopePaths || [];
  // Renames include the old path. A mixed product/DEV change stays in the LIVE lane.
  const devOnly = /^(?:olympia-v2\/|supabase\/functions\/olympia-control\/|ops\/kandra\/|scripts\/kandra\/|tests\/(?:olympia-|kandra-).*\.test\.mjs$|scripts\/olympia\/verify-approval-ui\.py$|docs\/olympia-live-queue-\d{4}-\d{2}-\d{2}\.md$|docs\/olympia-dev-approval-e2e-probe\.md$|docs\/testing\/KANDRA\.md$|\.github\/workflows\/kandra-dev\.yml$)/;
  const candidateInfra = new Set([".github/workflows/olympia-release-candidate.yml", "scripts/olympia/apply-arcane-news-port.mjs"]);
  if (paths.some(path => !path.startsWith("tests/")) && paths.every(path => devOnly.test(path) || candidateInfra.has(path))) return {
    state: "dev_only", message: "Ändringen gäller enbart DEV-verktyg. DEV-beslutet avslutar ärendet." };
  const api = "/repos/" + OWNER + "/" + REPO + "/git/commits/";
  const source = await gh(token, api + item.dev_sha);
  if (source.sha !== item.dev_sha || !/^[0-9a-f]{40}$/.test(source.tree?.sha || "") ||
      !/^[0-9a-f]{40}$/.test(source.parents?.[0]?.sha || "")) throw new Error("SOURCE_PR_TREE_UNVERIFIED");
  const parent = await gh(token, api + source.parents[0].sha);
  if (parent.sha !== source.parents[0].sha || !/^[0-9a-f]{40}$/.test(parent.tree?.sha || ""))
    throw new Error("SOURCE_PR_PARENT_UNVERIFIED");
  if (source.tree.sha === parent.tree.sha) return {
    state: "empty_merge", message: "DEV-merge och dess förälder har samma filträd. Funktionen följer den tidigare ändringens LIVE-kandidat." };
  return null;
}
// SAFE EVOLUTION stage 2: opt-in server-only candidate preparation after a verified DEV merge.
// Disabled by default until the idempotency and candidate-preview pilot is accepted.
async function autoPrepareLiveCandidate(token: string, number: number, actor: string, acceptance: { testedDevSha: string }) {
  // Enabled by default ONLY in the known ALEA DEV Supabase project.
  // Emergency stop: set OLYMPIA_AUTO_LIVE_CANDIDATE=disabled.
  const projectUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "").toLowerCase();
  if (projectUrl !== "https://wkiuyklzzroavclnsxna.supabase.co" ||
      Deno.env.get("OLYMPIA_AUTO_LIVE_CANDIDATE") === "disabled") return { state: "disabled" };
  const item = await workItem(token, "PR-" + number);
  const testedDevSha = acceptance.testedDevSha;
  if (!await verifyReleaseSources(token, item, testedDevSha)) throw new Error("AUTO_CANDIDATE_SOURCE_UNVERIFIED");
  // GitHub refs are created atomically: only one concurrent request can own
  // the deterministic candidate key. Existing locks are never force-reset.
  const lockBranch = "olympia/auto-candidates/pr-" + number + "-" + testedDevSha.toLowerCase();
  const repoPath = "/repos/" + OWNER + "/" + REPO;
  const lockPath = repoPath + "/git/ref/heads/" + lockBranch;
  try {
    await gh(token, lockPath);
    return { state: "already_requested", message: "LIVE-förberedelse finns redan eller behöver kontrolleras. Ingen ny begäran skapades." };
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "GITHUB_REQUEST_FAILED_404") throw error;
  }
  const scope = await automaticReleaseScope(token, item);
  if (scope) return scope;
  const prerequisite = await checkLiveBaseDependencies(token, item);
  if (prerequisite) return { state: "blocked", message: prerequisite.message };
  try {
    await gh(token, repoPath + "/git/refs", {
      method: "POST",
      body: JSON.stringify({ ref: "refs/heads/" + lockBranch, sha: testedDevSha }),
    });
  } catch (error) {
    // GitHub returns 422 if another request won the atomic create race.
    if (error instanceof Error && error.message === "GITHUB_REQUEST_FAILED_422") {
      return { state: "already_requested", message: "En annan LIVE-förberedelse har redan startat. Ingen dubblett skapades." };
    }
    throw error;
  }
  // Once the lock exists, failure is fail-closed: never delete it automatically
  // or create a second issue. Recovery must inspect the journal first.
  const appLogin = await appBotLogin();
  let existing: any = null;
  for (let page = 1; page <= 20; page++) {
    const issues = await gh(token, repoPath + "/issues?state=all&per_page=100&page=" + page + "&creator=" + encodeURIComponent(appLogin));
    if (!Array.isArray(issues)) throw new Error("AUTO_CANDIDATE_ISSUE_LIST_INVALID");
    existing = issues.find((issue: any) => {
      const body = String(issue.body || "");
      return !issue.pull_request && body.includes("- Beslut: PANDORAS ASK") &&
        body.split("\n").includes("- Ärende-ID: PR-" + number) &&
        body.includes("- Testad DEV-commit (full SHA): " + testedDevSha);
    });
    if (existing || issues.length < 100) break;
    if (page === 20) throw new Error("AUTO_CANDIDATE_ISSUE_SCAN_INCOMPLETE");
  }
  if (existing && existing.state === "closed") return { state: "closed", message: "Det tidigare kandidatbeslutet är avslutat." };
  const issue = existing || await gh(token, repoPath + "/issues", {
    method: "POST",
    body: JSON.stringify({ title: title(item, "pandoras_ask"), body: issueBody(item, {
      decision: "pandoras_ask", testedDevSha, releaseGroup: "PR #" + number,
      comment: "Automatiskt efter verifierad DEV-merge; ingen LIVE-publicering.",
    }, actor) }),
  });
  const requestBranch = await startCandidateRequest(token, issue.number, item, { decision: "pandoras_ask", testedDevSha });
  return { state: "requested", issue: { number: issue.number, url: issue.html_url }, requestBranch };
}
async function appBotLogin() {
  const appId = Deno.env.get("OLYMPIA_GITHUB_APP_ID");
  const privateKey = Deno.env.get("OLYMPIA_GITHUB_APP_PRIVATE_KEY");
  if (!appId || !privateKey) throw new Error("OLYMPIA_BACKEND_NOT_CONFIGURED");
  const jwt = await appJwt(appId, privateKey);
  const res = await fetch("https://api.github.com/app", {
    signal: AbortSignal.timeout(8000),
    headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + jwt, "X-GitHub-Api-Version": "2022-11-28" },
  });
  if (!res.ok) throw new Error("GITHUB_APP_IDENTITY_FAILED");
  const data = await res.json();
  if (typeof data.slug !== "string") throw new Error("GITHUB_APP_IDENTITY_FAILED");
  return data.slug + "[bot]";
}
async function pullFiles(token: string, number: number, expected: number) {
  if (!Number.isSafeInteger(expected) || expected < 1 || expected > 3000) throw new Error("SOURCE_PR_FILES_UNKNOWN");
  const files: any[] = [];
  for (let page = 1; files.length < expected; page++) {
    const batch = await ghReadWithRetry(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + number + "/files?per_page=100&page=" + page);
    if (!Array.isArray(batch) || !batch.length) throw new Error("SOURCE_PR_FILES_UNKNOWN");
    files.push(...batch);
    if (batch.length < 100) break;
  }
  if (files.length !== expected || new Set(files.map(file => file.filename)).size !== expected) throw new Error("SOURCE_PR_FILES_UNKNOWN");
  return files;
}
async function workItem(token: string, itemId: string) {
  const generic = itemId.match(/^PR-([1-9][0-9]*)$/);
  if (generic) {
    const number = Number(generic[1]);
    const pr = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + number);
    if (pr.merged !== true || pr.base?.ref !== "development" || !/^[0-9a-f]{40}$/i.test(String(pr.merge_commit_sha || ""))) {
      throw new Error("SOURCE_PR_NOT_MERGED_TO_DEV");
    }
    const files = await pullFiles(token, number, pr.changed_files);
    const ref = await gh(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/development");
    const comparison = await gh(token, "/repos/" + OWNER + "/" + REPO + "/compare/" + pr.merge_commit_sha + "..." + ref.object.sha);
    if (!(comparison.status === "identical" || comparison.status === "ahead" && comparison.merge_base_commit?.sha?.toLowerCase() === String(pr.merge_commit_sha).toLowerCase())) {
      throw new Error("SOURCE_PR_NOT_IN_DEV");
    }
    const changedFiles = Array.isArray(files) ? files.map((file: any) => String(file.filename || "")).filter(Boolean) : [];
    if (!changedFiles.length || changedFiles.length !== pr.changed_files) throw new Error("SOURCE_PR_FILES_UNKNOWN");
    const queueFile = await gh(token, "/repos/" + OWNER + "/" + REPO + "/contents/olympia/work-items.json?ref=" + pr.merge_commit_sha).catch(error => {
      if (error instanceof Error && error.message === "GITHUB_REQUEST_FAILED_404") return { encoding: "base64", content: btoa('{"items":[]}') };
      throw error;
    });
    if (queueFile.encoding !== "base64") throw new Error("WORK_QUEUE_UNKNOWN");
    const queue = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(queueFile.content), c => c.charCodeAt(0))));
    if (!Array.isArray(queue.items)) throw new Error("WORK_QUEUE_UNKNOWN");
    const matches = queue.items.filter((entry: any) => entry.id === itemId);
    if (matches.length > 1 || matches.length && (!Array.isArray(matches[0].images) || matches[0].pr_number !== number)) throw new Error("WORK_QUEUE_UNKNOWN");
    const images = matches[0]?.images || [];
    // The reviewed ARCANE NEWS port includes two existing DEV dependencies
    // absent from LIVE. No other PR or source revision inherits this scope.
    const extraPaths = number === arcaneNewsPort.sourcePr && pr.merge_commit_sha === arcaneNewsPort.devSha
      ? arcaneNewsPort.files.map(({ path }) => path).filter(path => !changedFiles.includes(path))
      : [];
    return {
      id: itemId, title: String(pr.title || "PR #" + number), purpose: String(pr.title || ""),
      expected_result: String(pr.body || "").slice(0, 2000), ready_for_human_acceptance: true,
      dev_sha: String(pr.merge_commit_sha), head_sha: pr.head.sha, pr_number: number, release_source_prs: [number],
      changes: [
        ...files.map(({filename, status, previous_filename}: any) => ({filename, status, previous_filename})),
        ...extraPaths.map(filename => ({filename, status:"added"})),
      ],
      scopePaths: files.flatMap((file: any) => [file.filename, file.previous_filename].filter(Boolean)),
      features: [...changedFiles, ...extraPaths], images, image_count: images.length, image_status: "requires_verification", dev_url: "../",
      provenance: { source_pr: number },
    };
  }
  const data = await gh(token, "/repos/" + OWNER + "/" + REPO + "/contents/olympia/work-items.json?ref=development");
  if (typeof data.content !== "string") throw new Error("WORK_QUEUE_UNKNOWN");
  const queue = JSON.parse(atob(data.content.replace(/\n/g, "")));
  const item = Array.isArray(queue.items) ? queue.items.find((x: any) => x.id === itemId) : null;
  if (!item) throw new Error("WORK_ITEM_NOT_FOUND");
  return item;
}

function configuredWorkItem(item: any) {
  return !!item && /^(?:PILOT-[0-9]{3}|PR-[1-9][0-9]*)$/.test(String(item.id || "")) &&
    Number.isSafeInteger(item.pr_number) &&
    Array.isArray(item.release_source_prs) && item.release_source_prs.length > 0 &&
    item.release_source_prs.every((number: any) => Number.isSafeInteger(number) && number > 0) &&
    item.release_source_prs.includes(item.pr_number) &&
    Array.isArray(item.features) && item.features.length > 0 &&
    item.features.every((path: any) => typeof path === "string" && path.length > 0);
}
async function verifyReleaseSources(token: string, item: any, testedSha: string) {
  if (!configuredWorkItem(item) || !/^[0-9a-f]{40}$/i.test(testedSha)) return false;
  const sourceNumbers = item.release_source_prs as number[];
  if (new Set(sourceNumbers).size !== sourceNumbers.length) return false;
  const sourcePRs = await Promise.all(sourceNumbers.map(number =>
    gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + number)
  ));
  for (const pr of sourcePRs) {
    const mergeSha = String(pr.merge_commit_sha || "");
    if (pr.merged !== true || pr.base?.ref !== "development" || !/^[0-9a-f]{40}$/i.test(mergeSha)) return false;
    const comparison = await gh(token, "/repos/" + OWNER + "/" + REPO + "/compare/" + mergeSha + "..." + testedSha);
    if (!(comparison.status === "identical" ||
        comparison.status === "ahead" && comparison.merge_base_commit?.sha?.toLowerCase() === mergeSha.toLowerCase())) return false;
  }
  const primary = sourcePRs.find(pr => Number(pr.number) === item.pr_number);
  return !!primary && primary.merge_commit_sha?.toLowerCase() === String(item.dev_sha).toLowerCase();
}
function parsePatchRanges(patch: unknown) {
  if (typeof patch !== "string" || !patch.length) return null;
  const ranges: Array<{ start: number; end: number; insertion: boolean }> = [];
  const pattern = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(patch))) {
    const start = Number(match[1]);
    const count = match[2] === undefined ? 1 : Number(match[2]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(count)) return null;
    ranges.push({ start, end: count === 0 ? start : start + count - 1, insertion: count === 0 });
  }
  return ranges.length ? ranges : null;
}
function patchRangesOverlap(approvedPatch: unknown, laterPatch: unknown) {
  const approved = parsePatchRanges(approvedPatch);
  const later = parsePatchRanges(laterPatch);
  if (!approved || !later) return null;
  for (const a of approved) for (const b of later) {
    if (a.insertion || b.insertion) {
      const point = a.insertion ? a.start : b.start;
      const region = a.insertion ? b : a;
      if (point >= region.start - 1 && point <= region.end + 1) return true;
    } else if (a.start <= b.end && b.start <= a.end) return true;
  }
  return false;
}
async function laterChangesOverlapAcceptedPatch(token: string, item: any, laterFiles: any[]) {
  const protectedPaths = new Set(Array.isArray(item.features) ? item.features : []);
  const relevant = laterFiles.filter(file => protectedPaths.has(String(file.filename || "")));
  if (!relevant.length) return null;
  const approvedPatches = new Map<string, string[]>();
  for (const number of item.release_source_prs || []) {
    const files = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + number + "/files?per_page=100");
    if (!Array.isArray(files) || files.length >= 100) return "PR #" + number;
    for (const file of files) {
      if (protectedPaths.has(String(file.filename || "")) && typeof file.patch === "string") {
        const patches = approvedPatches.get(file.filename) || [];
        patches.push(file.patch);
        approvedPatches.set(file.filename, patches);
      }
    }
  }
  for (const file of relevant) {
    const laterPatch = file.patch;
    const accepted = approvedPatches.get(file.filename) || [];
    if (typeof laterPatch !== "string" || !accepted.length) return file.filename;
    for (const acceptedPatch of accepted) {
      const overlap = patchRangesOverlap(acceptedPatch, laterPatch);
      if (overlap !== false) return file.filename;
    }
  }
  return null;
}
async function hasAcceptedFeatureVersion(token: string, issues: any[], item: any, currentSha: string) {
  const acceptedIssues = issues.filter(issue => {
    const body = String(issue.body || "");
    return body.includes("- Beslut: ACCEPTANS") && body.split("\n").includes("- Ärende-ID: " + item.id);
  });
  const protectedPaths = new Set([...(Array.isArray(item.features) ? item.features : []), "tests/arcane-trophy-room.test.mjs"]);
  for (const issue of acceptedIssues) {
    const body = String(issue.body || "");
    const tested = body.match(/- Testad DEV-commit \(full SHA\): ([0-9a-f]{40})/i)?.[1];
    if (!tested) continue;
    if (tested === currentSha) return true;
    const comparison = await gh(token, "/repos/" + OWNER + "/" + REPO + "/compare/" + tested + "..." + currentSha);
    if (comparison.status !== "ahead" || comparison.ahead_by > 100 || !Array.isArray(comparison.files) || comparison.files.length >= 300) continue;
    const relevantFiles = comparison.files.filter((file: any) => protectedPaths.has(file.filename));
    if (!relevantFiles.length || !await laterChangesOverlapAcceptedPatch(token, item, relevantFiles)) return true;
  }
  return false;
}
async function workflowEvidence(token: string, path: string) {
  try { return await gh(token, path); } catch (error) {
    if (!(error instanceof Error) || error.message !== "GITHUB_REQUEST_FAILED_403" ||
        !/^\/repos\/lindkvistfoto-dot\/alea-crusaders\/actions\/runs\/\d+(?:\/attempts\/\d+\/jobs\?per_page=100)?$/.test(path)) throw error;
    const response = await fetch("https://api.github.com" + path, {redirect: "error", signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw error;
    return await response.json();
  }
}
async function startCandidateRequest(token: string, issueNumber: number, item: any, data: any, retryReport?: string) {
  const api = "/repos/" + OWNER + "/" + REPO;
  const branch = "olympia/release-requests/decision-" + issueNumber;
  const path = "olympia/release-requests/decision-" + issueNumber + ".json";
  const dev = (await gh(token, api + "/git/ref/heads/development")).object.sha;
  const branchPath = api + "/git/ref/heads/" + encodeURIComponent(branch);
  const optional = async (url: string) => {
    try { return await gh(token, url); } catch (error) {
      if (error instanceof Error && error.message === "GITHUB_REQUEST_FAILED_404") return null;
      throw error;
    }
  };
  const base = await optional(branchPath);
  const previousHead = base ? base.object?.sha : dev;
  if (!previousHead) throw new Error("RELEASE_REQUEST_REF_UNVERIFIED");
  const current = previousHead && await optional(api + "/contents/" + path + "?ref=" + previousHead);
  let attempt = 1;
  if (current) {
    const previous = JSON.parse(atob(current.content));
    if (previous.issueNumber !== issueNumber || previous.itemId !== item.id || previous.testedDevSha !== data.testedDevSha ||
        previous.decision !== "pandoras_ask") throw new Error("RELEASE_REQUEST_IDEMPOTENCY_MISMATCH");
    if (!retryReport || previous.retryReport === retryReport) return branch;
    const runId = retryReport.match(/^https:\/\/github\.com\/lindkvistfoto-dot\/alea-crusaders\/actions\/runs\/([1-9][0-9]*)$/)?.[1];
    if (!runId) throw new Error("CANDIDATE_REPORT_INCOMPLETE");
    const run = await workflowEvidence(token, api + "/actions/runs/" + runId);
    if (run.head_branch !== branch || run.path !== ".github/workflows/olympia-release-candidate.yml") throw new Error("CANDIDATE_REPORT_INCOMPLETE");
    if (run.head_sha !== previousHead || run.status !== "completed") return branch;
    attempt = Math.max(1, Number(previous.attempt) || 1) + 1;
  }
  const [commit, workflow] = await Promise.all([gh(token, api + "/git/commits/" + dev),
    gh(token, api + "/contents/.github/workflows/olympia-release-candidate.yml?ref=" + dev)]);
  const workflowBlobSha = workflow.sha;
  if (!/^[a-f0-9]{40}$/.test(workflowBlobSha)) throw new Error("CANDIDATE_WORKFLOW_UNKNOWN");
  const request = { schema: "olympia-release-request/v1", issueNumber, itemId: item.id, prNumber: item.pr_number,
    testedDevSha: data.testedDevSha, decision: data.decision, attempt, workflowBlobSha, retryReport };
  const post = (url: string, body: any) => gh(token, api + url, {method: "POST", body: JSON.stringify(body)});
  const tree = await post("/git/trees", {base_tree: commit.tree.sha, tree: [
    {path, type: "blob", mode: "100644", content: JSON.stringify(request)}]});
  const result = await post("/git/commits", {message: "olympia: prepare " + item.id + " attempt " + attempt,
    tree: tree.sha, parents: [previousHead]});
  try {
    if (base) {
      await gh(token, api + "/git/refs/heads/" + encodeURIComponent(branch), {
        method: "PATCH", body: JSON.stringify({sha: result.sha, force: false}) });
    } else {
      await post("/git/refs", {ref: "refs/heads/" + branch, sha: result.sha});
    }
  } catch (error) {
    // A timeout can follow a committed write. Re-read the exact winner before returning success.
    const winner = await optional(api + "/contents/" + path + "?ref=" + encodeURIComponent(branch));
    if (!winner || atob(winner.content) !== JSON.stringify(request)) throw error;
  }
  return branch;
}
function issueBody(item: any, data: any, actor: string) {
  const decisionLabels: Record<string, string> = {
    accept: "ACCEPTANS",
    pandoras_ask: "PANDORAS ASK",
    release_package: "RELEASEPAKET",
    karon: "TILL KARON",
    needs_fix: "BEHÖVER RÄTTAS",
    final_approval: "SLUTGODKÄNNANDE LIVE",
  };
  const comment = String(data.comment || "").trim().slice(0, 2000).split(/\r?\n/).map(line => "> " + line).join("\n");
  const acceptance = data.decision === "accept" || data.decision === "pandoras_ask" || data.decision === "release_package";
  return [
    "## OLYMPIA Zeus-beslut",
    "",
    "- Beslut: " + decisionLabels[data.decision],
    "- Ärende-ID: " + item.id,
    "- PR: #" + item.pr_number,
    ...(data.previewHeadSha ? ["- PR-preview (full SHA): " + data.previewHeadSha] : []),
    ...(data.decision === "final_approval" ? ["- Kandidatbeslut: #" + data.candidateIssue, "- Release PR head: " + data.releasePrSha, "- Verifierat Git-träd: " + data.candidateTreeSha] : []),
    "- Testad DEV-commit (full SHA): " + data.testedDevSha,
    "- Verifierad ärende-SHA: " + item.dev_sha,
    "- Zeus-konto: " + actor,
    "- Registrerad: " + new Date().toISOString(),
    "- Mänsklig acceptans: " + (acceptance ? "Ja" : "Nej"),
    "- Releasegrupp: " + String(data.releaseGroup || "Ingen").replace(/[\r\n]/g, " ").slice(0, 180),
    ...(data.decision === "final_approval" ? ["- Kandidatärende: #" + data.candidateIssue, "- Kandidat tree SHA: " + data.candidateTreeSha] : []),
    "",
    "### Zeus kommentar",
    comment || "Ingen kommentar angiven.",
    "",
    "Beslutet registrerades via OLYMPIA DEV Decision Bridge. GitHub är beständig beslutsjournal.",
  ].join("\n");
}
async function verifyPublishedManifest(environment: "main" | "development", sourceSha: string) {
  const manifest = await readPublication(environment);
  if (manifest.source_sha !== sourceSha) throw new Error("DEPLOYMENT_MANIFEST_UNVERIFIED");
}
async function liveMergePublicationStatus(token: string, mergeSha: string) {
  if (!/^[0-9a-f]{40}$/i.test(mergeSha || "")) return { onMain: false, published: false };
  try {
    const ref = await gh(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/main");
    const liveSha = String(ref.object?.sha || "");
    if (!/^[0-9a-f]{40}$/i.test(liveSha)) return { onMain: false, published: false };
    const comparison = await gh(token, "/repos/" + OWNER + "/" + REPO + "/compare/" + mergeSha + "..." + liveSha);
    const onMain = ["ahead", "identical"].includes(String(comparison.status || ""));
    if (!onMain) return { onMain: false, published: false };
    const manifest = await readPublication("main").catch(() => null);
    if (manifest) {
      const deployed = manifest.source_sha === liveSha ? comparison :
        await gh(token, "/repos/" + OWNER + "/" + REPO + "/compare/" + mergeSha + "..." + manifest.source_sha);
      if (["ahead", "identical"].includes(deployed.status) && deployed.merge_base_commit?.sha === mergeSha) {
        return { onMain: true, published: true, publishedSha: manifest.source_sha, stage: "published" };
      }
    }
    const runs = await gh(token, "/repos/" + OWNER + "/" + REPO + "/actions/runs?branch=main&event=push&head_sha=" + mergeSha).catch(() => null);
    const run = runs?.workflow_runs?.find((r: any) => r.path === ".github/workflows/deploy-pages-live-dev.yml" && r.head_sha === mergeSha);
    const stage = run?.status === "completed" && run.conclusion !== "success" ? "failed" :
      run && run.status !== "completed" ? "publishing" : "awaiting_publication";
    return { onMain: true, published: false, publishedSha: manifest?.source_sha || null, stage };
  } catch (_) {
    return { onMain: false, published: false };
  }
}

function checkLiveBaseDependencies(token: string, item: any) {
  return baseDependencyBlocker(item, () => gh(token, "/repos/" + OWNER + "/" + REPO + "/git/trees/main?recursive=1"));
}

async function functionalCheck(token: string, requirement: any, published: string) {
  const repository = OWNER + "/" + REPO;
  const path = requirement?.workflow;
  if (typeof path !== "string" || !/^\.github\/workflows\/[a-z0-9_-]+\.ya?ml$/.test(path)) return false;
  const api = "/repos/" + repository + "/actions/";
  const runs = requirement.runId === undefined
    ? (await gh(token, api + "workflows/" + path.split("/").pop() + "/runs?head_sha=" + published + "&per_page=1")).workflow_runs
    : Number.isSafeInteger(requirement.runId) && requirement.runId > 0 ? [await gh(token, api + "runs/" + requirement.runId)] : [];
  const run = runs?.[0];
  return run?.repository?.full_name === repository && run.head_sha === published && run.path === path &&
    run.status === "completed" && run.conclusion === "success";
}

async function verifyRequirements(token: string, item: any, pr: any, changes: any[], published = false) {
  const api = "/repos/" + OWNER + "/" + REPO;
  const head = pr.head.sha;
  const response = await gh(token, api + "/git/trees/" + head + "?recursive=1");
  if (response.truncated !== false || !Array.isArray(response.tree)) throw new Error("CANDIDATE_SCOPE_NOT_ALLOWED");
  const readFile = async (path: string) => {
    const node = response.tree.find((n: any) => n.path === path && n.type === "blob" && n.mode === "100644");
    if (!node) throw new Error("CANDIDATE_SCOPE_NOT_ALLOWED");
    const blob = await gh(token, api + "/git/blobs/" + node.sha);
    if (blob.encoding !== "base64") throw new Error("CANDIDATE_SCOPE_NOT_ALLOWED");
    return Uint8Array.from(atob(blob.content), c => c.charCodeAt(0));
  };
  const declarationPath = "olympia/dependencies/" + item.id + ".json";
  const registered = response.tree.some((n: any) => n.path === declarationPath)
    ? JSON.parse(new TextDecoder().decode(await readFile(declarationPath))) : null;
  const sourceTree = published && await immutableTree(token, item.dev_sha);
  if (sourceTree && sourceTree.has(declarationPath) &&
      sourceTree.get(declarationPath) !== "100644:" + response.tree.find((n: any) => n.path === declarationPath)?.sha)
    throw Error("RELEASE_REQUIREMENT: Verifiera uppdragets ändrade beroendedeklaration i LIVE.");
  const functional = registered?.functionalVerification;
  if (functional !== undefined) {
    if (published && !await functionalCheck(token, functional, head))
      throw Error("RELEASE_REQUIREMENT: Verifiera uppdragets funktionella prov på publicerad LIVE-commit.");
    delete registered.functionalVerification;
  }
  await verifyInventory({ id: item.id, changes, registered, published, images: item.images || [], tree: response.tree, readFile,
    mergedPr: async (number: number) => {
      const dependency = await gh(token, api + "/pulls/" + number);
      if (!dependency.merged || dependency.base?.ref !== "main") return false;
      const comparison = await gh(token, api + "/compare/" + dependency.merge_commit_sha + "..." + pr.base.sha);
      return ["identical", "ahead"].includes(comparison.status) && comparison.merge_base_commit?.sha === dependency.merge_commit_sha;
    },
  });
}

async function requireCurrentBaseRule(token: string) {
  const api = "/repos/" + OWNER + "/" + REPO;
  // GitHub's merge endpoint accepts an expected head, but has no expected-base
  // parameter. Verify GitHub itself will reject a behind-base merge in flight.
  const rules = await gh(token, api + "/rules/branches/main").catch(() => []);
  if (Array.isArray(rules) && rules.some((rule: any) => rule.type === "required_status_checks" &&
      rule.parameters?.strict_required_status_checks_policy === true && rule.parameters?.required_status_checks?.length)) return;
  const classic = await gh(token, api + "/branches/main/protection/required_status_checks").catch(() => null);
  if (!classic?.strict || !classic.contexts?.length) throw new Error("LIVE_BASE_PROTECTION_UNVERIFIED");
}

async function candidateComments(token: string, number: number) {
  const comments: any[] = [];
  for (let page = 1; page <= 20; page++) {
    const batch = await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues/" + number + "/comments?per_page=100&page=" + page);
    if (!Array.isArray(batch)) throw new Error("CANDIDATE_REPORT_INCOMPLETE");
    comments.push(...batch);
    if (batch.length < 100) return comments;
  }
  throw new Error("CANDIDATE_REPORT_INCOMPLETE");
}

async function groupedRelease(token: string, issue: any, sourcePr: number, testedDevSha: string) {
  const marks = (issue.labels || []).map((label: any) => String(label?.name || ""))
    .filter((name: string) => name.startsWith("olympia:replaced-by-"));
  const match = marks.length === 1 && /^olympia:replaced-by-([1-9][0-9]*)$/.exec(marks[0]);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isSafeInteger(number)) return null;
  const repository = OWNER + "/" + REPO;
  const api = "/repos/" + repository;
  const read = async (path: string) => {
    try { return await gh(token, api + path); } catch (error) {
      if (error instanceof Error && error.message === "GITHUB_REQUEST_FAILED_404") return null;
      throw error;
    }
  };
  const pr = await read("/pulls/" + number);
  if (!pr || pr.base?.ref !== "main" || pr.base?.repo?.full_name !== repository ||
      pr.head?.repo?.full_name !== repository || !pr.head.ref.startsWith("convergence/") ||
      !/^[a-f0-9]{40}$/.test(pr.head.sha)) return null;
  const manifestAt = (sha: string) => read("/contents/olympia/release-groups/pr-" + number + ".json?ref=" + sha);
  const file = await manifestAt(pr.head.sha);
  if (file?.encoding !== "base64" || !/^[a-f0-9]{40}$/.test(file.sha) || file.size > 65536) return null;
  const manifest = JSON.parse(atob(file.content));
  if (manifest.schema !== "olympia-release-group/v1" || manifest.releasePr !== number || !Array.isArray(manifest.journals)) return null;
  const entries = manifest.journals.filter((j: any) => j.issue === issue.number || j.sourcePr === sourcePr);
  if (entries.length !== 1 || entries[0].issue !== issue.number || entries[0].sourcePr !== sourcePr ||
      entries[0].testedDevSha !== testedDevSha) return null;
  const status = {ready: false, blocked: false, releasePr: number, releaseUrl: "https://github.com/" + repository + "/pull/" + number};
  if (pr.state === "open") return {...status, stage: "group_review", message: "Det här beslutet ingår i den samlade granskningen i #" + number + "."};
  if (!pr.merged || !/^[a-f0-9]{40}$/.test(pr.merge_commit_sha) || (await manifestAt(pr.merge_commit_sha))?.sha !== file.sha) return null;
  const publication = await liveMergePublicationStatus(token, pr.merge_commit_sha);
  if (publication.stage === "failed") return {...status, stage:"failed", blocked:true, liveMergeSha:pr.merge_commit_sha,
    message:"Publiceringen av releasepaket #" + number + " misslyckades."};
  if (!publication.published) return {...status, stage: "group_pending", message: "Paketet är mergat. OLYMPIA väntar på publiceringskvittot."};
  const publishedSha = String(publication.publishedSha || "");
  if (!/^[a-f0-9]{40}$/.test(publishedSha) || (await manifestAt(publishedSha))?.sha !== file.sha) return null;
  const functional = entries[0].functionalVerification;
  const remaining: string[] = [];
  if (functional !== undefined) {
    // A group may declare an individual functional check. Only an observed
    // successful repository run on the served revision discharges it.
    if (!await functionalCheck(token, functional, publishedSha).catch(()=>false))
      remaining.push("Verifiera uppdragets funktionella prov på publicerad LIVE-commit.");
  }
  return {...status, remaining, stage: "group_published", publishedSha, liveMergeSha: pr.merge_commit_sha, releasePrSha: pr.head.sha, reviewedBase: pr.base.sha, message: "Det granskade kodpaketet finns i publicerad LIVE via #" + number + "."};
}
// A release-group membership proves the decision, not the contents of an individual port.
async function mergedDevEvidence(token: string, item: any) {
  const api = "/repos/" + OWNER + "/" + REPO;
  const [ci, deployed] = await Promise.all([
    Promise.all([gh(token, api + "/commits/" + item.head_sha + "/check-runs?per_page=100"),
      gh(token, api + "/commits/" + item.head_sha + "/status")])
      .then(([checks, status]) => assessCi(checks, status, item.head_sha).state).catch(() => "unknown"),
    readPublication("development").then(async manifest => {
      if (manifest.source_sha === item.dev_sha) return true;
      const comparison = await gh(token, api + "/compare/" + item.dev_sha + "..." + manifest.source_sha);
      return comparison.status === "ahead" && comparison.merge_base_commit?.sha === item.dev_sha;
    }).catch(() => false),
  ]);
  return {ci, deployed};
}
async function sourcePublication(token: string, item: any, candidate: CandidateStatus, issue: number, tested: string) {
  const deployed = candidate.publishedSha;
  if (!deployed || !candidate.liveMergeSha) return candidate;
  const grouped = candidate.stage === "group_published";
  const remaining: string[] = [...(candidate.remaining || [])];
  if (grouped) {
    const recordedDecision = candidate.releasePr === groupReceipt.releasePr &&
      candidate.releasePrSha === groupReceipt.reviewedHead && candidate.liveMergeSha === groupReceipt.merge;
    if (!recordedDecision && !(candidate.reviewedBase && candidate.releasePr && candidate.releasePrSha &&
        await claimed(gh, token, "main", candidate.releasePr, candidate.releasePrSha, candidate.reviewedBase)))
      remaining.push("Verifiera releasebeslutet för paketets publicerade version.");
    const live = await immutableTree(token, deployed);
    let matches = deliveredFiles(item.changes, await immutableTree(token, item.dev_sha), live);
    if (!matches && groupReceipt.releasePr === candidate.releasePr && groupReceipt.merge === candidate.liveMergeSha &&
        groupReceipt.reviewedHead === candidate.releasePrSha && groupReceipt.sources.some(s =>
          s.pr === item.pr_number && s.source === item.dev_sha && s.journal === issue && s.tested === tested)) {
      matches = deliveredFiles(item.changes, await immutableTree(token, groupReceipt.published), live);
    }
    if (!matches) {
      // A cherry-picked source can have different full blobs in DEV and LIVE. Verify the
      // journaled, tested port and all of its changed paths in the deployed tree.
      const reports = candidateReports(await candidateComments(token, issue), tested);
      for (const report of reports) {
        const body = String(report.body || "");
        const head = body.match(/^- Release head SHA: ([a-f0-9]{40})$/m)?.[1];
        const tree = body.match(/^- Candidate tree SHA: ([a-f0-9]{40})$/m)?.[1];
        if (!head || !tree || !/^- Status: READY_FOR_(REVIEW|ZEUS_FINAL_APPROVAL)$/m.test(body)) continue;
        const api = "/repos/" + OWNER + "/" + REPO;
        const [commit, inclusion] = await Promise.all([gh(token, api + "/git/commits/" + head),
          gh(token, api + "/compare/" + head + "..." + candidate.releasePrSha)]);
        if (commit.tree?.sha === tree && inclusion.merge_base_commit?.sha === head &&
            ["ahead","identical"].includes(inclusion.status) &&
            deliveredFiles(item.changes, await immutableTree(token, head), live)) { matches = true; break; }
      }
    }
    if (!matches) {
      const sourceTree = await immutableTree(token, item.dev_sha);
      const differing = item.changes.filter((change: any) => !deliveredFiles([change], sourceTree, live));
      remaining.push("Verifiera anpassningen av #" + item.pr_number + " i " + differing.map((c:any)=>c.filename).join(", ") + ".");
    }
  }
  try {
    await verifyRequirements(token, item, {head:{sha:deployed}, base:{sha:deployed}}, item.changes, true);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    remaining.push(requirementMessage(reason) || "Underlaget för individuella releasekrav kunde inte hämtas.");
  }
  return {...candidate, ready:false, blocked:false, published:remaining.length === 0, remaining,
    stage:remaining.length ? "publication_incomplete" : "published",
    message:remaining.length ? remaining.join(" · ") : "Publicerad i LIVE via #" + candidate.releasePr + "."};
}
async function replacementStatus(token: string, pr: any) {
  const labels = (pr.labels || []).filter((label: any) => String(label?.name || "").startsWith("olympia:replaced-by-"));
  const match = labels.length === 1 && /^olympia:replaced-by-([1-9][0-9]*)$/.exec(labels[0].name);
  const number = Number(match && match[1]);
  if (Number.isSafeInteger(number) && number > pr.number) {
    const next = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + number);
    if (next.number === number && next.base?.ref === "main" && (next.state === "open" || next.merged_at))
      return { ready: false, blocked: true, stage: "superseded", replacementPr: number, message: "Ersatt av LIVE-förslag #" + number + "." };
  }
  return { ready: false, blocked: true, stage: "blocked", message: "GitHub: verifiera ersättningsförslagets nummer, målgren och status." };
}

async function verifyCandidate(token: string, item: any, data: any, snapshot?: any) {
  if (!Number.isInteger(data.candidateIssue) || data.candidateIssue < 1 ||
      typeof data.candidateTreeSha !== "string" || !/^[0-9a-f]{40}$/i.test(data.candidateTreeSha) ||
      typeof data.releasePrSha !== "string" || !/^[0-9a-f]{40}$/i.test(data.releasePrSha)) {
    throw new Error("CANDIDATE_INPUT_INVALID");
  }
  const appLogin = snapshot?.appLogin ?? await appBotLogin();
  const issue = snapshot?.issue ?? await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues/" + data.candidateIssue);
  const decisionBody = String(issue.body || "").split("\n### Zeus kommentar")[0];
  if (issue.state !== "open" || issue.pull_request || issue.user?.login !== appLogin ||
      !decisionBody.split("\n").includes("- Ärende-ID: " + item.id) ||
      !decisionBody.includes("- Testad DEV-commit (full SHA): " + data.testedDevSha) ||
      !["- Beslut: PANDORAS ASK", "- Beslut: RELEASEPAKET"].some(value => decisionBody.includes(value))) {
    throw new Error("CANDIDATE_DECISION_MISMATCH");
  }
  const comments = snapshot?.comments ?? await candidateComments(token, data.candidateIssue);
  const report = candidateReports(comments, data.testedDevSha)[0];
  if (!report) throw new Error("CANDIDATE_NOT_READY");
  const body = String(report.body || "");
  const reportTreeMatch = body.match(/- Candidate tree SHA: ([0-9a-f]{40})/i);
  if (!/(?:READY_FOR_REVIEW|READY_FOR_ZEUS_FINAL_APPROVAL)/.test(body) || !reportTreeMatch) {
    throw new Error("CANDIDATE_NOT_READY");
  }
  const reportedHead = body.match(/^- Release head SHA: ([0-9a-f]{40})$/im)?.[1];
  const liveMatch = body.match(/- LIVE rollback baseline: ([0-9a-f]{40})/i);
  const prMatch = body.match(/- Release PR: #(\d+)/);
  if (!liveMatch || !prMatch) throw new Error("CANDIDATE_REPORT_INCOMPLETE");
  const live = await gh(token, "/repos/" + OWNER + "/" + REPO + "/commits/main");
  if (live.sha !== liveMatch[1]) throw new Error("LIVE_BASELINE_CHANGED");
  const development = await gh(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/development");
  const developmentSha = String(development.object?.sha || "");
  if (!/^[0-9a-f]{40}$/i.test(developmentSha)) throw new Error("DEPLOYMENT_MANIFEST_UNVERIFIED");
  await Promise.all([
    verifyPublishedManifest("main", live.sha),
    verifyPublishedManifest("development", developmentSha),
  ]);
  const pr = snapshot?.candidatePr ?? await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + prMatch[1]);
  if (replacementLabel(pr)) throw new Error("CANDIDATE_REPLACEMENT_REGISTERED");
  if (pr.state !== "open" || pr.base?.ref !== "main" || pr.base?.sha !== live.sha ||
      pr.user?.login !== appLogin || pr.draft !== false || pr.mergeable !== true) throw new Error("RELEASE_PR_NOT_VALID");
  if (!String(pr.body || "").includes("Zeus decision journal: #" + data.candidateIssue)) throw new Error("RELEASE_PR_DECISION_MISMATCH");
  const headCommit = await gh(token, "/repos/" + OWNER + "/" + REPO + "/commits/" + pr.head.sha);
  const currentTreeSha = String(headCommit.commit?.tree?.sha || "");
  if (pr.head.sha !== data.releasePrSha || !/^[0-9a-f]{40}$/i.test(currentTreeSha) ||
      currentTreeSha !== data.candidateTreeSha) throw new Error("CANDIDATE_HEAD_CHANGED");
  if (!reportedHead || reportedHead !== pr.head.sha) throw new Error("CANDIDATE_HEAD_UNATTESTED");
  if (currentTreeSha !== reportTreeMatch[1]) throw new Error("CANDIDATE_TREE_MISMATCH");
  const files = await pullFiles(token, pr.number, pr.changed_files);
  const allowedFiles = new Set([...(Array.isArray(item.features) ? item.features : []), "tests/arcane-trophy-room.test.mjs"]);
  if (item.images?.length) allowedFiles.add("olympia/release-manifests/decision-" + data.candidateIssue + ".json");
  const actualFiles = Array.isArray(files) ? files.map((file: any) => String(file.filename || "")) : [];
  if (actualFiles.length !== pr.changed_files || !actualFiles.length || actualFiles.some((filename: string) => !allowedFiles.has(filename)) ||
      files.some((file: any) => file.previous_filename && !allowedFiles.has(file.previous_filename))) {
    throw new Error("CANDIDATE_SCOPE_NOT_ALLOWED");
  }
  const [checks, status] = await Promise.all([
    ghReadWithRetry(token, "/repos/" + OWNER + "/" + REPO + "/commits/" + pr.head.sha + "/check-runs?per_page=100"),
    ghReadWithRetry(token, "/repos/" + OWNER + "/" + REPO + "/commits/" + pr.head.sha + "/status"),
  ]);
  const ci = assessCi(checks, status, pr.head.sha);
  if (ci.state === "pending") throw new Error("CANDIDATE_CI_IN_PROGRESS");
  if (ci.state !== "success") throw new Error("CANDIDATE_CHECKS_NOT_GREEN");
  if (pr.mergeable_state !== "clean") throw new Error("RELEASE_PR_NOT_VALID");
  await verifyRequirements(token, item, pr, files);
  await requireCurrentBaseRule(token);
  return { issue, pr, report, comments, liveSha: live.sha, candidateTreeSha: currentTreeSha };
}
async function verifiedCandidatePreview(token: string, releasePrSha: string) {
  // First reuse any exact-SHA GitHub deployment already verified by OLYMPIA.
  try {
    const deployments = await gh(token, "/repos/" + OWNER + "/" + REPO + "/deployments?sha=" + releasePrSha + "&per_page=100");
    if (Array.isArray(deployments)) {
      for (const deployment of deployments) {
        if (String(deployment.sha || "").toLowerCase() !== releasePrSha.toLowerCase()) continue;
        if (!/preview/i.test(String(deployment.environment || ""))) continue;
        const statuses = await gh(token, "/repos/" + OWNER + "/" + REPO + "/deployments/" + deployment.id + "/statuses?per_page=30");
        if (!Array.isArray(statuses)) continue;
        const status = statuses.slice(0, 1).find((entry: any) => entry.state === "success" && entry.environment_url);
        if (status) {
          const url = trustedCandidatePreviewUrl(status.environment_url);
          if (url && await checkPreview(url, releasePrSha)) return url;
        }
      }
    }
  } catch (_) { /* Try the Cloudflare source of truth below. */ }

  // No GitHub deployment is required when Cloudflare already published the exact SHA.
  // Missing credentials or incomplete metadata always leave LIVE preview locked.
  const apiToken = Deno.env.get("CLOUDFLARE_API_TOKEN");
  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  if (!apiToken || !accountId || !/^[a-f0-9]{40}$/i.test(releasePrSha)) { console.warn("OLYMPIA_PREVIEW_CONFIG_UNAVAILABLE"); return null; }
  try {
    for (let page = 1; page <= 20; page++) {
      const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(accountId) +
        "/pages/projects/alea-crusaders/deployments?env=preview&per_page=20&page=" + page, {
        headers: { Authorization: "Bearer " + apiToken, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        // Cloudflare error codes are non-secret and identify validation errors without exposing credentials.
        let codes: number[] = [];
        try {
          const errorPayload = await response.json();
          if (Array.isArray(errorPayload?.errors)) {
            codes = errorPayload.errors.map((error: any) => Number(error.code)).filter((code: number) => Number.isInteger(code)).slice(0, 3);
          }
        } catch (_) { /* Keep the response body private. */ }
        console.warn("OLYMPIA_PREVIEW_HTTP_STATUS", response.status, "CLOUDFLARE_ERROR_CODES", codes);
        return null;
      }
      const payload = await response.json();
      if (payload?.success !== true || !Array.isArray(payload.result)) { console.warn("OLYMPIA_PREVIEW_RESPONSE_INVALID"); return null; }
      for (const deployment of payload.result) {
        if (deployment.environment !== "preview" || deployment.latest_stage?.status !== "success") continue;
        if (String(deployment.deployment_trigger?.metadata?.commit_hash || "").toLowerCase() !== releasePrSha.toLowerCase()) continue;
        const url = trustedCandidatePreviewUrl(deployment.url);
        if (url && await checkPreview(url, releasePrSha)) return url;
      }
      if (payload.result.length < 20) break;
    }
  } catch (_) { console.warn("OLYMPIA_PREVIEW_REQUEST_FAILED"); }
  return null;
}
function trustedCandidatePreviewUrl(value: unknown): string | null {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || !/^[a-z0-9-]+\.alea-crusaders\.pages\.dev$/i.test(url.hostname) ||
        url.hostname === "alea-crusaders.pages.dev" || url.username || url.password ||
        (url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) return null;
    return url.origin + "/";
  } catch (_) { return null; }
}
const treeCache = new Map<string, Map<string, string>>();
async function immutableTree(token: string, sha: string) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("TREE_UNVERIFIED");
  const cached = treeCache.get(sha);
  if (cached) return cached;
  const data = await gh(token, "/repos/" + OWNER + "/" + REPO + "/git/trees/" + sha + "?recursive=1");
  if (data.truncated !== false || !Array.isArray(data.tree)) throw new Error("TREE_UNVERIFIED");
  const result = new Map<string, string>(data.tree.map((node: any) => [node.path, node.mode + ":" + node.sha]));
  if (treeCache.size >= 8) treeCache.delete(treeCache.keys().next().value!);
  treeCache.set(sha, result);
  return result;
}
async function earlierPublication(token: string, reports: any[], item: any, issue: number, tested: string, login: string) {
  const api = "/repos/" + OWNER + "/" + REPO;
  const seen = new Set<string>();
  for (const report of reports) {
    const body = String(report.body || "");
    const number = body.match(/^- Release PR: #([1-9][0-9]*) · /m)?.[1];
    if (!number || seen.has(number) || !/^- Status: READY_FOR_(REVIEW|ZEUS_FINAL_APPROVAL)$/m.test(body)) continue;
    const pr = await gh(token, api + "/pulls/" + number);
    if (!pr.merged) { seen.add(number); continue; }
    const head = await gh(token, api + "/git/commits/" + pr.head.sha);
    if (!publicationReceipt(body, item.pr_number, issue, tested, pr, login, head.tree?.sha)) continue;
    const actual = await liveMergePublicationStatus(token, pr.merge_commit_sha);
    if (actual.published) return { ready: false, blocked: false, published: true, stage: "published",
      releasePr: pr.number, releaseUrl: pr.html_url, liveMergeSha: pr.merge_commit_sha,
      publishedSha: actual.publishedSha, message: "En tidigare kandidat från samma beslut har verifierats i publicerad LIVE." };
  }
  return null;
}
async function publishedSibling(token: string, journals: any[], item: any, current: number, tested: string, login: string) {
  for (const issue of journals) {
    if (issue.number === current || issue.pull_request || issue.user?.login !== login) continue;
    const lines = String(issue.body || "").split("\n### Zeus kommentar")[0].split("\n");
    if (!lines.includes("- Ärende-ID: " + item.id) || !lines.includes("- Testad DEV-commit (full SHA): " + tested) ||
        !lines.some(line => ["- Beslut: PANDORAS ASK", "- Beslut: RELEASEPAKET"].includes(line))) continue;
    const reports = candidateReports(await candidateComments(token, issue.number), tested);
    const result = await earlierPublication(token, reports, item, issue.number, tested, login);
    if (result) return result;
  }
  return null;
}
async function reconcileFailure(token: string, item: any, body: string, issue: number) {
  const api = "/repos/" + OWNER + "/" + REPO;
  const branch = await gh(token, api + "/git/ref/heads/main");
  const live = await readPublication("main");
  if (live.source_sha !== branch.object.sha) throw new Error("DEPLOYMENT_MANIFEST_UNVERIFIED");
  const receipt = [currentIntegrated, integrated].find(r => live.source_sha === r.published &&
    r.sources.some(entry => entry.pr === item.pr_number && entry.source === item.dev_sha));
  if (receipt) {
    const commit = await gh(token, api + "/git/commits/" + live.source_sha);
    if (integratedSource(receipt, live.source_sha, commit.tree?.sha, item.pr_number, item.dev_sha))
      return { ready: false, blocked: false, stage: "content_present", reasonCode: "SOURCE_DELTA_IN_LIVE",
        message: "Den granskade källändringen ger ingen ny kod på publicerad LIVE. Kontrollera externa resurser och releasehistorik före en ny kandidat.",
        publishedSha: live.source_sha };
  }
  if (item.changes?.length && deliveredFiles(item.changes, await immutableTree(token, item.dev_sha), await immutableTree(token, live.source_sha))) {
    return { ready: false, blocked: false, stage: "content_present", reasonCode: "SOURCE_FILES_IN_LIVE",
      message: "Alla berörda filer matchar publicerad LIVE. Granska migrationer, resurser och releasekoppling före en ny kandidat.",
      publishedSha: live.source_sha };
  }
  const baseline = body.match(/^- LIVE rollback baseline: ([a-f0-9]{40})$/m)?.[1];
  const runId = body.match(/^- Workflow run: https:\/\/github\.com\/lindkvistfoto-dot\/alea-crusaders\/actions\/runs\/([1-9][0-9]*)$/m)?.[1];
  let failedStep = "";
  if (runId && /^- Felorsak: Se första felande kontrollen/m.test(body)) {
    const run = await workflowEvidence(token, api + "/actions/runs/" + runId);
    if (run.path === ".github/workflows/olympia-release-candidate.yml" && run.head_branch === "olympia/release-requests/decision-" + issue) {
      const jobs = await workflowEvidence(token, api + "/actions/runs/" + runId + "/attempts/" + run.run_attempt + "/jobs?per_page=100");
      failedStep = jobs.jobs?.flatMap((j: any) => j.steps || []).find((step: any) => step.conclusion === "failure")?.name || "";
    }
  }
  const changed = baseline && baseline !== live.source_sha;
  return { historicalFailure: Boolean(changed), failedStep, checkedBase: live.source_sha,
    nextAction: changed ? "Den tidigare körningen använde en äldre LIVE-bas. Verifiera om kandidaten från samma DEV-beslut." :
      "Kontrollera orsaken och kör om kandidatkontrollen efter rättning." };
}
async function inspectCandidate(token: string, item: any, issueNumber: number, testedDevSha: string): Promise<CandidateStatus> {
  const appLogin = await appBotLogin();
  const issue = await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues/" + issueNumber);
  const decisionBody = String(issue.body || "").split("\n### Zeus kommentar")[0];
  if (issue.pull_request || issue.user?.login !== appLogin ||
      !decisionBody.split("\n").includes("- Ärende-ID: " + item.id) ||
      !decisionBody.includes("- Testad DEV-commit (full SHA): " + testedDevSha) ||
      !["- Beslut: PANDORAS ASK", "- Beslut: RELEASEPAKET"].some(value => decisionBody.includes(value))) {
    throw new Error("CANDIDATE_DECISION_MISMATCH");
  }
  if (withdrawnJournal(issue)) return withdrawnCandidate;
  const comments = await candidateComments(token, issueNumber);
  const reports = candidateReports(comments, testedDevSha);
  const report = reports[0];
  if (!report) {
    const path = "olympia/release-requests/decision-" + issueNumber;
    const repository = "/repos/" + OWNER + "/" + REPO;
    try {
      const ref = await gh(token, repository + "/git/ref/heads/" + encodeURIComponent(path));
      const head = ref.object?.sha;
      if (!/^[0-9a-f]{40}$/.test(head || "")) throw new Error("RELEASE_REQUEST_REF_UNVERIFIED");
      const file = await gh(token, repository + "/contents/" + path + ".json?ref=" + head);
      const order = JSON.parse(atob(file.content));
      if (file.encoding !== "base64" || order.schema !== "olympia-release-request/v1" ||
          order.issueNumber !== issueNumber || order.itemId !== item.id || order.prNumber !== item.pr_number ||
          order.testedDevSha !== testedDevSha || order.decision !== "pandoras_ask")
        throw new Error("RELEASE_REQUEST_IDEMPOTENCY_MISMATCH");
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "GITHUB_REQUEST_FAILED_404") throw error;
      return {ready: false, blocked: true, stage: "blocked", reasonCode: "CANDIDATE_REQUEST_INCOMPLETE",
        message: "Beslutet finns men byggbeställningen saknas. Samma journal kan återupptas."};
    }
    return { ready: false, blocked: false, stage: "preparing", message: "Byggbeställningen är verifierad. Kandidatkontrollen har ännu inte rapporterat resultat." };
  }
  const body = String(report.body || "");
  if (reports.length > 1 && !/^- Status: READY_FOR_(REVIEW|ZEUS_FINAL_APPROVAL)$/m.test(body)) {
    const published = await earlierPublication(token, reports.slice(1), item, issueNumber, testedDevSha, appLogin);
    if (published) return published;
  }
  if (/^- Status: BUILDING$/m.test(body)) {
    const id = body.match(/^- Workflow run ID: ([1-9][0-9]*)$/m)?.[1];
    const run = id && await gh(token, "/repos/" + OWNER + "/" + REPO + "/actions/runs/" + id);
    if (!run || run.path !== ".github/workflows/olympia-release-candidate.yml" ||
        run.head_branch !== "olympia/release-requests/decision-" + issueNumber)
      return { ready: false, blocked: true, stage: "blocked", message: "GitHub: verifiera kandidatens byggkörning och beslutsgren." };
    if (run.status !== "completed") return { ready: false, blocked: false, stage: "building", message: "GitHub Actions bygger kandidaten från det registrerade beslutet." };
    if (run.conclusion === "cancelled") return { ready: false, blocked: true, stage: "cancelled", message: "GitHub Actions avbröt kandidatbygget." };
    return { ready: false, blocked: true, stage: "failed", reasonCode: "CANDIDATE_WORKFLOW_BLOCKED", message: "Kandidatbygget avslutades utan verifierad slutrapport. Kontrollera körningen och återuppta vid behov." };
  }
  const blocked = body.includes("- Status: BLOCKED");
  const treeMatch = body.match(/- Candidate tree SHA: ([0-9a-f]{40})/i);
  const runMatch = body.match(/- Workflow run: (https:\/\/[^\s]+)/i);
  const candidatePrMatch = body.match(/- Release PR: #(\d+) · (https:\/\/[^\s]+)/i);
  let releasePrSha: string | null = null;
  let releasePrTreeSha: string | null = null;
  let candidatePr: any = null;
  if (candidatePrMatch) {
    try {
      candidatePr = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + candidatePrMatch[1]);
      releasePrSha = String(candidatePr.head?.sha || "") || null;
      if (releasePrSha) {
        const headCommit = await gh(token, "/repos/" + OWNER + "/" + REPO + "/commits/" + releasePrSha);
        releasePrTreeSha = String(headCommit.commit?.tree?.sha || "") || null;
      }
    } catch (_error) { releasePrSha = null; releasePrTreeSha = null; }
  }
  if (!/(?:READY_FOR_REVIEW|READY_FOR_ZEUS_FINAL_APPROVAL)/.test(body) || !treeMatch) {
    if (blocked) {
      const prerequisite = await checkLiveBaseDependencies(token, item);
      if (prerequisite) return { ...prerequisite, priorFailure: body.match(/^- Felorsak:\s*(.+)$/m)?.[1], candidateRunUrl: runMatch?.[1] || null };
    }
    const evidence = blocked ? await reconcileFailure(token, item, body, issueNumber) : null;
    if (evidence?.stage === "content_present") return evidence;
    const blockedReasonMatch = body.match(/^- Felorsak:\s*(.+)$/im);
    return {
      ready: false,
      blocked,
      ...evidence,
      stage: blocked ? (evidence?.historicalFailure ? "stale" : "blocked") : "verifying",
      reasonCode: blocked ? "CANDIDATE_WORKFLOW_BLOCKED" : "CANDIDATE_NOT_READY",
      message: blocked ? "BLOCKERAD – LIVE-kandidat kunde inte skapas. Felorsak: " + (blockedReasonMatch?.[1]?.trim() || "Se felande kontroll i workflowloggen.") : "Kandidaten väntar på verifierad releasekontroll.",
      candidateRunUrl: runMatch?.[1] || null,
      releasePr: candidatePrMatch ? Number(candidatePrMatch[1]) : null,
      releasePrNotCreated: body.includes("- Release PR: #unknown · not created"),
      releaseUrl: candidatePrMatch?.[2] || null,
      releasePrSha,
    };
  }
  const sourcePrNumber = Number(String(item.id || "").match(/^PR-([1-9][0-9]*)$/)?.[1] || 0);
  const sourcePrLine = String(candidatePr?.body || "").match(/^- Source DEV PRs: (.+)$/m)?.[1] || "";
  const mergedReleaseIsForThisCandidate = Boolean(
    candidatePr?.merged_at &&
    candidatePr.base?.ref === "main" &&
    candidatePr.user?.login === appLogin &&
    candidatePr.head?.sha === releasePrSha &&
    candidatePr.merge_commit_sha &&
    sourcePrNumber > 0 &&
    sourcePrLine.split(/\s*,\s*/).includes("#" + sourcePrNumber) &&
    String(candidatePr.body || "").includes("Zeus decision journal: #" + issueNumber) &&
    releasePrTreeSha === treeMatch[1]
  );
  if (mergedReleaseIsForThisCandidate && candidatePrMatch) {
    const publication = await liveMergePublicationStatus(token, String(candidatePr.merge_commit_sha));
    if (publication.onMain) {
      return {
        ready: false,
        published: publication.published,
        stage: publication.stage, publishedSha: publication.publishedSha,
        blocked: publication.stage === "failed",
        message: publication.published ? "Publicerad i LIVE · verifierad." : publication.stage === "failed" ? "Pages-publiceringen misslyckades. Kontrollera deploykörningen och senast publicerad commit." : "LIVE-merge genomförd; inväntar verifierad Pages-publicering.",
        candidateTreeSha: treeMatch[1],
        releasePr: Number(candidatePrMatch[1]),
        releaseUrl: candidatePrMatch[2],
        releasePrSha,
        liveMergeSha: String(candidatePr.merge_commit_sha),
      };
    }
  }
  try {
    if (replacementLabel(candidatePr)) return await replacementStatus(token, candidatePr);
    if (candidatePr?.state === "closed" && !candidatePr.merged_at)
      return { ready: false, blocked: true, stage: "cancelled", message: "Avbruten. Kandidatens PR är stängd utan merge." };
    if (!releasePrSha || !releasePrTreeSha) throw new Error("CANDIDATE_HEAD_CHANGED");
    const verified = await verifyCandidate(token, item, {
      candidateIssue: issueNumber,
      candidateTreeSha: releasePrTreeSha,
      releasePrSha,
      testedDevSha,
    }, { appLogin, issue, comments, candidatePr });
    const prMatch = String(report.body || "").match(/- Release PR: #(\d+) · (https:\/\/[^\s]+)/i);
    if (!prMatch) throw new Error("CANDIDATE_REPORT_INCOMPLETE");
    const previewUrl = await readPreviewReceipt(verified.comments, verified.pr.head.sha, verified.pr.number) ||
      await verifiedCandidatePreview(token, verified.pr.head.sha);
    if (!previewUrl) throw new Error("CANDIDATE_PREVIEW_UNVERIFIED");
    const permission = await githubToken("final_approval");
    if (await claimed(gh, permission, "main", verified.pr.number, verified.pr.head.sha, verified.liveSha)) throw new Error("DECISION_ALREADY_CLAIMED");
    return {
      readinessVersion: 3, stage: "ready_for_approval",
      ready: true,
      blocked: false,
      message: "Redo för LIVE – releaseförslag verifierat.",
      candidateTreeSha: verified.candidateTreeSha,
      releasePr: Number(prMatch[1]),
      releaseUrl: prMatch[2],
      releasePrSha: verified.pr.head.sha,
      previewUrl,
      candidateRunUrl: runMatch?.[1] || null,
      liveSha: verified.liveSha,
    };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "LIVE_BASELINE_CHANGED" || code === "CANDIDATE_HEAD_UNATTESTED") {
      const prerequisite = await checkLiveBaseDependencies(token, item);
      if (prerequisite) return { ...prerequisite, releasePr: candidatePr?.number, candidateRunUrl: runMatch?.[1] || null };
    }
    if (["LIVE_BASELINE_CHANGED", "CANDIDATE_HEAD_UNATTESTED"].includes(code) &&
        [currentIntegrated, integrated].some(r => r.sources.some(entry => entry.pr === item.pr_number))) {
      const state = await reconcileFailure(token, item, body, issueNumber);
      if (state.stage === "content_present") return { ...state, releasePr: candidatePr?.number };
    }
    const transientReadFailure = isTransientCandidateReadError(code);
    console.warn("OLYMPIA candidate verification failed", JSON.stringify({ code: code || "UNKNOWN" }));
    const messages: Record<string, string> = {
      GITHUB_RATE_LIMITED: "GitHub API-begränsningen hindrar CI-verifiering just nu. LIVE-beslut är låsta; försök igen senare.",
      GITHUB_REQUEST_FAILED_NETWORK: "GitHub API kunde inte nås under CI-verifieringen. LIVE-beslut är låsta; uppdatera status och försök igen.",

      DECISION_ALREADY_CLAIMED: "Beslut finns redan. Kontrollera PR och beslutsjournal före ny release.",
      CANDIDATE_NOT_READY: "Kandidatrapporten är inte klar. LIVE är oförändrat.",
      CANDIDATE_REPORT_INCOMPLETE: "Kandidatrapporten saknar nödvändiga uppgifter.",
      LIVE_BASE_PROTECTION_UNVERIFIED: "OLYMPIA spärrar LIVE-godkännandet här tills en administratör aktiverar obligatorisk check och uppdaterad gren vid merge till main.",
      LIVE_BASELINE_CHANGED: "LIVE har ändrats sedan kandidaten skapades. En ny kandidat behövs.",
      RELEASE_PR_NOT_VALID: "Releaseförslaget är inte öppet, mergebart och verifierat mot main.",
      CANDIDATE_CI_IN_PROGRESS: "Förslaget kan granskas på GitHub. Godkännande väntar på avslutad CI.",
      CANDIDATE_REPLACEMENT_REGISTERED: "En ersättning har registrerats på GitHub. Granska ersättningsförslaget.",
      CANDIDATE_CHECKS_NOT_GREEN: "Releaseförslagets CI-kontroller är inte godkända.",
      CANDIDATE_STATUS_NOT_GREEN: "Releaseförslagets statuskontroller är inte godkända.",
      RELEASE_PR_DECISION_MISMATCH: "Releaseförslaget pekar på ett annat Zeus-beslut.",
      CANDIDATE_HEAD_CHANGED: "Releaseförslaget har ändrats. Aktuell SHA och dess kontroller måste hämtas igen.",
      CANDIDATE_HEAD_UNATTESTED: "Kandidatrapporten saknar verifierad aktuell PR-commit. Kör om kandidatbygget från beslutsjournalen.",
      CANDIDATE_TREE_MISMATCH: "Releaseförslagets kod avviker från den testade kandidaten.",
      DEPLOYMENT_MANIFEST_UNVERIFIED: "Aktuell DEV- eller LIVE-publicering kunde inte verifieras.",
      CANDIDATE_PREVIEW_UNVERIFIED: "Cloudflare kunde inte verifiera preview-manifestet för kandidatens commit. Kontrollera preview-bygget.",
      CANDIDATE_SCOPE_NOT_ALLOWED: "Kandidaten innehåller ändringar utanför ärendets källomfattning.",
      GITHUB_REQUEST_FAILED_403: "GitHub nekade åtkomst till kandidatens CI-kontroller. LIVE-beslut är låsta.",
      GITHUB_APP_TOKEN_FAILED_422: "GitHub avvisade skapandet av en installations-token. LIVE-beslut är låsta tills åtkomsten kan verifieras.",
      GITHUB_REQUEST_FAILED_429: "GitHub CI-kontrollerna är tillfälligt begränsade (429). LIVE-beslut är låsta; försök igen senare.",
      GITHUB_REQUEST_FAILED_502: "GitHub CI-kontrollerna är tillfälligt otillgängliga (502). LIVE-beslut är låsta; försök igen.",
      GITHUB_REQUEST_FAILED_503: "GitHub CI-kontrollerna är tillfälligt otillgängliga (503). LIVE-beslut är låsta; försök igen.",
      GITHUB_REQUEST_FAILED_504: "GitHub CI-kontrollerna svarade inte i tid (504). LIVE-beslut är låsta; försök igen.",
    };
    return {
      ready: false,
      blocked: !transientReadFailure && code !== "CANDIDATE_CI_IN_PROGRESS",
      stage: code === "CANDIDATE_CI_IN_PROGRESS" ? "ready_for_review" : code === "LIVE_BASELINE_CHANGED" ? "stale" : code === "DECISION_ALREADY_CLAIMED" ? "approved" :
        transientReadFailure ? "verifying" : "blocked",
      reasonCode: code || "CANDIDATE_VERIFICATION_FAILED",
      message: requirementMessage(code) || messages[code] || "Kandidaten kunde inte verifieras. LIVE är oförändrat.",
      ...(code === "LIVE_BASE_PROTECTION_UNVERIFIED" && candidatePr && releasePrSha ? {
        previewUrl: await readPreviewReceipt(comments, releasePrSha, candidatePr.number),
        releasePr: candidatePr.number,
      } : {}),
      candidateTreeSha: releasePrTreeSha,
      releasePrSha,
      candidateRunUrl: runMatch?.[1] || null,
    };
  }
}

function title(item: any, decision: string) {
  const label: Record<string, string> = {
    accept: "ACCEPTANS",
    pandoras_ask: "PANDORAS ASK",
    release_package: "RELEASEPAKET",
    karon: "AVVAKTA · TILL KARON",
    needs_fix: "BEHÖVER RÄTTAS",
    final_approval: "LIVE APPROVAL",
  };
  return "[OLYMPIA " + label[decision] + "] " + item.id + " · " + item.title;
}
async function fetchActiveCandidateParents(token: string, botLogin: string) {
  const repoPath = "/repos/" + OWNER + "/" + REPO;
  const query = new URLSearchParams({
    q: "repo:" + OWNER + "/" + REPO + " is:issue is:open PANDORAS",
    per_page: "100",
  });
  const candidateIssues: any[] = [];
  let candidateIssueTotal = 0;
  for (let page = 1; page <= 10; page++) {
    query.set("page", String(page));
    const search = await ghReadWithRetry(token, "/search/issues?" + query.toString());
    if (!Array.isArray(search.items)) throw new Error("GITHUB_CANDIDATE_SEARCH_INVALID");
    candidateIssueTotal = Number(search.total_count || 0);
    candidateIssues.push(...search.items);
    if (search.items.length < 100) break;
    if (page === 10 && candidateIssues.length < candidateIssueTotal) {
      throw new Error("GITHUB_CANDIDATE_SEARCH_INCOMPLETE");
    }
  }
  const parentNumbers = [...new Set(candidateIssues
    .filter((issue: any) => !issue.pull_request && issue.user?.login === botLogin &&
      String(issue.body || "").split("\n### Zeus kommentar")[0].includes("- Beslut: PANDORAS ASK"))
    .map((issue: any) => Number(String(issue.body || "").match(/^- Ärende-ID: PR-([1-9][0-9]*)$/m)?.[1] || 0))
    .filter((number: number) => Number.isSafeInteger(number) && number > 0))];
  const parents: any[] = [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, parentNumbers.length) }, async () => {
    while (cursor < parentNumbers.length) {
      const number = parentNumbers[cursor++];
      const pr = await ghReadWithRetry(token, repoPath + "/pulls/" + number);
      if (pr.state === "closed" && pr.merged_at && pr.base?.ref === "development") {
        parents.push({ ...pr, liveCandidateActive: true, hasBaseDependencies: hasBaseDependencies("PR-" + number) });
      }
    }
  });
  await Promise.all(workers);
  parents.sort((a: any, b: any) => Date.parse(b.updated_at || "") - Date.parse(a.updated_at || ""));
  return parents;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const response = await handleRequest(req);
  if (origin && isAllowedOrigin(origin)) response.headers.set("Access-Control-Allow-Origin", origin);
  return response;
});

async function handleRequest(req: Request): Promise<Response> {
  const requestStartedAt = performance.now();
  if (req.method === "OPTIONS") {
    const origin = req.headers.get("Origin");
    if (!origin || !isAllowedOrigin(origin)) return new Response(null, { status: 403, headers: { Vary: "Origin" } });
    return new Response("ok", { headers: { ...responseHeaders, "Access-Control-Allow-Origin": origin } });
  }
  if (req.method !== "POST") return fail("Endast POST stöds.", 405);
  if (!isAllowedOrigin(req.headers.get("Origin") || "")) return fail("Origin nekad.", 403);

  try {
    const auth = req.headers.get("Authorization") || "";
    const bearer = auth.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer) return fail("Logga in i ALEA DEV för att registrera beslut.", 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const allowedEmail = Deno.env.get("OLYMPIA_ZEUS_EMAIL")?.trim().toLowerCase();
    if (supabaseUrl !== "https://wkiuyklzzroavclnsxna.supabase.co" || !supabaseKey || !allowedEmail) return fail("Zeus-autentisering är inte konfigurerad i DEV.", 503);
    const fetchWithDeadline = (timeoutMs: number): typeof fetch => (input, init) => {
      const deadline = AbortSignal.timeout(timeoutMs);
      const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
      return fetch(input, { ...init, signal });
    };
    const boundedFetch = fetchWithDeadline(8000);
    const client = createClient(supabaseUrl, supabaseKey, {
      global: { fetch: fetchWithDeadline(15000) }, auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await client.auth.getUser(bearer).catch(() => ({
      data: { user: null }, error: { status: 503 },
    }));
    if (authError) {
      if ([401, 403].includes(Number(authError.status)) ||
          (Number(authError.status) === 400 && "code" in authError &&
            ["bad_jwt", "session_not_found", "session_expired"].includes(String(authError.code))))
        return fail("Supabase Auth avvisade inloggningen (401).", 401);
      console.warn("OLYMPIA identity check unavailable", {
        upstreamStatus: Number(authError.status) || null,
        elapsedMs: Math.round(performance.now() - requestStartedAt),
      });
      return fail("Supabase Auth är tillfälligt otillgängligt (503). Försök igen.", 503);
    }
    const user = authData?.user;
    if (!user || !user.email_confirmed_at || user.email?.toLowerCase() !== allowedEmail) {
      return fail("Kontot är inte auktoriserat att fatta OLYMPIA-beslut.", 403);
    }
    const ideaClient = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: auth }, fetch: boundedFetch },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const data = await req.json();
    if (!data || typeof data !== "object") return fail("Ogiltig begäran.", 400);
    const previewReadOnly = PR_PREVIEW_ORIGIN.test(req.headers.get("Origin") || "");
    if (previewReadOnly && !["session_check", "system_alert_list", "idea_list", "current_refs", "deployment_check", "publication_status",
        "pull_request_list", "pull_request_candidate_parents", "pull_request_history", "pull_request_status", "candidate_check", "auto_candidate_diagnostics"].includes(data.action))
      return fail("Förhandsvisningen har läsbehörighet. Öppna OLYMPIA i publicerad DEV för att fatta beslut.", 403);
    const requestId = typeof data.diagnostics?.requestId === "string" && /^[a-zA-Z0-9-]{8,80}$/.test(data.diagnostics.requestId)
      ? data.diagnostics.requestId
      : "untracked";
    console.info("OLYMPIA request received", JSON.stringify({ requestId, action: String(data.action || "unknown"), authElapsedMs: Math.round(performance.now() - requestStartedAt) }));
    if (data.action === "session_check") return json({ ok: true });
    if (data.action === "system_alert_list" || data.action === "system_alert_ack") {
      const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!serviceRoleKey) return fail("OLYMPIA alert storage is not configured.", 503);
      const alertClient = createClient(supabaseUrl, serviceRoleKey, {
        global: { fetch: boundedFetch },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      if (data.action === "system_alert_list") {
        const [alertsResult, healthResult] = await Promise.all([
          alertClient.from("olympia_system_alerts").select("*").order("occurred_at", { ascending: false }).limit(100),
          alertClient.from("olympia_system_health").select("*").order("updated_at", { ascending: false }).limit(20),
        ]);
        if (alertsResult.error || healthResult.error) return fail("OLYMPIA alert data could not be read.", 503);
        return json({ ok: true, alerts: alertsResult.data || [], health: healthResult.data || [] });
      }
      const alertId = String(data.alert_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(alertId)) return fail("Ogiltigt larm-ID.", 400);
      const { data: alert, error: ackError } = await alertClient.rpc("olympia_system_alert_ack", {
        alert_id: alertId, actor_id: user.id,
      });
      if (ackError || !alert?.id) return fail("Larmet kunde inte kvitteras.", 409);
      return json({ ok: true, alert });
    }
    if (String(data.action || "").startsWith("idea_")) {
      const table = ideaClient.from("olympia_ideas");
      const statuses = new Set(["idea_bank", "to_process", "in_olympia", "done"]);
      const classifications = new Set(["fully_handled", "partially_handled", "not_handled", "superseded", "uncertain"]);
      const canonicalPr = (pr: any) => {
        const number = Number(pr?.number);
        if (!Number.isSafeInteger(number) || number < 1 || !classifications.has(String(pr?.classification || "")) ||
            !String(pr?.purpose || "").trim() || !String(pr?.recommendation || "").trim() ||
            String(pr.purpose).length > 2000 || String(pr.remaining_need || "").length > 4000 || String(pr.recommendation).length > 2000) {
          throw new Error("HISTORICAL_PR_INVALID");
        }
        return { number, url: "https://github.com/" + OWNER + "/" + REPO + "/pull/" + number,
          purpose: String(pr.purpose).trim(), classification: pr.classification,
          remaining_need: String(pr.remaining_need || "").trim(), recommendation: String(pr.recommendation).trim(), hidden: pr.hidden === true };
      };
      const eventFor = (action: string, actor: string, changes: Record<string, unknown>) => ({ action, actor, at: new Date().toISOString(), changes });
      const checkedIdea = (value: any) => {
        if (!value || typeof value !== "object" || !String(value.title || "").trim() || String(value.title).trim().length > 160 ||
            String(value.description || "").length > 4000 || !Array.isArray(value.historical_prs) || value.historical_prs.length > 38 ||
            !statuses.has(String(value.status || "idea_bank"))) throw new Error("IDEA_INPUT_INVALID");
        const prs = value.historical_prs.map(canonicalPr);
        if (new Set(prs.map((pr: any) => pr.number)).size !== prs.length) throw new Error("DUPLICATE_HISTORICAL_PR");
        const priority = Number(value.priority ?? 2);
        if (!Number.isInteger(priority) || priority < 1 || priority > 3) throw new Error("IDEA_INPUT_INVALID");
        return { title: String(value.title).trim(), description: String(value.description || "").trim(), priority, historical_prs: prs };
      };
      const errorText = (error: any) => {
        const code = String(error?.message || "");
        const databaseCode = String(error?.code || "");
        if (databaseCode === "PGRST205" || /could not find the table ['\"]public\.olympia_ideas['\"] in the schema cache/i.test(code)) {
          return fail("UPPSLAG-tabellen saknas i DEV-databasen. Databasmigrationen behöver driftsättas.", 503);
        }
        if (databaseCode === "42501" || /row-level security|permission denied for table/i.test(code)) {
          return fail("Zeus saknar administratörsbehörighet för UPPSLAG i DEV.", 403);
        }
        const messages: Record<string, string> = {
          IDEA_INPUT_INVALID: "Kontrollera rubrik, beskrivning och uppslagets PR-underlag.",
          HISTORICAL_PR_INVALID: "Varje historisk PR behöver nummer, syfte, klassning och rekommenderad åtgärd.",
          DUPLICATE_HISTORICAL_PR: "Samma historiska PR får bara kopplas en gång per uppslag.",
          IDEA_NOT_FOUND: "Uppslaget finns inte längre. Uppdatera sidan.",
          IDEA_CHANGED: "Uppslaget har ändrats i en annan vy. Läs in det igen innan du sparar.",
          HISTORICAL_PR_PROTECTED: "Historiska PR-kopplingar kan inte tas bort.",
          IDEA_DELETE_PROTECTED: "Historiska uppslag får inte raderas.",
          ACTIVE_PR_INVALID: "Välj en öppen PR mot development som aktivt utvecklingsärende.",
          ACTIVE_PR_ALREADY_REGISTERED: "Den aktiva PR:n finns redan som historisk PR på detta uppslag.",
          IMPORT_UNVERIFIED: "Importfilen behöver vara CLEAN OLYMPUS 2026-11-03, innehålla exakt 38 unika PR:ar och bekräftas efter granskning.",
          LIVE_NOT_VERIFIED: "LIVE-publicering har inte verifierats. Uppslaget är oförändrat.",
        };
        console.error("OLYMPIA UPPSLAG request failed", code.slice(0, 100));
        return fail(messages[code] || "UPPSLAG kunde inte spara ändringen. Kontrollera anslutningen och försök igen.", code === "IDEA_CHANGED" ? 409 : 400);
      };
      try {
        if (data.action === "idea_list") {
          const { data: rows, error } = await table.select("*").order("updated_at", { ascending: false });
          if (error) throw error;
          const ideas = Array.isArray(rows) ? rows : [];
          const hiddenPrNumbers = [...new Set(ideas.flatMap((idea: any) => (idea.historical_prs || []).filter((pr: any) => pr.hidden).map((pr: any) => Number(pr.number))))];
          return json({ ok: true, ideas, hiddenPrNumbers });
        }
        if (data.action === "idea_save") {
          const input = checkedIdea({ ...data, status: "idea_bank" });
          if (data.id) {
            const { data: current, error: readError } = await table.select("*").eq("id", data.id).maybeSingle();
            if (readError) throw readError;
            if (!current) throw new Error("IDEA_NOT_FOUND");
            if (current.updated_at !== data.expectedUpdatedAt) throw new Error("IDEA_CHANGED");
            if (current.status === "in_olympia" || current.status === "done") throw new Error("IDEA_CHANGED");
            if ((current.historical_prs || []).length && input.historical_prs.length < current.historical_prs.length) throw new Error("HISTORICAL_PR_PROTECTED");
            const history = [...(Array.isArray(current.history) ? current.history : []), eventFor("edit", user.id, { title: input.title, description: input.description, historical_pr_count: input.historical_prs.length })];
            const { data: saved, error } = await table.update({ ...input, history, updated_by: user.id, updated_at: new Date().toISOString() }).eq("id", current.id).eq("updated_at", current.updated_at).select("*").single();
            if (error) throw error;
            return json({ ok: true, idea: saved });
          }
          const now = new Date().toISOString();
          const row = { ...input, status: "idea_bank", active_pr_number: null, completed_at: null, created_by: user.id, updated_by: user.id, created_at: now, updated_at: now, history: [eventFor("created", user.id, { title: input.title })] };
          const { data: saved, error } = await table.insert(row).select("*").single();
          if (error) throw error;
          return json({ ok: true, idea: saved });
        }
        if (data.action === "idea_delete") {
          const { data: current, error: readError } = await table.select("*").eq("id", data.id).maybeSingle();
          if (readError) throw readError;
          if (!current) throw new Error("IDEA_NOT_FOUND");
          if (current.updated_at !== data.expectedUpdatedAt) throw new Error("IDEA_CHANGED");
          if ((current.historical_prs || []).length || current.import_source || current.active_pr_number) throw new Error("IDEA_DELETE_PROTECTED");
          const { error } = await table.delete().eq("id", current.id).eq("updated_at", current.updated_at);
          if (error) throw error;
          return json({ ok: true, deletedId: current.id });
        }
        if (data.action === "idea_set_status") {
          if (!statuses.has(data.status) || data.status === "done" || data.status === "in_olympia") return fail("Välj Idébank eller Att bearbeta. Pågående och genomfört kräver särskild verifiering.", 400);
          const { data: current, error: readError } = await table.select("*").eq("id", data.id).maybeSingle();
          if (readError) throw readError;
          if (!current) throw new Error("IDEA_NOT_FOUND");
          if (current.updated_at !== data.expectedUpdatedAt) throw new Error("IDEA_CHANGED");
          const { data: saved, error } = await table.update({ status: data.status, active_pr_number: null, completed_at: null,
            history: [...(current.history || []), eventFor("status_changed", user.id, { from: current.status, to: data.status })], updated_by: user.id, updated_at: new Date().toISOString() })
            .eq("id", current.id).eq("updated_at", current.updated_at).select("*").single();
          if (error) throw error;
          return json({ ok: true, idea: saved });
        }
        if (data.action === "idea_activate") {
          const number = Number(data.activePrNumber);
          if (!Number.isSafeInteger(number) || number < 1) throw new Error("ACTIVE_PR_INVALID");
          const { data: current, error: readError } = await table.select("*").eq("id", data.id).maybeSingle();
          if (readError) throw readError;
          if (!current) throw new Error("IDEA_NOT_FOUND");
          if (current.updated_at !== data.expectedUpdatedAt) throw new Error("IDEA_CHANGED");
          if ((current.historical_prs || []).some((pr: any) => Number(pr.number) === number)) throw new Error("ACTIVE_PR_ALREADY_REGISTERED");
          const token = await githubToken("pull_request_list");
          const pr = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + number);
          if (pr.state !== "open" || pr.base?.ref !== "development" || pr.draft) throw new Error("ACTIVE_PR_INVALID");
          const { data: saved, error } = await table.update({ status: "in_olympia", active_pr_number: number, completed_at: null,
            history: [...(current.history || []), eventFor("activated", user.id, { active_pr_number: number, url: pr.html_url })], updated_by: user.id, updated_at: new Date().toISOString() })
            .eq("id", current.id).eq("updated_at", current.updated_at).select("*").single();
          if (error) throw error;
          return json({ ok: true, idea: saved, pullRequest: { number, url: pr.html_url, title: pr.title } });
        }
        if (data.action === "idea_hide_historical_pr") {
          const number = Number(data.number);
          if (!Number.isSafeInteger(number) || number < 1 || typeof data.hidden !== "boolean") throw new Error("HISTORICAL_PR_INVALID");
          const { data: current, error: readError } = await table.select("*").eq("id", data.id).maybeSingle();
          if (readError) throw readError;
          if (!current) throw new Error("IDEA_NOT_FOUND");
          if (current.updated_at !== data.expectedUpdatedAt) throw new Error("IDEA_CHANGED");
          let found = false;
          const prs = (current.historical_prs || []).map((pr: any) => {
            if (Number(pr.number) !== number) return pr;
            found = true;
            return { ...pr, hidden: data.hidden };
          });
          if (!found) throw new Error("IDEA_NOT_FOUND");
          const { data: saved, error } = await table.update({ historical_prs: prs,
            history: [...(current.history || []), eventFor("historical_pr_filter_changed", user.id, { number, hidden: data.hidden })], updated_by: user.id, updated_at: new Date().toISOString() })
            .eq("id", current.id).eq("updated_at", current.updated_at).select("*").single();
          if (error) throw error;
          return json({ ok: true, idea: saved });
        }
        if (data.action === "idea_import") {
          const source = data.sourceReport || {};
          if (data.confirmImport !== true || source.name !== "CLEAN OLYMPUS" || source.date !== "2026-11-03" || source.openPrCount !== 38 || !Array.isArray(data.ideas) || !data.ideas.length || data.ideas.length > 38) throw new Error("IMPORT_UNVERIFIED");
          const prsSeen = new Set<number>();
          const rows = data.ideas.map((idea: any) => {
            const input = checkedIdea({ ...idea, status: "idea_bank" });
            if (!input.historical_prs.length) throw new Error("IMPORT_UNVERIFIED");
            for (const pr of input.historical_prs) {
              if (prsSeen.has(pr.number)) throw new Error("IMPORT_UNVERIFIED");
              prsSeen.add(pr.number);
            }
            const now = new Date().toISOString();
            return { ...input, status: "idea_bank", active_pr_number: null, completed_at: null, import_source: "CLEAN OLYMPUS · 2026-11-03",
              created_by: user.id, updated_by: user.id, created_at: now, updated_at: now,
              history: [eventFor("clean_olympus_import", user.id, { source_report: "CLEAN OLYMPUS · 2026-11-03", historical_pr_count: input.historical_prs.length })] };
          });
          if (prsSeen.size !== 38) throw new Error("IMPORT_UNVERIFIED");
          const { data: existing, error: readError } = await table.select("historical_prs");
          if (readError) throw readError;
          const existingNumbers = new Set((existing || []).flatMap((idea: any) => (idea.historical_prs || []).map((pr: any) => Number(pr.number))));
          if ([...prsSeen].some(number => existingNumbers.has(number))) throw new Error("IMPORT_UNVERIFIED");
          const { data: saved, error } = await table.insert(rows).select("id,title,status,historical_prs,created_at,updated_at");
          if (error) throw error;
          return json({ ok: true, importedCount: saved?.length || 0, ideas: saved });
        }
        if (data.action === "idea_verify_live") {
          const { data: current, error: readError } = await table.select("*").eq("id", data.id).maybeSingle();
          if (readError) throw readError;
          if (!current || current.status !== "in_olympia" || !Number.isSafeInteger(Number(current.active_pr_number))) throw new Error("LIVE_NOT_VERIFIED");
          if (current.updated_at !== data.expectedUpdatedAt) throw new Error("IDEA_CHANGED");
          const token = await githubToken("idea_verify_live");
          const number = Number(current.active_pr_number);
          const sourcePr = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + number);
          if (sourcePr.state !== "closed" || sourcePr.merged !== true || sourcePr.base?.ref !== "development") throw new Error("LIVE_NOT_VERIFIED");
          const sourceMergeSha = String(sourcePr.merge_commit_sha || "");
          if (!/^[0-9a-f]{40}$/i.test(sourceMergeSha)) throw new Error("LIVE_NOT_VERIFIED");
          const botLogin = await appBotLogin();
          let decision: any = null;
          for (let page = 1; page <= 20; page++) {
            const issues = await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues?state=all&per_page=100&page=" + page + "&creator=" + encodeURIComponent(botLogin));
            if (!Array.isArray(issues)) throw new Error("LIVE_NOT_VERIFIED");
            decision = issues.find((issue: any) => {
              const body = String(issue.body || "");
              return !issue.pull_request && body.split("\n").includes("- Ärende-ID: PR-" + number) && body.includes("- PR: #" + number) &&
                body.includes("- Beslut: PANDORAS ASK") && /^[0-9]+$/.test(String(issue.number));
            }) || null;
            if (decision || issues.length < 100) break;
          }
          if (!decision) throw new Error("LIVE_NOT_VERIFIED");
          const testedMatch = String(decision.body || "").match(/- Testad DEV-commit \(full SHA\): ([0-9a-f]{40})/i);
          if (!testedMatch) throw new Error("LIVE_NOT_VERIFIED");
          const sourceInTestedDev = await gh(token, "/repos/" + OWNER + "/" + REPO + "/compare/" + sourceMergeSha + "..." + testedMatch[1]);
          const sourceOnDev = sourceInTestedDev.status === "identical" || sourceInTestedDev.status === "ahead" && String(sourceInTestedDev.merge_base_commit?.sha || "").toLowerCase() === sourceMergeSha.toLowerCase();
          if (!sourceOnDev) throw new Error("LIVE_NOT_VERIFIED");
          const [closedReleasePrs, live] = await Promise.all([
            gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls?state=closed&base=main&per_page=100&sort=updated&direction=desc&page=1"),
            gh(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/main"),
          ]);
          if (!Array.isArray(closedReleasePrs)) throw new Error("LIVE_NOT_VERIFIED");
          const listed = closedReleasePrs.find((candidate: any) => candidate.merged_at && candidate.base?.ref === "main" &&
            String(candidate.body || "").includes("Zeus decision journal: #" + decision.number));
          const releasePr = listed && await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + listed.number);
          if (!releasePr || releasePr.merged !== true || releasePr.base?.ref !== "main" || releasePr.user?.login !== decision.user?.login || !String(releasePr.body || "").split("\n").includes("- Zeus decision journal: #" + decision.number)) throw new Error("LIVE_NOT_VERIFIED");
          const releaseMergeSha = String(releasePr.merge_commit_sha || ""), mainSha = String(live.object?.sha || "");
          if (!/^[0-9a-f]{40}$/i.test(releaseMergeSha) || !/^[0-9a-f]{40}$/i.test(mainSha)) throw new Error("LIVE_NOT_VERIFIED");
          const releaseComparison = await gh(token, "/repos/" + OWNER + "/" + REPO + "/compare/" + releaseMergeSha + "..." + mainSha);
          const releaseOnMain = releaseComparison.status === "identical" || releaseComparison.status === "ahead" && String(releaseComparison.merge_base_commit?.sha || "").toLowerCase() === releaseMergeSha.toLowerCase();
          const manifestResponse = await fetch(PAGES_BASE + "/deployment-manifest.json?ts=" + Date.now(), { headers: { "Accept": "application/json", "Cache-Control": "no-cache" }, signal: AbortSignal.timeout(10000) });
          const manifest = manifestResponse.ok ? await manifestResponse.json().catch(() => null) : null;
          if (!releaseOnMain || manifest?.environment !== "main" || manifest?.source_sha !== mainSha) throw new Error("LIVE_NOT_VERIFIED");
          const verifiedAt = new Date().toISOString();
          const { data: saved, error } = await table.update({ status: "done", completed_at: verifiedAt,
            history: [...(current.history || []), eventFor("live_verified", user.id, { active_pr_number: number, source_merge_sha: sourceMergeSha, decision_issue: decision.number, release_pr_number: releasePr.number, release_merge_sha: releaseMergeSha, main_sha: mainSha, manifest_source_sha: manifest.source_sha })], updated_by: user.id, updated_at: verifiedAt })
            .eq("id", current.id).eq("updated_at", current.updated_at).select("*").single();
          if (error) throw error;
          return json({ ok: true, idea: saved, verification: { prNumber: number, decisionIssue: decision.number, releasePrNumber: releasePr.number, releaseMergeSha, mainSha, publishedSha: manifest.source_sha, verifiedAt } });
        }
        return fail("UPPSLAG-åtgärden känns inte igen.", 400);
      } catch (error) {
        const response = errorText(error);
        if (response.status !== 400) return response;
        return response;
      }
    }
    if (data.action === "auto_candidate_diagnostics") {
      if (!Number.isSafeInteger(data.pullRequestNumber) || data.pullRequestNumber < 1 ||
          typeof data.testedDevSha !== "string" || !/^[a-f0-9]{40}$/i.test(data.testedDevSha)) {
        return fail("Ange giltigt PR-nummer och fullständig DEV-merge-SHA.", 400);
      }
      try {
        const token = await githubToken("auto_candidate_diagnostics");
        const number = data.pullRequestNumber;
        const sourceMergeSha = data.testedDevSha.toLowerCase();
        const repoPath = "/repos/" + OWNER + "/" + REPO;
        const appLogin = await appBotLogin();
        const item = await workItem(token, "PR-" + number);
        // The PR card sends the source PR's merge SHA. Candidate preparation records
        // the tested DEV tip SHA in its decision issue. Resolve that SHA from the
        // verified journal instead of looking for a lock keyed by the wrong SHA.
        if (String(item.dev_sha || "").toLowerCase() !== sourceMergeSha) {
          return fail("DEV-PR:ens merge-SHA har ändrats. Uppdatera OLYMPIA.", 409);
        }

        const devEvidence = mergedDevEvidence(token, item);
        const diagnostic = async (result: Record<string, unknown>) => json({...result, devEvidence: await devEvidence});
        const candidateIssues: any[] = [];
        let scanComplete = false;
        for (let page = 1; page <= 20; page++) {
          const issues = await gh(token, repoPath + "/issues?state=all&per_page=100&page=" + page + "&creator=" + encodeURIComponent(appLogin));
          if (!Array.isArray(issues)) throw new Error("CANDIDATE_DIAGNOSTICS_ISSUES_INVALID");
          for (const candidateIssue of issues) {
            const body = String(candidateIssue.body || "");
            if (!candidateIssue.pull_request && candidateIssue.user?.login === appLogin &&
                ["open", "closed"].includes(candidateIssue.state) &&
                body.includes("- Beslut: PANDORAS ASK") &&
                body.split("\n").includes("- Ärende-ID: PR-" + number)) {
              const testedMatch = body.match(/^- Testad DEV-commit \(full SHA\): ([0-9a-f]{40})$/mi);
              if (testedMatch) candidateIssues.push({ issue: candidateIssue, testedDevSha: testedMatch[1].toLowerCase() });
            }
          }
          if (issues.length < 100) { scanComplete = true; break; }
        }
        if (!scanComplete) return diagnostic({ ok: true, state: "unknown", locked: false, message: "Journalen kunde inte genomsökas fullständigt. Ingen återställning tillåten." });
        candidateIssues.sort((a, b) => Date.parse(b.issue.created_at || "") - Date.parse(a.issue.created_at || ""));

        let unlockedIssue: any = null;
        for (const entry of candidateIssues) {
          const issue = entry.issue;
          const testedDevSha = entry.testedDevSha;
          const group = await groupedRelease(token, issue, number, testedDevSha);
          if (group) return diagnostic({ok: true, state: "grouped", issue: {number: issue.number, url: issue.html_url},
            testedDevSha, candidate: group.stage === "group_published" ? await sourcePublication(token, item, group, issue.number, testedDevSha) : group, message: group.message});
          if (withdrawnJournal(issue)) return diagnostic({
            ok: true, state: "withdrawn", locked: false, issue: { number: issue.number, url: issue.html_url },
            testedDevSha, candidate: withdrawnCandidate, message: withdrawnCandidate.message,
          });
          const lockBranch = "olympia/auto-candidates/pr-" + number + "-" + testedDevSha;
          let lock: any = null;
          try {
            lock = await gh(token, repoPath + "/git/ref/heads/" + encodeURIComponent(lockBranch));
          } catch (error) {
            if (!(error instanceof Error) || error.message !== "GITHUB_REQUEST_FAILED_404") throw error;
            unlockedIssue ||= issue;
            continue;
          }
          if (String(lock.object?.sha || "").toLowerCase() !== testedDevSha) {
            return diagnostic({ ok: true, state: "inconsistent", locked: true, issue: { number: issue.number, url: issue.html_url }, message: "Kandidatlåset pekar på fel commit. Manuell granskning krävs." });
          }
          let candidate: any = null;
          try {
            candidate = await inspectCandidate(token, item, issue.number, testedDevSha);
            if (candidate?.blocked || candidate?.ready || candidate?.stage === "content_present") {
              candidate = await publishedSibling(token, candidateIssues.map(entry => entry.issue), item, issue.number, testedDevSha, appLogin) || candidate;
            }
            if (candidate?.blocked && ["blocked", "failed", "cancelled"].includes(candidate.stage)) {
              const scope = await automaticReleaseScope(token, item);
              if (scope) candidate = {ready: false, blocked: false, stage: scope.state, message: scope.message};
            }
          } catch (error) {
            console.warn("OLYMPIA candidate diagnostics failed", error instanceof Error ? error.message : "unknown");
            candidate = { ready: false, blocked: false, message: "Releasebegäran finns. Kandidatens aktuella status kunde inte verifieras; LIVE-beslut förblir låsta." };
          }
          if (candidate?.published) candidate = await sourcePublication(token, item, candidate, issue.number, testedDevSha);
          return diagnostic({
            ok: true, state: "requested", locked: true, requestPresent: candidate?.reasonCode !== "CANDIDATE_REQUEST_INCOMPLETE" && Boolean(candidate?.stage), candidate,
            issue: { number: issue.number, url: issue.html_url },
            testedDevSha,
            message: candidate?.message || "Kontrollera kandidatens journal och separata CI före LIVE-beslut.",
          });
        }

        if (!unlockedIssue) {
          const scope = await automaticReleaseScope(token, item);
          if (scope) return diagnostic({ok: true, ...scope, locked: false, requestPresent: false, issue: null,
            candidate: {ready: false, blocked: false, stage: scope.state, message: scope.message}});
          const prerequisite = await checkLiveBaseDependencies(token, item);
          if (prerequisite) return diagnostic({ ok: true, state: "needs_review", locked: false, requestPresent: false,
            issue: null, candidate: prerequisite, message: prerequisite.message });
        }
        return diagnostic(unlockedIssue
          ? { ok: true, state: "unlocked_issue", locked: false, requestPresent: false,
              issue: { number: unlockedIssue.number, url: unlockedIssue.html_url },
              message: "Releaseärende finns utan automatiskt lås. Manuell granskning krävs." }
          : { ok: true, state: "not_started", locked: false, requestPresent: false, issue: null,
              message: "Ingen automatisk kandidatbegäran hittades." });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.error("OLYMPIA candidate diagnostics failed", code);
        if (code.startsWith("GITHUB_RATE_LIMITED_")) return fail(code, 503);
        return fail("Kandidatens lås eller journal kunde inte verifieras. Ingen ändring gjordes.", 502);
      }
    }
    if (data.action === "resume_stale_candidate") {
      if (!Number.isSafeInteger(data.pullRequestNumber) || data.pullRequestNumber < 1 ||
          !Number.isSafeInteger(data.candidateIssue) || data.candidateIssue < 1 ||
          typeof data.testedDevSha !== "string" || !/^[a-f0-9]{40}$/i.test(data.testedDevSha)) {
        return fail("Ange giltigt DEV-PR, kandidatärende och fullständig testad DEV-SHA.", 400);
      }
      try {
        const token = await githubToken("resume_stale_candidate");
        const number = data.pullRequestNumber;
        const repoPath = "/repos/" + OWNER + "/" + REPO;
        const [appLogin, item, issue, issues] = await Promise.all([
          appBotLogin(),
          workItem(token, "PR-" + number),
          gh(token, repoPath + "/issues/" + data.candidateIssue),
          decisionJournal(token, await appBotLogin()),
        ]);
        if (!Array.isArray(issues)) throw new Error("CANDIDATE_ISSUES_INVALID");
        const body = String(issue.body || "");
        const journalSha = body.match(/^- Testad DEV-commit \(full SHA\): ([0-9a-f]{40})$/mi)?.[1]?.toLowerCase() || "";
        const requestedSha = data.testedDevSha.toLowerCase();
        const sourceMergeSha = String(item.dev_sha || "").toLowerCase();
        // Older OLYMPIA clients pass the source PR merge SHA. Resolve it only
        // through this exact PANDORAS ASK journal entry; downstream checks use
        // the recorded and accepted DEV tip SHA, never the client alias.
        const sha = requestedSha === journalSha
          ? journalSha
          : requestedSha === sourceMergeSha
          ? journalSha
          : "";
        if (issue.state !== "open" || issue.user?.login !== appLogin || issue.pull_request ||
            !body.includes("- Beslut: PANDORAS ASK") ||
            !body.split("\n").includes("- Ärende-ID: PR-" + number) ||
            !/^[0-9a-f]{40}$/.test(journalSha) || !sha) {
          return fail("Kandidatbeslutet matchar inte den valda DEV-ändringen.", 409);
        }
        if (!await hasAcceptedFeatureVersion(token, issues, item, sha)) {
          return fail("DEV-acceptansen saknas eller berörda filer har ändrats efter godkännandet.", 409);
        }
        const group = await groupedRelease(token, issue, number, sha);
        if (group) return fail(group.message, 409);
        const candidate = await inspectCandidate(token, item, data.candidateIssue, sha);
        if (await publishedSibling(token, issues, item, data.candidateIssue, sha, appLogin))
          return fail("En tidigare kandidat för samma DEV-version finns redan i publicerad LIVE.", 409);
        const staleBaseline = candidate.reasonCode === "LIVE_BASELINE_CHANGED" || candidate.reasonCode === "CANDIDATE_HEAD_UNATTESTED";
        const blockedRun = candidate.reasonCode === "CANDIDATE_WORKFLOW_BLOCKED" && candidate.blocked === true;
        if (candidate.reasonCode === "LIVE_BASE_DEPENDENCIES_MISSING") return fail(candidate.message, 409);
        const incomplete = candidate.reasonCode === "CANDIDATE_REQUEST_INCOMPLETE" && candidate.blocked === true;
        const scope = await automaticReleaseScope(token, item);
        if (scope) return fail(scope.message, 409);
        if (incomplete) {
          const lock = await gh(token, repoPath + "/git/ref/heads/" + encodeURIComponent("olympia/auto-candidates/pr-" + number + "-" + sha));
          if (lock.object?.sha !== sha) return fail("Beslutets kandidatlås kunde inte verifieras.", 409);
          const prerequisite = await checkLiveBaseDependencies(token, item);
          if (prerequisite) return fail(prerequisite.message, 409);
        }
        if (!staleBaseline && !blockedRun && !incomplete) {
          return fail("Kandidaten kan byggas om när LIVE-baslinjen ändrats eller dess tidigare releasekontroll blockerats.", 409);
        }
        if (blockedRun) {
          const releaseNumber = Number(candidate.releasePr || 0);
          if (releaseNumber > 0) {
            if (!Number.isSafeInteger(releaseNumber)) {
              return fail("Den blockerade kandidatens LIVE-PR kunde inte verifieras.", 409);
            }
            const releasePr = await gh(token, repoPath + "/pulls/" + releaseNumber);
            const releaseBody = String(releasePr.body || "");
            const sources = releaseBody.match(/^- Source DEV PRs: (.+)$/m)?.[1] || "";
            if (releasePr.state !== "open" || releasePr.merged_at || releasePr.base?.ref !== "main" ||
                releasePr.user?.login !== appLogin ||
                !releaseBody.includes("- Zeus decision journal: #" + data.candidateIssue) ||
                !releaseBody.includes("- Approved DEV test version: " + sha) ||
                !sources.split(/\s*,\s*/).includes("#" + number)) {
              return fail("Den blockerade LIVE-PR:n matchar inte längre samma öppna Zeus-beslut och DEV-version.", 409);
            }
          } else if (candidate.releasePrNotCreated !== true) {
            return fail("Den blockerade kandidatens LIVE-PR kunde inte verifieras.", 409);
          }
          // If candidate creation was blocked before a release PR existed, retry
          // the same journaled request. startCandidateRequest reuses its decision
          // branch and increments its attempt instead of creating a second decision.
        }
        const requestBranch = await startCandidateRequest(token, data.candidateIssue, item, {
          decision: "pandoras_ask",
          testedDevSha: sha,
        }, candidate.candidateRunUrl ?? undefined);
        return json({
          ok: true,
          message: "Kandidaten återupptogs mot aktuell LIVE-bas. Ingen LIVE-publicering har skett.",
          issue: { number: issue.number, url: issue.html_url },
          requestBranch,
          candidateStarted: true,
        });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.error("OLYMPIA stale LIVE candidate rebuild failed", code);
        return fail("Kandidaten kunde inte byggas om säkert. LIVE är oförändrat.", 502);
      }
    }
    if (data.action === "pull_request_list") {
      try {
        const listStartedAt = performance.now();
        const token = await githubToken("pull_request_list");
        const repoPath = "/repos/" + OWNER + "/" + REPO;
        const fetchOpenPrs = async (base: string) => {
          const pullRequests: any[] = [];
          for (let page = 1; page <= 100; page++) {
            const batch = await ghReadWithRetry(token, repoPath + "/pulls?state=open&per_page=100&page=" + page + "&base=" + encodeURIComponent(base) + "&sort=updated&direction=desc");
            if (!Array.isArray(batch)) throw new Error("GITHUB_PR_LIST_INVALID_RESPONSE");
            pullRequests.push(...batch);
            if (batch.length < 100) break;
            if (page === 100) throw new Error("GITHUB_PR_LIST_INCOMPLETE");
          }
          return pullRequests;
        };
        // Old DEV frontends expect active candidate parents in this response.
        // New frontends opt out and load that relation in a separate request.
        const candidateParentsPromise = data.includeCandidateParents === false
          ? Promise.resolve([])
          : appBotLogin().then(botLogin => fetchActiveCandidateParents(token, botLogin)).catch(error => {
            const code = error instanceof Error ? error.message : "UNKNOWN";
            console.warn("OLYMPIA legacy candidate relation unavailable", JSON.stringify({ requestId, code }));
            return [];
          });
        const [developmentPrs, livePrs, candidateParents, developmentSha] = await Promise.all([
          fetchOpenPrs("development"),
          fetchOpenPrs("main"),
          candidateParentsPromise,
          developmentHead(token).catch(() => null),
        ]);
        const liveHead = livePrs.length ? (await gh(token, repoPath + "/git/ref/heads/main")).object?.sha : null;
        const historicalCandidates = livePrs.filter((pr: any) => {
          const baseline = String(pr.body || "").match(/^- Prepared from LIVE baseline: ([0-9a-f]{40})$/m)?.[1];
          return /^olympia\//.test(pr.head?.ref || "") && (replacementLabel(pr) || baseline && (!liveHead || baseline !== liveHead));
        });
        const historical = new Set(historicalCandidates.map((p: any) => p.number));
        const open = [...developmentPrs, ...livePrs.filter((p: any) => !historical.has(p.number))];
        const byNumber = new Map<number, any>(open.map((pr: any) => [Number(pr.number), pr]));
        for (const parent of candidateParents) {
          if (!byNumber.has(Number(parent.number))) byNumber.set(Number(parent.number), parent);
        }
        const pullRequests = [...byNumber.values()]
          .sort((a: any, b: any) => Date.parse(b.updated_at || "") - Date.parse(a.updated_at || ""));
        console.info("OLYMPIA PR list completed", JSON.stringify({
          requestId,
          listElapsedMs: Math.round(performance.now() - listStartedAt),
          totalElapsedMs: Math.round(performance.now() - requestStartedAt),
          openPrCount: open.length,
          returnedCount: pullRequests.length,
        }));
        return json({ ok: true, pullRequests, historicalCandidates, developmentSha });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.error("OLYMPIA GitHub PR list failed", JSON.stringify({ requestId, elapsedMs: Math.round(performance.now() - requestStartedAt), code }));
        return fail("GitHub PR-listan kunde inte hämtas (" + code + ").", 502);
      }
    }
    if (data.action === "pull_request_candidate_parents") {
      try {
        const candidateStartedAt = performance.now();
        const [token, botLogin] = await Promise.all([
          githubToken("auto_candidate_diagnostics"),
          appBotLogin(),
        ]);
        const parents = await fetchActiveCandidateParents(token, botLogin);
        console.info("OLYMPIA candidate parents completed", JSON.stringify({
          requestId,
          elapsedMs: Math.round(performance.now() - candidateStartedAt),
          parentCount: parents.length,
        }));
        return json({ ok: true, pullRequests: parents });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.warn("OLYMPIA candidate parents unavailable", JSON.stringify({ requestId, code }));
        return fail("LIVE-kandidatkoppling kunde inte verifieras (" + code + ").", 502);
      }
    }
    if (data.action === "pull_request_history") {
      const query = typeof data.query === "string" ? data.query.trim().slice(0, 100) : "";
      const page = Number.isSafeInteger(data.page) && data.page > 0 ? Math.min(data.page, query ? 20 : 1000) : 1;
      try {
        const token = await githubToken("pull_request_history");
        const repoPath = "/repos/" + OWNER + "/" + REPO;
        if (!query) {
          const pullRequests = await ghReadWithRetry(token, repoPath + "/pulls?state=closed&per_page=50&page=" + page + "&sort=updated&direction=desc");
          if (!Array.isArray(pullRequests)) throw new Error("GITHUB_PR_HISTORY_INVALID_RESPONSE");
          return json({ ok: true, pullRequests, page, totalCount: null, hasMore: pullRequests.length === 50 && page < 20 });
        }
        const numberQuery = query.replace(/^#/, "");
        if (/^[1-9][0-9]*$/.test(numberQuery)) {
          const pr = await ghReadWithRetry(token, repoPath + "/pulls/" + Number(numberQuery));
          const pullRequests = pr.state === "closed" ? [pr] : [];
          return json({ ok: true, pullRequests, page: 1, hasMore: false, totalCount: pullRequests.length });
        }
        const searchQuery = "repo:" + OWNER + "/" + REPO + " is:pr is:closed in:title \"" + query.replace(/[\\\"]/g, "\\$&") + "\"";
        const params = new URLSearchParams({ q: searchQuery, sort: "updated", order: "desc", per_page: "50", page: String(page) });
        const result = await ghReadWithRetry(token, "/search/issues?" + params.toString());
        if (!Array.isArray(result.items)) throw new Error("GITHUB_PR_HISTORY_INVALID_RESPONSE");
        const pullRequests = result.items.filter((item: any) => item.pull_request).map((item: any) => ({
          number: item.number,
          title: item.title,
          state: item.state,
          updated_at: item.updated_at,
          html_url: item.html_url,
          base: { ref: "history" },
          pull_request: item.pull_request,
        }));
        const totalCount = Number(result.total_count || 0);
        return json({ ok: true, pullRequests, page, totalCount, hasMore: page < 20 && page * 50 < Math.min(totalCount, 1000) });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.error("OLYMPIA GitHub PR history search failed", code);
        return fail("Historiska PR kunde inte sökas just nu. Försök igen senare.", 502);
      }
    }
    if (data.action === "current_refs") {
      try {
        const token = await githubToken("current_refs");
        const [live, development] = await Promise.all([
          gh(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/main"),
          gh(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/development"),
        ]);
        const liveSha = String(live.object?.sha || "");
        const developmentSha = String(development.object?.sha || "");
        if (!/^[0-9a-f]{40}$/i.test(liveSha) || !/^[0-9a-f]{40}$/i.test(developmentSha)) {
          throw new Error("BRANCH_SHA_UNVERIFIED");
        }
        return json({ ok: true, environments: { main: { sha: liveSha }, development: { sha: developmentSha } } });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.error("OLYMPIA GitHub branch status failed", code);
        return fail("Aktuell GitHub-status kunde inte hämtas (" + code + ").", 502);
      }
    }
    if (data.action === "pull_request_status") {
      if (!Number.isInteger(data.pullRequestNumber) || data.pullRequestNumber < 1 ||
          typeof data.pullRequestHeadSha !== "string" || !/^[0-9a-f]{40}$/i.test(data.pullRequestHeadSha)) {
        return fail("PR-nummer eller versions-SHA saknas.", 400);
      }
      try {
        const path = "/repos/" + OWNER + "/" + REPO;
        const token = await githubToken("pull_request_status");
        const [pr, status, checks] = await Promise.all([
          readDevMergeability(token, data.pullRequestNumber, data.pullRequestHeadSha),
          ghReadWithRetry(token, path + "/commits/" + data.pullRequestHeadSha + "/status"),
          ghReadWithRetry(token, path + "/commits/" + data.pullRequestHeadSha + "/check-runs?per_page=100"),
        ]);
        if (pr.head?.sha !== data.pullRequestHeadSha) return fail("PR-versionen har ändrats. Uppdatera listan och hämta status igen.", 409);
        let previewUrl = null;
        let developmentSha: string | null = null;
        if (pr.state === "open" && pr.draft === false && pr.base?.ref === "development" &&
            pr.mergeable === true && pr.mergeable_state === "clean" && assessCi(checks, status, pr.head.sha).state === "success") {
          previewUrl = await checkPreview(cloudflareCheckUrl(checks, pr.head.sha), pr.head.sha, pr.head.ref);
          if (previewUrl) {
            developmentSha = await developmentHead(token);
            const permission = await githubToken("approve_and_merge_dev");
            if (await claimed(gh, permission, "development", pr.number, pr.head.sha, pr.base.sha))
              return fail("DEV-beslutet finns i journalen. Kontrollera PR och mergeutfall före nytt beslut.", 409);
          }
        }
        return json({
          ok: true, previewUrl, developmentSha,
          pullRequest: { state: pr.state, draft: pr.draft, baseRef: String(pr.base?.ref || ""), headSha: String(pr.head?.sha || ""), mergeable: pr.mergeable, mergeableState: pr.mergeable_state },
          statuses: Array.isArray(status.statuses) ? status.statuses : [],
          combinedStatusState: String(status.state || 'unknown'),
          statusSha: String(status.sha || ''),
          checkRunSha: String(checks.sha || ''),
          checkRunsTotalCount: Number(checks.total_count || 0),
          checkRuns: Array.isArray(checks.check_runs) ? checks.check_runs : [],
        });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.error("OLYMPIA GitHub PR status failed", code);
        if (code === "GITHUB_APP_TOKEN_FAILED_422") return fail("GitHub avvisade skapandet av en installations-token. CI kunde inte verifieras; ingen merge genomfördes.", 503);
        if (code.startsWith("GITHUB_RATE_LIMITED_")) return fail("GitHubs API-gräns är tillfälligt nådd. CI är inte verifierad; försök igen när gränsen återställts.", 503);
        if (code === "GITHUB_REQUEST_FAILED_403") return fail("GitHub nekade åtkomst till aktuell PR- eller CI-status. CI är inte verifierad.", 503);
        if (/GITHUB_REQUEST_FAILED_(?:NETWORK|429|502|503|504)$/.test(code) || error instanceof TypeError) return fail("GitHub CI kunde inte nås tillfälligt. CI är inte verifierad.", 503);
        return fail("GitHub PR-status kunde inte verifieras säkert. CI är inte verifierad.", 502);
      }
    }
    if (data.action === "deployment_check" || data.action === "publication_status") {
      const token = await githubToken("deployment_check");
      const environment = async (branch: "main" | "development") => {
        const ref = await gh(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/" + branch);
        const sha = String(ref.object?.sha || "");
        const manifest = await readPublication(branch).catch(() => null);
        let version = null;
        if (manifest) {
          const pkg = await gh(token, "/repos/" + OWNER + "/" + REPO + "/contents/package.json?ref=" + manifest.source_sha).catch(() => null);
          if (pkg?.content) version = JSON.parse(atob(pkg.content)).version;
        }
        return { sha, publishedSha: manifest?.source_sha || null, version, verified: Boolean(manifest && sha === manifest.source_sha) };
      };
      const [main, development] = await Promise.all([environment("main"), environment("development")]);
      if (data.action === "deployment_check" && !(main.verified && development.verified))
        return fail("Publiceringsmanifestet matchar inte aktuell DEV- eller LIVE-gren.", 409);
      return json({ ok: true, environments: { main, development }, publicationsVerified: main.verified && development.verified });
    }
    if (data.action === "approve_and_merge_dev") {
      if (!Number.isInteger(data.pullRequestNumber) || data.pullRequestNumber < 1 ||
          typeof data.pullRequestHeadSha !== "string" || !/^[0-9a-f]{40}$/i.test(data.pullRequestHeadSha)) {
        return fail("PR-nummer eller versions-SHA saknas.", 400);
      }
      let stage = "github_auth";
      try {
        const token = await githubToken("approve_and_merge_dev");
        stage = "pr_validation";
        const path = "/repos/" + OWNER + "/" + REPO;
        const pr = await currentDevPullRequest(token, data.pullRequestNumber, data.pullRequestHeadSha);
        // Older clients do not send a reviewed base. Bind their decision to the branch observed at preflight.
        const reviewedBase = data.expectedDevelopmentSha === undefined ? await developmentHead(token) : data.expectedDevelopmentSha;
        if (typeof reviewedBase !== "string" || !/^[0-9a-f]{40}$/.test(reviewedBase)) throw new Error("DEV_BASE_UNVERIFIED");
        stage = "ci_validation";
        const [checks, status] = await Promise.all([
          ghReadWithRetry(token, path + "/commits/" + data.pullRequestHeadSha + "/check-runs?per_page=100"),
          ghReadWithRetry(token, path + "/commits/" + data.pullRequestHeadSha + "/status"),
        ]);
        const assessment = assessCi(checks, status, data.pullRequestHeadSha);
        if (assessment.state !== "success") throw new Error(assessment.code);
        if (!await checkPreview(cloudflareCheckUrl(checks, pr.head.sha), pr.head.sha, pr.head.ref)) throw new Error("PR_PREVIEW_UNVERIFIED");
        if (await developmentHead(token) !== reviewedBase) throw new Error("DEV_BASE_CHANGED");
        await claimDecision(gh, token, { environment: "development", number: pr.number, head: pr.head.sha, base: pr.base.sha, actor: user.id, reviewedBase });
        stage = "github_merge";
        let mergeSha = "";
        try {
          const merged = await gh(token, path + "/pulls/" + data.pullRequestNumber + "/merge", {
            method: "PUT",
            body: JSON.stringify({ sha: data.pullRequestHeadSha, merge_method: "squash" }),
          });
          if (merged.merged === true && /^[0-9a-f]{40}$/i.test(String(merged.sha || ""))) mergeSha = merged.sha;
          else throw new Error("GITHUB_MERGE_NOT_CONFIRMED");
        } catch (mergeError) {
          const refreshed = await gh(token, path + "/pulls/" + data.pullRequestNumber);
          if (refreshed.merged === true && refreshed.head?.sha === data.pullRequestHeadSha && refreshed.base?.ref === "development" &&
              /^[0-9a-f]{40}$/i.test(String(refreshed.merge_commit_sha || ""))) {
            mergeSha = refreshed.merge_commit_sha;
          } else {
            if (mergeError instanceof Error && /GITHUB_REQUEST_FAILED_409/.test(mergeError.message)) {
              await currentDevPullRequest(token, data.pullRequestNumber, data.pullRequestHeadSha);
            }
            throw mergeError;
          }
        }
        stage = "dev_acceptance_record";
        let acceptance: any = null;
        let acceptanceWarning = "";
        try {
          acceptance = await recordDevAcceptance(token, data.pullRequestNumber, user.email || "Zeus", mergeSha, pr.head.sha);
        } catch (acceptanceError) {
          acceptanceWarning = "GitHub-mergen lyckades, men DEV-journalen kunde inte uppdateras. Kontrollera journalen innan LIVE-steget.";
          console.error("OLYMPIA DEV acceptance record failed after confirmed merge", JSON.stringify({ pr: data.pullRequestNumber, mergeSha, code: acceptanceError instanceof Error ? acceptanceError.message : "UNKNOWN" }));
        }
        let liveCandidate: any = { state: "disabled" };
        if (acceptance && !acceptanceWarning) {
          try {
            await verifyPublishedManifest("development", mergeSha);
            liveCandidate = await autoPrepareLiveCandidate(token, data.pullRequestNumber, user.email || "Zeus", acceptance);
          } catch (candidateError) {
            const runtime = (globalThis as any).EdgeRuntime;
            if (candidateError instanceof Error && candidateError.message === "DEPLOYMENT_MANIFEST_UNVERIFIED" &&
                typeof runtime?.waitUntil === "function") {
              const actor = user.email || "Zeus";
              runtime.waitUntil((async () => {
                for (const delay of [3000, 6000, 12000, 24000]) {
                  await new Promise(resolve => setTimeout(resolve, delay));
                  try { await verifyPublishedManifest("development", mergeSha); }
                  catch (_) { continue; }
                  // Atomic source lock allows one preparation, including concurrent operator recovery.
                  await autoPrepareLiveCandidate(token, data.pullRequestNumber, actor, acceptance);
                  return;
                }
              })().catch(() => console.warn("OLYMPIA candidate preparation needs reconciliation", data.pullRequestNumber)));
            }
            liveCandidate = candidateError instanceof Error && candidateError.message === "DEPLOYMENT_MANIFEST_UNVERIFIED"
              ? { state: "awaiting_publication", message: "DEV-mergen är journalförd. Invänta Cloudflare-publiceringen och återuppta från det mergade DEV-kortet." }
              : { state: "failed", message: "DEV-merge lyckades, men LIVE-kandidaten kunde inte förberedas. Ingen LIVE-publicering skedde." };
            console.error("OLYMPIA auto LIVE candidate failed after DEV merge", candidateError instanceof Error ? candidateError.message : "UNKNOWN");
          }
        }
        return json({ ok: true, merged: true, sha: mergeSha, acceptance, acceptanceWarning, liveCandidate,
          message: acceptanceWarning || "PR #" + data.pullRequestNumber + " squash-mergad till DEV. LIVE-förberedelse: " + liveCandidate.state });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.error("OLYMPIA DEV merge failed", JSON.stringify({ pr: data.pullRequestNumber, stage, code }));
        const messages: Record<string, string> = {
          DECISION_ALREADY_CLAIMED: "DEV-beslut finns redan. Kontrollera PR och beslutsjournal före nytt beslut.",
          PR_PREVIEW_UNVERIFIED: "Cloudflare saknar verifierad preview för exakt PR-commit. Kontrollera bygget.",
          PR_NOT_OPEN: "PR:en är inte längre öppen. Uppdatera OLYMPIA för aktuell status.",
          PR_IS_DRAFT: "PR:en är fortfarande ett utkast och kan inte godkännas.",
          PR_NOT_TARGETING_DEV: "PR:en riktar sig inte till development.",
          DEV_BASE_CHANGED: "Development har ändrats sedan granskningen. Uppdatera status före ett nytt beslut.",
          DEV_BASE_UNVERIFIED: "Den granskade DEV-basen kunde inte verifieras. Uppdatera status.",
          PR_HEAD_CHANGED: "PR:en har ändrats sedan den visades. Uppdatera OLYMPIA och granska den nya versionen.",
          PR_MERGEABILITY_UNKNOWN: "GitHub kunde inte fastställa mergebarheten efter flera uppdateringar. Försök igen om en stund.",
          PR_HAS_CONFLICTS: "PR:en har konflikter och behöver rättas innan DEV-merge.",
          PR_NOT_MERGEABLE: "GitHub bekräftar inte att PR:en är mergebar. Kontrollera obligatoriska kontroller och branch protection.",
          CI_PROVENANCE_UNKNOWN: "Verifiera GitHub Actions och Cloudflare som utgivare för aktuell PR-commit.",
          CI_PENDING: "CI körs fortfarande. Vänta in kontrollerna och försök igen.",
          CI_FAILED: "En eller flera obligatoriska CI-kontroller har underkänts. Ingen merge genomfördes.",
          CI_CHECKS_MISSING: "Obligatoriska CI-kontroller saknas. Ingen merge genomfördes.",
          CI_CHECKS_INCOMPLETE: "GitHub returnerade inte alla CI-kontroller. Uppdatera status och försök igen.",
          CI_SHA_MISMATCH: "CI-kontrollerna gäller inte den aktuella PR-versionen. Uppdatera status och granska igen.",
          CI_SHA_INVALID: "PR-versionen kunde inte verifieras. Ingen merge genomfördes.",
          CI_STATUS_UNKNOWN: "GitHub-status kunde inte verifieras. Ingen merge genomfördes.",
          GITHUB_APP_TOKEN_FAILED_422: "GitHub avvisade skapandet av en installations-token. Kontrollera OLYMPIA-appens befintliga behörigheter; ingen merge genomfördes.",
          DEV_ACCEPTANCE_SOURCE_UNVERIFIED: "GitHub bekräftade DEV-merge, men ändringen kunde inte kopplas säkert till DEV. Uppdatera status innan nästa beslut.",
        };
        const ciApiMessages: Record<string, string> = {
          GITHUB_RATE_LIMITED: "GitHub API-begränsningen är nådd. Vänta tills gränsen återställts och försök igen.",







          GITHUB_REQUEST_FAILED_403: "GitHub nekade CI-verifieringen (403). Kontrollera GitHub App-behörigheterna; ingen merge genomfördes.",
          GITHUB_REQUEST_FAILED_429: "GitHub CI-tjänst begränsade anropen (429). Vänta och försök igen.",
          GITHUB_REQUEST_FAILED_502: "GitHub CI-tjänst är tillfälligt otillgänglig (502). Försök igen.",
          GITHUB_REQUEST_FAILED_503: "GitHub CI-tjänst är tillfälligt otillgänglig (503). Försök igen.",
          GITHUB_REQUEST_FAILED_504: "GitHub CI-tjänst svarade inte i tid (504). Försök igen.",
        };
        const apiMessages: Record<string, string> = {
          GITHUB_RATE_LIMITED: "GitHub API-begränsningen är nådd. Vänta tills gränsen återställts och försök igen.",
          GITHUB_REQUEST_FAILED_403: "GitHub nekade API-anropet (403). CI kunde inte verifieras; kontrollera GitHub App-åtkomsten.",
          GITHUB_REQUEST_FAILED_429: "GitHub API begränsade anropen (429). Vänta och försök igen.",
          GITHUB_REQUEST_FAILED_502: "GitHub API är tillfälligt otillgängligt (502). Försök igen.",
          GITHUB_REQUEST_FAILED_503: "GitHub API är tillfälligt otillgängligt (503). Försök igen.",
          GITHUB_REQUEST_FAILED_504: "GitHub API svarade inte i tid (504). Försök igen.",
        };
        const messageCode = code.startsWith("GITHUB_RATE_LIMITED_") ? "GITHUB_RATE_LIMITED" : code;
        const errorMessage = stage === "ci_validation" ? ciApiMessages[messageCode] || messages[messageCode] ||
          "GitHub CI kunde inte verifieras säkert. Ingen merge genomfördes; uppdatera status och försök igen."
          : apiMessages[messageCode] || messages[messageCode] ||
            "DEV-merge kunde inte bekräftas av GitHub. Ingen lyckad merge rapporteras. Kontrollera status och försök igen.";
        const responseStatus = code === "GITHUB_REQUEST_FAILED_409" || code === "CI_PENDING" || code === "CI_FAILED" ||
          code === "CI_CHECKS_MISSING" || code === "CI_CHECKS_INCOMPLETE" || code === "CI_SHA_MISMATCH" ||
          code === "CI_SHA_INVALID" || code === "CI_STATUS_UNKNOWN" ? 409
          : /(?:429|502|503|504)$/.test(code) || code.startsWith("GITHUB_RATE_LIMITED")  ? 503
          : 502;
        return json({ ok: false, stage, errorCode: code, message: errorMessage + " (Steg: " + stage + ")" }, responseStatus);
      }
    }
    if (data.action === "prepare_merged_dev_candidate") {
      if (!Number.isSafeInteger(data.pullRequestNumber) || data.pullRequestNumber < 1) {
        return fail("Ange ett giltigt DEV-PR-nummer.", 400);
      }
      try {
        // Keep candidate writes on their minimal write profile. Public-repository
        // CI reads use the existing read-only App token without requesting new scopes.
        const writeToken = await githubToken("prepare_merged_dev_candidate_write");
        const token = await githubToken("pull_request_status");
        const repoPath = "/repos/" + OWNER + "/" + REPO;
        const pr = await gh(token, repoPath + "/pulls/" + data.pullRequestNumber);
        if (pr.merged !== true || pr.base?.ref !== "development" ||
            !/^[0-9a-f]{40}$/i.test(String(pr.merge_commit_sha || "")) ||
            !/^[0-9a-f]{40}$/i.test(String(pr.head?.sha || ""))) {
          return fail("PR:en är inte en verifierad merge till DEV.", 409);
        }

        const item = await workItem(token, "PR-" + data.pullRequestNumber);
        const devRef = await gh(token, repoPath + "/git/ref/heads/development");
        const prerequisite = await checkLiveBaseDependencies(token, item);
        if (prerequisite) return fail(prerequisite.message, 409);
        const testedDevSha = String(devRef.object?.sha || "");
        if (!/^[0-9a-f]{40}$/i.test(testedDevSha) ||
            !await verifyReleaseSources(token, item, testedDevSha)) {
          return fail("PR-underlaget finns inte i aktuell DEV-version. Ingen LIVE-kandidat skapades.", 409);
        }

        const comparison = await gh(token, repoPath + "/compare/" + pr.merge_commit_sha + "..." + testedDevSha);
        if (!(comparison.status === "identical" ||
              comparison.status === "ahead" &&
              String(comparison.merge_base_commit?.sha || "").toLowerCase() === String(pr.merge_commit_sha).toLowerCase()) ||
            !Array.isArray(comparison.files) || comparison.files.length >= 300) {
          return fail("DEV-historiken efter PR-merge kunde inte verifieras fullständigt. Ingen LIVE-kandidat skapades.", 409);
        }
        const sourceFiles = new Set(item.features || []);
        const changedSourceFiles = comparison.files.filter((file: any) => sourceFiles.has(String(file.filename || "")));
        const overlap = await laterChangesOverlapAcceptedPatch(token, item, changedSourceFiles);
        if (overlap) {
          return fail("Överlappande ändringar har ändrats efter DEV-mergen. Granska aktuell DEV-version av " + overlap + " innan en ny kandidat förbereds.", 409);
        }

        const [checkResponse, statusResponse] = await Promise.all([
          ghReadWithRetry(token, repoPath + "/commits/" + pr.head.sha + "/check-runs?per_page=100"),
          ghReadWithRetry(token, repoPath + "/commits/" + pr.head.sha + "/status"),
        ]);
        if (assessCi(checkResponse, statusResponse, pr.head.sha).state !== "success") {
          return fail("PR-CI är inte helt godkänd. Vänta in kontrollerna innan LIVE-förberedelse.", 409);
        }

        await verifyPublishedManifest("development", testedDevSha);
        const orders = await decisionJournal(token, await appBotLogin());
        const lastOrder = orders.filter(issue => {
          const lines = String(issue.body || "").split("\n### Zeus kommentar")[0].split("\n");
          return lines.includes("- Ärende-ID: " + item.id) && lines.includes("- Beslut: PANDORAS ASK");
        }).sort((a, b) => b.number - a.number)[0];
        if (lastOrder && withdrawnJournal(lastOrder)) return fail(withdrawnCandidate.message, 409);
        const acceptance = await recordDevAcceptance(writeToken, data.pullRequestNumber, user.email || "Zeus", testedDevSha, pr.head.sha);
        const liveCandidate = await autoPrepareLiveCandidate(writeToken, data.pullRequestNumber, user.email || "Zeus", acceptance);
        return json({
          ok: true,
          message: liveCandidate.state === "requested"
            ? "DEV-acceptansen registrerades och OLYMPIA förbereder en separat LIVE-kandidat. Ingen LIVE-publicering skedde."
            : ("message" in liveCandidate && liveCandidate.message) || "DEV-acceptansen registrerades. LIVE-förberedelsens status behöver kontrolleras i OLYMPIA.",
          acceptance,
          liveCandidate,
          testedDevSha,
        });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN";
        console.error("OLYMPIA merged DEV candidate preparation failed", JSON.stringify({ pr: data.pullRequestNumber, code }));
        return fail(
          code === "DEPLOYMENT_MANIFEST_UNVERIFIED"
            ? "Den aktuella DEV-publiceringen kunde inte verifieras. Ingen LIVE-kandidat skapades."
            : "LIVE-kandidat kunde inte förberedas säkert. LIVE är oförändrat.",
          502,
        );
      }
    }
    if (data.action === "set_pull_request_draft") {
      if (!Number.isInteger(data.pullRequestNumber) || data.pullRequestNumber < 1 ||
          typeof data.pullRequestHeadSha !== "string" || !/^[0-9a-f]{40}$/i.test(data.pullRequestHeadSha) ||
          typeof data.draft !== "boolean") return fail("Ogiltig PR-statusbegäran.", 400);
      try {
        const token = await githubToken("set_pull_request_draft");
        const pr = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + data.pullRequestNumber);
        if (pr.state !== "open" || pr.base?.ref !== "development" || pr.head?.sha !== data.pullRequestHeadSha) {
          return fail("PR:en har ändrats eller är inte en öppen DEV-PR. Uppdatera OLYMPIA.", 409);
        }
        if (pr.draft === data.draft) return json({ ok: true, draft: pr.draft, unchanged: true });
        const node = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + data.pullRequestNumber);
        if (!node.node_id) return fail("GitHub saknar PR-identitet.", 502);
        const mutation = data.draft
          ? "mutation($id:ID!){convertPullRequestToDraft(input:{pullRequestId:$id}){pullRequest{isDraft}}}"
          : "mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{isDraft}}}";
        const response = await fetch("https://api.github.com/graphql", {
          signal: AbortSignal.timeout(10000),
          method: "POST",
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({ query: mutation, variables: { id: node.node_id } }),
        });
        const payload = await response.json();
        if (!response.ok || payload.errors?.length) {
          const codes = Array.isArray(payload.errors) ? payload.errors.map((entry: { type?: string; extensions?: { code?: string } }) => String(entry.extensions?.code || entry.type || "GRAPHQL_ERROR")).slice(0, 3) : [];
          console.error("OLYMPIA draft GitHub GraphQL rejected", { httpStatus: response.status, errorCodes: codes, reasons: Array.isArray(payload.errors) ? payload.errors.map((entry: { message?: string }) => String(entry.message || "unknown").slice(0, 240)).slice(0, 3) : [] });
          throw new Error(codes.includes("FORBIDDEN") ? "GITHUB_DRAFT_TRANSITION_FORBIDDEN" : "GITHUB_DRAFT_TRANSITION_FAILED");
        }
        const updated = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + data.pullRequestNumber);
        if (updated.draft !== data.draft) throw new Error("GITHUB_DRAFT_VERIFICATION_FAILED");
        return json({ ok: true, draft: updated.draft });
      } catch (error) {
        console.error("OLYMPIA draft transition failed", error instanceof Error ? error.message : "unknown");
        return fail(error instanceof Error && error.message === "GITHUB_DRAFT_TRANSITION_FORBIDDEN" ? "GitHub nekar OLYMPIAs Ready-ändring (FORBIDDEN). Ingen ändring har gjorts." : "GitHub kunde inte ändra Draft-status. Ingen lyckad ändring bekräftad.", 502);
      }
    }
    if (data.action === "review_pull_request") {
      if (!Number.isInteger(data.pullRequestNumber) || data.pullRequestNumber < 1 ||
          typeof data.pullRequestHeadSha !== "string" || !/^[0-9a-f]{40}$/i.test(data.pullRequestHeadSha)) {
        return fail("PR-nummer eller versions-SHA saknas.", 400);
      }
      try {
        const token = await githubToken("review_pull_request");
        const pr = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + data.pullRequestNumber);
        if (pr.state !== "open" || pr.draft || pr.base?.ref !== "development" || pr.head?.sha !== data.pullRequestHeadSha) {
          return fail("PR:en är inte en aktuell, öppen DEV-ändring. Uppdatera OLYMPIA och prova igen.", 409);
        }
        const review = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + data.pullRequestNumber + "/reviews", {
          method: "POST", body: JSON.stringify({ commit_id: data.pullRequestHeadSha, event: "APPROVE" }),
        });
        return json({ ok: true, message: "PR #" + data.pullRequestNumber + " godkändes i GitHub.", reviewId: review.id });
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        console.error("OLYMPIA PR review failed", code);
        return fail("PR-godkännandet kunde inte registreras. Ingen ändring gjordes.", 502);
      }
    }
    if (data.action === "candidate_check") {
      if (!Number.isInteger(data.candidateIssue) || data.candidateIssue < 1 ||
          typeof data.itemId !== "string" || !/^(?:PILOT-[0-9]{3}|PR-[1-9][0-9]*)$/.test(data.itemId) ||
          typeof data.testedDevSha !== "string" || !/^[0-9a-f]{40}$/i.test(data.testedDevSha)) {
        return fail("Kandidatens ärende eller testade DEV-version är ogiltig.", 400);
      }
      try {
        const token = await githubToken("candidate_check");
        const item = await workItem(token, data.itemId);
        if (!item.ready_for_human_acceptance || !configuredWorkItem(item) ||
            !await verifyReleaseSources(token, item, data.testedDevSha)) {
          return fail("Pilotens registrerade PR-underlag kunde inte verifieras.", 409);
        }
        const status = await inspectCandidate(token, item, data.candidateIssue, data.testedDevSha);
        return json({ ok: true, ...status });
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        console.error("OLYMPIA candidate check failed", code);
        return fail("Kandidatstatus kunde inte verifieras just nu. Slutgodkännandet är låst; försök igen.", 502);
      }
    }

    if (!DECISIONS.has(data.decision)) return fail("Ogiltigt beslut.", 400);
    if (typeof data.itemId !== "string" || !/^(?:PILOT-[0-9]{3}|PR-[1-9][0-9]*)$/.test(data.itemId)) return fail("Ogiltigt ärende-ID.", 400);
    if (typeof data.testedDevSha !== "string" || !/^[0-9a-f]{40}$/i.test(data.testedDevSha)) return fail("Testad DEV-version saknas eller är ogiltig.", 400);

    const token = await githubToken(data.decision);
    const item = await workItem(token, data.itemId);
    if (!item.ready_for_human_acceptance || !/^[0-9a-f]{40}$/i.test(item.dev_sha || "") || !configuredWorkItem(item)) {
      return fail("Pilotens källversion eller PR-underlag är inte verifierat. Ingen skrivning utfördes.", 409);
    }
    if (["accept", "pandoras_ask", "release_package", "final_approval"].includes(data.decision) &&
        !await verifyReleaseSources(token, item, data.testedDevSha)) {
      return fail("Pilotens registrerade PR-underlag finns inte i den testade DEV-versionen. Ingen skrivning utfördes.", 409);
    }

    if (data.decision !== "final_approval") {
      const ref = await gh(token, "/repos/" + OWNER + "/" + REPO + "/git/ref/heads/development");
      if (ref.object?.sha !== data.testedDevSha) {
        return fail("DEV har ändrats sedan sidan hämtades. Uppdatera OLYMPIA och prova igen.", 409);
      }
    }

    if (data.decision === "final_approval") {
      let candidate;
      try {
        candidate = await verifyCandidate(token, item, data);
        const login = await appBotLogin();
        if (await publishedSibling(token, await decisionJournal(token, login), item, data.candidateIssue, data.testedDevSha, login))
          return fail("Samma verifierade utveckling har redan publicerats via en annan kandidat.", 409);
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        console.error("OLYMPIA LIVE final approval candidate verification failed", JSON.stringify({ code: code || "UNKNOWN" }));
        if (isTransientCandidateReadError(code)) {
          return fail("GitHub kunde inte verifiera releasekontrollerna just nu. Ingen LIVE-ändring gjordes; uppdatera status och försök igen.", 503);
        }
        const messages: Record<string, string> = {
          CANDIDATE_REPLACEMENT_REGISTERED: "En ersättning har registrerats. Granska ersättningsförslaget på GitHub.",
          CANDIDATE_CI_IN_PROGRESS: "CI pågår för releaseförslaget.",
          CANDIDATE_INPUT_INVALID: "Kandidatens ID eller SHA saknas.",
          CANDIDATE_DECISION_MISMATCH: "Kandidatbeslutet hör inte till det här ärendet.",
          DECISION_ALREADY_CLAIMED: "Beslut finns redan. Kontrollera PR och beslutsjournal före ny release.",
      CANDIDATE_NOT_READY: "Releasekandidaten är inte verifierad. LIVE förblir oförändrat.",
          CANDIDATE_REPORT_INCOMPLETE: "Kandidatrapporten saknar nödvändiga uppgifter.",
          LIVE_BASE_PROTECTION_UNVERIFIED: "OLYMPIA spärrar LIVE-godkännandet här tills en administratör aktiverar obligatorisk check och uppdaterad gren vid merge till main.",
      LIVE_BASELINE_CHANGED: "LIVE har ändrats sedan kandidaten skapades. Skapa en ny kandidat.",
          RELEASE_PR_NOT_VALID: "Releaseförslaget är inte öppet, mergebart och verifierat mot main.",
          CANDIDATE_CHECKS_NOT_GREEN: "Releaseförslagets CI-kontroller är inte godkända. LIVE förblir oförändrat.",
          CANDIDATE_STATUS_NOT_GREEN: "Releaseförslagets statuskontroller är inte godkända. LIVE förblir oförändrat.",
          RELEASE_PR_DECISION_MISMATCH: "Releaseförslaget pekar på ett annat Zeus-beslut.",
          CANDIDATE_HEAD_CHANGED: "Releaseförslaget har ändrats. Aktuell SHA och dess kontroller måste hämtas igen.",
          CANDIDATE_HEAD_UNATTESTED: "Kandidatrapporten saknar verifierad aktuell PR-commit. Kör om kandidatbygget från beslutsjournalen.",
      CANDIDATE_TREE_MISMATCH: "Releaseförslagets kod avviker från den testade kandidaten.",
          DEPLOYMENT_MANIFEST_UNVERIFIED: "Aktuell DEV- eller LIVE-publicering kunde inte verifieras. Slutgodkännandet spärrades; ingen ändring gjordes i LIVE.",
        };
        return fail(requirementMessage(code) || messages[code] || "Kandidaten kunde inte verifieras. LIVE förblir oförändrat.", 409);
      }
      // LIVE approval requires a real, verified preview of the exact release PR SHA.
      // A green build artifact alone must never authorize publication.
      const previewUrl = await readPreviewReceipt(candidate.comments, candidate.pr.head.sha, candidate.pr.number) ||
        await verifiedCandidatePreview(token, candidate.pr.head.sha);
      if (!previewUrl) return fail("Kandidatens Cloudflare-preview kunde inte verifieras. LIVE förblir oförändrat.", 409);
      try {
        await claimDecision(gh, token, { environment: "main", number: candidate.pr.number, head: data.releasePrSha,
          base: candidate.liveSha, actor: user.id, issue: data.candidateIssue, tested: data.testedDevSha });
      } catch (error) {
        return fail("Releasebeslutets lås kunde inte bekräftas. Kontrollera beslutsjournalen och PR innan nästa försök.", 409);
      }
      const approvalIssue = await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues", {
        method: "POST",
        body: JSON.stringify({ title: title(item, data.decision), body: issueBody(item, { ...data, releaseGroup: "Kandidat #" + data.candidateIssue }, user.email) }),
      });
      const liveBeforeMerge = await gh(token, "/repos/" + OWNER + "/" + REPO + "/commits/main");
      if (liveBeforeMerge.sha !== candidate.liveSha) {
        return fail("LIVE ändrades under slutgodkännandet. Skapa en ny kandidat; LIVE är oförändrat.", 409);
      }
      const releaseBeforeMerge = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + candidate.pr.number);
      if (replacementLabel(releaseBeforeMerge)) return fail("En ersättning har registrerats för kandidaten. Granska ersättningsförslaget.", 409);
      if (releaseBeforeMerge.head?.sha !== data.releasePrSha) {
        return fail("Releaseförslagets SHA ändrades efter Zeus-godkännandet. Ingen merge genomfördes; hämta aktuell status igen.", 409);
      }
      let merged;
      try {
        merged = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + candidate.pr.number + "/merge", {
        method: "PUT",
        body: JSON.stringify({ sha: data.releasePrSha, merge_method: "squash" }),
        });
      } catch (_) {
        const observed = await gh(token, "/repos/" + OWNER + "/" + REPO + "/pulls/" + candidate.pr.number).catch(() => null);
        if (observed?.merged !== true || observed.head?.sha !== data.releasePrSha || observed.base?.ref !== "main" ||
            !/^[a-f0-9]{40}$/.test(observed.merge_commit_sha || ""))
          return fail("Releasebeslut #" + approvalIssue.number + " är sparat. Mergeutfallet är obekräftat. Kontrollera PR och manifest innan återupptagning.", 502);
        merged = { merged: true, sha: observed.merge_commit_sha };
      }
      if (!merged.merged || !/^[a-f0-9]{40}$/.test(merged.sha || "")) return fail("Slutgodkännandet sparades, men GitHub kunde inte merge:a releaseförslaget. LIVE ändrades inte.", 502);
      const finalBody = issueBody(item, { ...data, releaseGroup: "Kandidat #" + data.candidateIssue }, user.email) +
        "\n\n## OLYMPIA LIVE release\n- Merge SHA: " + merged.sha +
        "\n- Status: LIVE deploy startad; OLYMPIA verifierar publicerad version.";
      try {
        await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues/" + approvalIssue.number, {
          method: "PATCH",
          body: JSON.stringify({ body: finalBody }),
        });
      } catch (_error) {
        console.error("OLYMPIA LIVE merge succeeded but journal update failed", approvalIssue.number);
      }
      return json({
        ok: true,
        message: "Slutgodkännandet sparades. Releaseförslaget är mergat till LIVE och Pages-deploy startar.",
        issue: { number: approvalIssue.number, url: approvalIssue.html_url },
        releasePr: { number: candidate.pr.number, url: candidate.pr.html_url },
        mergeSha: merged.sha,
        itemId: item.id,
        devSha: data.testedDevSha,
        decision: data.decision,
      });
    }

    if (data.decision === "pandoras_ask" || data.decision === "release_package") {
      const issues = await decisionJournal(token, await appBotLogin());
      const accepted = await hasAcceptedFeatureVersion(token, issues as any[], item, data.testedDevSha);
      if (!accepted) return fail("Godkänn ändringen i DEV först. Om berörda filer har ändrats sedan godkännandet behöver du prova igen.", 409);
      if (data.decision === "pandoras_ask") {
        const appLogin = await appBotLogin();
        const live = await gh(token, "/repos/" + OWNER + "/" + REPO + "/commits/main");
        const prior = (issues as any[]).filter(issue => {
          const body = String(issue.body || "");
          return issue.user?.login === appLogin && !issue.pull_request &&
            body.includes("- Beslut: PANDORAS ASK") && body.split("\n").includes("- Ärende-ID: " + item.id) &&
            /^[0-9a-f]{40}$/i.test(body.match(/- Testad DEV-commit \(full SHA\): ([0-9a-f]{40})/i)?.[1] || "");
        }).sort((a, b) => Date.parse(b.created_at || "") - Date.parse(a.created_at || ""));
        for (const previous of prior) {
          const previousBody = String(previous.body || "");
          const previousTestedSha = previousBody.match(/- Testad DEV-commit \(full SHA\): ([0-9a-f]{40})/i)?.[1];
          if (!previousTestedSha || !await hasAcceptedFeatureVersion(token, issues as any[], item, previousTestedSha)) continue;
          if (withdrawnJournal(previous)) return fail(withdrawnCandidate.message, 409);
          const comments = await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues/" + previous.number + "/comments?per_page=100");
          const reports = (comments as any[]).filter(comment => {
            const body = String(comment.body || "");
            return comment.user?.login === "github-actions[bot]" &&
              body.includes("## OLYMPIA release candidate") &&
              body.includes("- Verified DEV SHA: " + previousTestedSha);
          }).sort((a, b) => Date.parse(b.created_at || "") - Date.parse(a.created_at || ""));
          const latest = reports[0];
          const baseline = String(latest?.body || "").match(/- LIVE rollback baseline: ([0-9a-f]{40})/i)?.[1];
          if (latest && baseline && baseline !== live.sha) continue;
          if (/(?:READY_FOR_REVIEW|READY_FOR_ZEUS_FINAL_APPROVAL)/.test(String(latest?.body || ""))) {
            return json({
              ok: true,
              message: "LIVE-kandidaten för det här ärendet är redan förberedd. OLYMPIA återanvänder samma beslut och releaseförslag.",
              issue: { number: previous.number, url: previous.html_url },
              requestBranch: null,
              candidateStarted: true,
              itemId: item.id,
              devSha: data.testedDevSha,
              decision: data.decision,
            });
          }
          try {
            const state = await inspectCandidate(token, item, previous.number, previousTestedSha);
            if (state.reasonCode !== "CANDIDATE_WORKFLOW_BLOCKED" || state.releasePrNotCreated !== true)
              return fail(state.message || "Verifiera befintligt releaseärende före ny begäran.", 409);
            const requestBranch = await startCandidateRequest(token, previous.number, item, { ...data, testedDevSha: previousTestedSha }, state.candidateRunUrl ?? undefined);
            return json({
              ok: true,
              message: "Pandoras ask återupptogs på samma beslut. Ingen dubblett av releaseförslaget skapas.",
              issue: { number: previous.number, url: previous.html_url },
              requestBranch,
              candidateStarted: true,
              itemId: item.id,
              devSha: data.testedDevSha,
              decision: data.decision,
            });
          } catch (_error) {
            return fail("Den befintliga Pandoras ask kunde inte återupptas säkert. LIVE är oförändrat.", 503);
          }
        }
      }
    }

    const decisionIssue = await gh(token, "/repos/" + OWNER + "/" + REPO + "/issues", {
      method: "POST",
      body: JSON.stringify({ title: title(item, data.decision), body: issueBody(item, data, user.email) }),
    });
    let requestBranch: string | null = null;
    let candidateStarted: boolean | null = null;
    if (data.decision === "pandoras_ask") {
      try {
        requestBranch = await startCandidateRequest(token, decisionIssue.number, item, data);
        candidateStarted = true;
      } catch (requestError) {
        candidateStarted = false;
        console.error("OLYMPIA decision saved but release candidate request did not start", decisionIssue.number);
      }
    }
    return json({
      ok: true,
      message: data.decision === "release_package"
        ? "Ändringen lades i releasepaketet. Ingen LIVE-PR har startats."
        : candidateStarted === true
        ? "Pandoras ask registrerades. En selektiv LIVE-PR förbereds från verifierad kod; inget publiceras ännu."
        : candidateStarted === false
        ? "Pandoras ask registrerades, men kandidatkontrollen kunde inte starta. LIVE är oförändrat."
        : "Beslutet sparades i GitHub. OLYMPIA är uppdaterat.",
      issue: { number: decisionIssue.number, url: decisionIssue.html_url },
      requestBranch,
      candidateStarted,
      itemId: item.id,
      devSha: data.testedDevSha,
      decision: data.decision,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN";
    if (message === "OLYMPIA_BACKEND_NOT_CONFIGURED") return fail("GitHub App saknas i DEV-serverhemligheterna. Ingen skrivning utfördes.", 503);
    if (message === "GITHUB_APP_TOKEN_PERMISSIONS_UNVERIFIED") return fail("GitHub kunde inte verifiera appens behörigheter för åtgärden.", 503);
    if (message === "WORK_QUEUE_UNKNOWN") return fail("Ärendekön kunde inte verifieras. Ingen skrivning utfördes.", 503);
    if (message === "WORK_ITEM_NOT_FOUND") return fail("Ärendet hittades inte.", 404);
    if (message === "SOURCE_PR_NOT_MERGED_TO_DEV" || message === "SOURCE_PR_NOT_IN_DEV") return fail("PR:en måste vara mergad till DEV innan den kan godkännas eller skickas vidare.", 409);
    if (message === "SOURCE_PR_FILES_UNKNOWN") return fail("PR:ens ändrade filer kunde inte läsas.", 502);
    console.error("OLYMPIA decision bridge failed", message);
    return fail("Åtgärdens utfall är obekräftat. Kontrollera GitHub-journalen, PR och publiceringsmanifestet innan ett nytt försök.", 502);
  }
}
