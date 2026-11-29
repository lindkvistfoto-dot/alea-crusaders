type Action = { environment: "development" | "main"; number: number; head: string; base: string; actor: string; issue?: number; tested?: string; reviewedBase?: string };
const api = "/repos/lindkvistfoto-dot/alea-crusaders";

function refName(environment: string, number: number, head: string, base: string) {
  return "tags/olympia-decisions/" + environment + "/pr-" + number + "/" + head + "-" + base;
}
export async function claimed(gh: Function, token: string, environment: string, number: number, head: string, base: string) {
  try {
    await gh(token, api + "/git/ref/" + refName(environment, number, head, base));
    return true;
  } catch (e) {
    if (e instanceof Error && e.message === "GITHUB_REQUEST_FAILED_404") return false;
    throw e;
  }
}
// An annotated tag holds the user, tested code and baseline. Only the caller
// that created its immutable ref may continue to the external merge operation.
export async function claimDecision(gh: Function, token: string, action: Action) {
  const ref = refName(action.environment, action.number, action.head, action.base);
  const tag = await gh(token, api + "/git/tags", {
    method: "POST", body: JSON.stringify({ tag: ref.slice(5), message: JSON.stringify(action),
      object: action.head, type: "commit",
      tagger: { name: "OLYMPIA", email: "olympia@users.noreply.github.com", date: new Date().toISOString() } }),
  });
  try {
    await gh(token, api + "/git/refs", { method: "POST", body: JSON.stringify({ ref: "refs/" + ref, sha: tag.sha }) });
  } catch (e) {
    if (e instanceof Error && e.message === "GITHUB_REQUEST_FAILED_422" &&
        await claimed(gh, token, action.environment, action.number, action.head, action.base)) throw new Error("DECISION_ALREADY_CLAIMED");
    throw e;
  }
}

export function replacementLabel(pr: any) {
  return pr?.labels?.find((label: any) => String(label?.name || "").startsWith("olympia:replaced-by-"))?.name || "";
}
