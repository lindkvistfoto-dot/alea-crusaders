// Both the status read and final decision use this module. Only fixed provider
// origins and validated repository identifiers enter outbound requests.
const live = "wbmosmkirsitkonejzpg";
const dev = "wkiuyklzzroavclnsxna";
const hash = /^[0-9a-f]{64}$/;
const key = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,139}$/;
const filePath = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[\w./-]+$/;
const migration = /^supabase\/migrations\/(\d{14})_[\w-]+\.sql$/;
const known: Record<string, any> = {
  "PR-940": {
    files: ["features/map/polygon-studio.js", "features/map/kartakademin-renderer.js", "features/map/kartakademin-actions.js"],
    migrations: ["supabase/migrations/20261117225000_arcane_kartakademin.sql"],
  },
  "PR-951": {
    files: ["features/map/adventure-hex.js", "features/map/polygon-edit-geometry.js", "features/map/kartakademin-mask.js"],
    migrations: ["supabase/migrations/20261122212206_adventure_map_figures.sql"],
  },
};
function block(detail: string): never { throw new Error("RELEASE_REQUIREMENT: " + detail); }
export function requirementMessage(code: string) {
  return code.startsWith("RELEASE_REQUIREMENT: ") ? code.slice("RELEASE_REQUIREMENT: ".length) : null;
}
async function digest(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
}
async function audit(project: string, path: string, query?: string) {
  const token = Deno.env.get("OLYMPIA_SUPABASE_AUDIT_TOKEN");
  if (!token) block("Supabase: läsåtkomst till releaseunderlaget saknas. Anslut en projektavgränsad lästoken.");
  const response = await fetch("https://api.supabase.com/v1/projects/" + project + path, {
    method: query ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: query ? JSON.stringify({ query }) : undefined,
  });
  if (!response.ok) block("Supabase: läskontrollen för " + project + " misslyckades (" + response.status + "). Kontrollera läsbehörigheten.");
  const result = await response.json();
  if (!Array.isArray(result)) block("Supabase: ofullständigt svar från releasegranskningen.");
  return result;
}
async function checkAsset(asset: any, project: string) {
  if (!key.test(asset?.asset_key || "") || !hash.test(asset?.webp_sha256 || "") || typeof asset.alpha !== "boolean") block("HERMES: ogiltig bildidentitet, alfakanal eller SHA-256.");
  const rows = await audit(project, "/database/query/read-only", "select asset_path, app_sha256, alpha_preserved from public.arcane_system_assets where asset_key = '" + asset.asset_key + "'");
  const path = "hermes/system-asset/" + asset.asset_key + "/" + asset.webp_sha256 + ".webp";
  if (rows.length !== 1 || rows[0].asset_path !== path || rows[0].app_sha256 !== asset.webp_sha256 || rows[0].alpha_preserved !== asset.alpha)
    block("HERMES: verifiera registrering, version och transparens för " + asset.asset_key + " i " + project + ".");
  const response = await fetch("https://" + project + ".supabase.co/storage/v1/object/public/alea-hermes-public/" + path, {
    redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok || await digest(await response.arrayBuffer()) !== asset.webp_sha256)
    block("HERMES: kontrollera publicerade WebP-bytes för " + asset.asset_key + ".");
}

export async function verifyInventory({ id, changes, registered, images, tree, readFile, mergedPr }: any) {
  const declaration = registered || {};
  if (!declaration || typeof declaration !== "object" || Array.isArray(declaration) ||
      Object.keys(declaration).some(k => !["files", "migrations", "assets", "functions", "prs"].includes(k) || !Array.isArray(declaration[k])))
    block("OLYMPIA: kontrollera beroendefilens format.");
  const required = known[id] || {};
  const names = changes.map((f: any) => f.filename);
  const nodes = new Map<string, any>(tree.map((n: any) => [n.path, n]));
  for (const path of [...(required.files || []), ...(declaration.files || [])]) {
    const name = typeof path === "string" ? path : path.path;
    const node = nodes.get(name);
    if (!filePath.test(name) || node?.type !== "blob" || !/^100(644|755)$/.test(node.mode) ||
        (typeof path !== "string" && (!/^[a-f0-9]{40}$/.test(path.blob) || node.sha !== path.blob)))
      block("GitHub: kandidatens beroende saknas eller har fel version. Kontrollera " + name + ".");
  }
  for (const n of declaration.prs || []) {
    if (!Number.isSafeInteger(n) || n < 1 || !await mergedPr(n)) block("GitHub: verifiera beroende-PR #" + n + " i LIVE-basen.");
  }
  const migrations = new Set<string>([...(required.migrations || []), ...(declaration.migrations || []), ...names.filter((p: string) => p.startsWith("supabase/migrations/"))]);
  const versions = new Set<string>();
  for (const path of migrations) {
    const version = path.match(migration)?.[1];
    if (!version || versions.has(version) || !nodes.has(path) ||
        tree.filter((n: any) => n.path.startsWith("supabase/migrations/" + version + "_")).length !== 1)
      block("Supabase: saknad, raderad eller dubblerad migrationsversion för " + path + ".");
    versions.add(version);
    const changed = changes.find((entry: any) => entry.filename === path);
    if (changed && changed.status !== "added") block("Supabase: historisk migration ändras. Förbered en ny framåtriktad migration för " + path + ".");
    const bytes = await readFile(path);
    const rows = await audit(live, "/database/query/read-only", "select version, encode(sha256(convert_to(array_to_string(statements, chr(10)), 'UTF8')), 'hex') as sha256 from supabase_migrations.schema_migrations where version = '" + version + "'");
    if (rows.length !== 1 || rows[0].sha256 !== await digest(bytes.buffer))
      block("Supabase LIVE: kontrollera applicering och exakt SQL-innehåll för " + version + ". Separat databasbeslut krävs vid avvikelse.");
  }
  const functions = declaration.functions || [];
  for (const path of names.filter((p: string) => p.startsWith("supabase/functions/"))) {
    const slug = path.split("/")[2];
    if (slug === "_shared" || !functions.some((f: any) => f.slug === slug)) block("Edge Functions: registrera berörda LIVE-funktioner och granskade bundle-hashar för " + path + ".");
  }
  if (functions.length) {
    const deployed = await audit(live, "/functions");
    for (const f of functions) {
      if (!key.test(f.slug) || !hash.test(f.sha256) || !deployed.some((x: any) => x.slug === f.slug && x.status === "ACTIVE" && x.ezbr_sha256 === f.sha256))
        block("Edge Functions: verifiera LIVE-distributionen av " + f.slug + ".");
    }
  }
  const assetSensitive = names.some((p: string) => /^(hermes\/core\/queue\/|features\/(?:hermes-|trophy-room\/|honors\/|arcane-gallery\/|party\/|messenger\/|map\/adventure-gallery))/.test(p));
  if (assetSensitive && !Array.isArray(declaration.assets) && !images.length)
    block("HERMES: registrera granskade bildberoenden för " + id + " innan LIVE-beslut.");
  for (const asset of declaration.assets || []) await checkAsset(asset, live);
  for (const asset of images) await checkAsset(asset, dev);
}
