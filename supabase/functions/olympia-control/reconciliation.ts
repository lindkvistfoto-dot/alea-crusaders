export interface CandidateStatus {
  ready: boolean;
  blocked: boolean;
  stage?: string;
  message: string;
  reasonCode?: string;
  readinessVersion?: number;
  releasePr?: number | null;
  releasePrNotCreated?: boolean;
  replacementPr?: number;
  releaseUrl?: string | null;
  releasePrSha?: string | null;
  candidateRunUrl?: string | null;
  candidateTreeSha?: string | null;
  previewUrl?: string | null;
  liveMergeSha?: string;
  liveSha?: string;
  published?: boolean;
  remaining?: string[];
  publishedSha?: string | null;
  priorFailure?: string;
  historicalFailure?: boolean;
  failedStep?: string;
  checkedBase?: string;
  reviewedBase?: string;
  nextAction?: string;
}

export function withdrawnJournal(issue: { state?: string, state_reason?: string | null }) {
  return issue.state === "closed" && issue.state_reason === "not_planned";
}

export const withdrawnCandidate: CandidateStatus = {
  ready: false, blocked: false, stage: "withdrawn",
  message: "LIVE-ärendet har avslutats utan fortsatt kandidatbeställning.",
};

const sha = /^[a-f0-9]{40}$/;

export async function collectPages(read: (page: number) => Promise<any[]>) {
  const rows = [];
  for (let page = 1; page <= 20; page++) {
    const batch = await read(page);
    if (!Array.isArray(batch)) break;
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
  throw new Error("CANDIDATE_JOURNAL_INCOMPLETE");
}

export function candidateReports(comments: any[], tested: string) {
  return comments.filter(comment => {
    const lines = String(comment.body || "").split(/\r?\n/);
    return comment.user?.login === "github-actions[bot]" && lines[0] === "## OLYMPIA release candidate" &&
      lines.includes("- Verified DEV SHA: " + tested);
  }).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || Number(b.id) - Number(a.id));
}

export function publicationReceipt(body: string, source: number, journal: number, tested: string, pr: any, app: string, tree: string) {
  const lines = body.split(/\r?\n/);
  const release = String(pr?.body || "").split(/\r?\n/);
  const reportedHead = lines.find(line => line.startsWith("- Release head SHA: "));
  return lines.some(line => ["- Status: READY_FOR_REVIEW", "- Status: READY_FOR_ZEUS_FINAL_APPROVAL"].includes(line)) &&
    lines.includes("- Verified DEV SHA: " + tested) && sha.test(tree) && lines.includes("- Candidate tree SHA: " + tree) &&
    (!reportedHead || reportedHead === "- Release head SHA: " + pr?.head?.sha) &&
    pr?.merged === true && pr.base?.ref === "main" && pr.user?.login === app && sha.test(pr.merge_commit_sha) &&
    release.includes("- Zeus decision journal: #" + journal) && release.includes("- Approved DEV test version: " + tested) &&
    release.some(line => line.startsWith("- Source DEV PRs: ") && line.slice(18).split(/,\s*/).includes("#" + source));
}

export function deliveredFiles(changes: any[], source: Map<string, string>, live: Map<string, string>) {
  if (!changes.length) return false;
  return changes.every(change => {
    const path = change.filename;
    if (typeof path !== "string" || !path) return false;
    if (change.status === "removed") return !source.has(path) && !live.has(path);
    if (!["added", "modified", "renamed", "copied", "changed"].includes(change.status)) return false;
    if (change.status === "renamed" && (!change.previous_filename || source.has(change.previous_filename) || live.has(change.previous_filename))) return false;
    return source.has(path) && source.get(path) === live.get(path);
  });
}


export function integratedSource(receipt: {published: string, tree: string, sources: {pr: number, source: string}[]},
    published: string, deployedTree: string, pr: number, source: string) {
  return sha.test(published) && sha.test(deployedTree) && sha.test(source) &&
    published === receipt.published && deployedTree === receipt.tree &&
    receipt.sources.some(entry => entry.pr === pr && entry.source === source);
}
