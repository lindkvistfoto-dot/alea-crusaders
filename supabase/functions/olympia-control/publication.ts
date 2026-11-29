const cloudflare = "https://development.alea-crusaders.pages.dev";
const githubPages = "https://lindkvistfoto-dot.github.io/alea-crusaders";
const shaPattern = /^[a-f0-9]{40}$/;

export async function readPublication(environment: "main" | "development") {
  const base = environment === "development" ? cloudflare : githubPages;
  const manifest = await readManifest(base);
  if (manifest.environment !== environment || !shaPattern.test(manifest.source_sha) ||
      (environment === "development" && manifest.branch !== "development")) {
    throw new Error("DEPLOYMENT_MANIFEST_UNVERIFIED");
  }
  return manifest;
}

async function readManifest(base: string) {
  const response = await fetch(base + "/deployment-manifest.json", {
    headers: { Accept: "application/json", "Cache-Control": "no-cache" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("DEPLOYMENT_MANIFEST_UNVERIFIED");
  return await response.json();
}

export function immutablePreview(value: unknown): string | null {
  try {
    const url = new URL(String(value));
    return /^https:\/\/[a-f0-9]{8}\.alea-crusaders\.pages\.dev\/$/.test(url.href) ? url.origin : null;
  } catch { return null; }
}

export async function checkPreview(value: unknown, sha: string, branch?: string, hosting?: {sha: string, pr: number}) {
  const origin = immutablePreview(value);
  if (!origin || !shaPattern.test(sha)) return null;
  try {
    const manifest = await readManifest(origin);
    if (manifest.environment !== "preview" || !manifest.branch || ["main", "development"].includes(manifest.branch) ||
        (branch && manifest.branch !== branch) || manifest.source_sha !== sha ||
        (immutablePreview(manifest.deployment_url) !== origin &&
          (branch || manifest.branch !== "candidate-" + sha || manifest.deployment_url !== ""))) return null;
    if (hosting || manifest.hosting_sha !== undefined) {
      if (!shaPattern.test(String(manifest.hosting_sha)) || !shaPattern.test(String(manifest.candidate_tree_sha)) ||
          !shaPattern.test(String(manifest.live_base_sha)) || !/^[a-f0-9]{64}$/.test(String(manifest.artifact_sha256)) ||
          !Number.isSafeInteger(manifest.release_pr) || manifest.release_pr < 1 ||
          !new RegExp("^olympia/preview/pr-" + manifest.release_pr + "-[a-f0-9]{16}$").test(manifest.branch) ||
          immutablePreview(manifest.deployment_url) !== origin ||
          (hosting && (manifest.hosting_sha !== hosting.sha || manifest.release_pr !== hosting.pr))) return null;
    }
    if (!branch) {
      const page = await fetch(origin + "/", { method: "HEAD", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000) });
      const directives = (page.headers.get("Content-Security-Policy") || "").split(";").map(d => d.trim().split(/\s+/));
      const connect = directives.find(([name]) => name === "connect-src");
      const form = directives.find(([name]) => name === "form-action");
      if (!page.ok || !connect || !form || !connect.slice(1).every(s => ["'self'", "https://wkiuyklzzroavclnsxna.supabase.co", "wss://wkiuyklzzroavclnsxna.supabase.co"].includes(s)) ||
          form.length !== 2 || form[1] !== "'self'") return null;
    }
    return origin + "/";
  } catch { return null; }
}

export async function readPreviewReceipt(comments: any[], sha: string, pr: number) {
  if (!Number.isSafeInteger(pr) || pr <= 0 || !shaPattern.test(sha)) return null;
  for (const comment of [...comments].reverse()) {
    if (comment.user?.login !== "github-actions[bot]") continue;
    const lines = String(comment.body || "").split("\n");
    if (lines[0] !== "## OLYMPIA verified preview" || !lines.includes("- Release PR: #" + pr) ||
        !lines.includes("- Release head SHA: " + sha)) continue;
    const urls = lines.filter(line => line.startsWith("- Preview: "));
    const hosting = lines.filter(line => line.startsWith("- Pages hosting SHA: "));
    const expected = hosting[0]?.slice("- Pages hosting SHA: ".length);
    if (hosting.length && (hosting.length !== 1 || !shaPattern.test(expected || ""))) return null;
    if (urls.length === 1) return await checkPreview(urls[0].slice("- Preview: ".length), sha, undefined,
      expected ? {sha: expected, pr} : undefined);
  }
  return null;
}

export function cloudflareCheckUrl(checks: any, sha: string) {
  const run = checks.check_runs?.find((entry: any) => entry.name === "Cloudflare Pages" &&
    entry.status === "completed" && entry.conclusion === "success" && entry.head_sha === sha);
  const match = String(run?.output?.summary || "").match(/https:\/\/[0-9a-f]{8}\.alea-crusaders\.pages\.dev\b/);
  return match?.[0] || null;
}
