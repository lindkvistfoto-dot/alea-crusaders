// Both the status read and final decision use this module. Only fixed provider
// origins and validated repository identifiers enter outbound requests.
const live = "wbmosmkirsitkonejzpg";
const dev = "wkiuyklzzroavclnsxna";
const hash = /^[0-9a-f]{64}$/;
const key = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,139}$/;
const filePath = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[\w./-]+$/;
const migration = /^supabase\/migrations\/(\d{14})_[\w-]+\.sql$/;
const known: Record<string, any> = {
  "PR-923": {
    feature: "Kartverkstadens objektbibliotek",
    files: ["features/map/object-library.js"],
    migrations: ["supabase/migrations/20261117070000_arcane_object_library.sql"],
  },
  "PR-1005": {
    feature: "Troférummets Party Panel och metallnivåer",
    files: ["features/party/conversation.js", "features/party/login-panel.js"],
    migrations: ["supabase/migrations/20261129105521_trophy_room_art_recovery.sql","supabase/migrations/20261129233724_honor_grant_award_tier.sql"],
  },
  "PR-940": {
    feature: "Kartakademin",
    files: ["features/map/polygon-studio.js", "features/map/kartakademin-renderer.js", "features/map/kartakademin-actions.js"],
    migrations: ["supabase/migrations/20261117225000_arcane_kartakademin.sql"],
  },
  "PR-951": {
    feature: "Äventyrsvyn",
    files: ["features/map/adventure-hex.js", "features/map/polygon-edit-geometry.js", "features/map/kartakademin-mask.js"],
    migrations: ["supabase/migrations/20261122212206_adventure_map_figures.sql"],
  },
  "PR-961": {
    feature: "Objektverkstadens bildprofil",
    files: [], migrations: ["supabase/migrations/20261124054541_map_object_hermes.sql"],
  },
  "PR-964": {
    feature: "Den serverbeskurna spelarkartan",
    files: ["supabase/functions/adventure-player-map/index.ts", "supabase/functions/adventure-player-map/mask.js"], migrations: [],
  },
  "PR-965": {
    feature: "Objektbibliotekets samlingar",
    files: [], migrations: ["supabase/migrations/20261117070000_arcane_object_library.sql",
      "supabase/migrations/20261123233629_object_library_collections.sql"],
  },
  "PR-972": {
    feature: "Objektbiblioteket",
    files: ["features/map/object-library.js"],
    migrations: ["supabase/migrations/20261117070000_arcane_object_library.sql",
      "supabase/migrations/20261123233629_object_library_collections.sql"],
  },
};

export function hasBaseDependencies(id: string) {
  return Object.hasOwn(known,id);
}

// This early check can disprove readiness. The completed candidate still needs full inventory verification.
export async function baseDependencyBlocker(item: { id: string; features: string[] }, readBase: () => Promise<any>) {
  const required = known[item.id];
  if (!required) return null;
  const planned = new Set(item.features);
  const needed = [...required.files, ...required.migrations].filter(path => !planned.has(path));
  if (!needed.length) return null;
  const tree = await readBase();
  if (tree?.truncated !== false || !Array.isArray(tree.tree))
    throw new Error("LIVE_DEPENDENCY_TREE_UNVERIFIED");
  const paths = new Set(tree.tree.filter((n: any) => n.type === "blob" && /^100(644|755)$/.test(n.mode)).map((n: any) => n.path));
  const missing = needed.filter(path => !paths.has(path));
  if (!missing.length) return null;
  return { ready: false, blocked: true, stage: "blocked", reasonCode: "LIVE_BASE_DEPENDENCIES_MISSING",
    message: required.feature + ": LIVE-basen saknar filer som också ligger utanför den planerade ändringen. " +
      "Förbered en gemensam kandidat med grundfunktionen. Saknas: " + missing.join(", ") + "." };
}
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

async function checkPrivateAsset(asset: any) {
  const match = /^hermes-alea:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(asset.asset_key);
  if (!match || !hash.test(asset.webp_sha256) || typeof asset.alpha !== "boolean") block("HERMES ALEA: ogiltig derivatidentitet.");
  // The existing publisher verified private bytes before activation. Its active
  // projection and unchanged Storage object are required; no signed URL leaves ALEA.
  const rows = await audit(live, "/database/query/read-only",
    "select j.output_sha256, a.alpha_preserved from public.hermes_alea_assets a " +
    "join public.hermes_alea_jobs j on a.asset_key = 'hermes-alea:' || j.id::text " +
    "join storage.objects o on o.bucket_id='hermes-alea-display' and o.name=a.asset_path " +
    "where a.publication_status='published' and j.state='activated' and j.verified_at is not null " +
    "and o.updated_at <= j.verified_at and j.output_path=a.asset_path and j.output_deleted_at is null " +
    "and j.output_delete_reserved_at is null and j.id='" + match[1] + "'::uuid");
  if (rows.length !== 1 || rows[0].output_sha256 !== asset.webp_sha256 || rows[0].alpha_preserved !== asset.alpha)
    block("HERMES ALEA: kontrollera aktivering, bildpekare och verifierat privat derivat för " + asset.asset_key + ".");
}

async function checkRelation(requirement: any) {
  const ident = /^[a-z_][a-z0-9_]{0,62}$/;
  if (!ident.test(requirement.table || "") || ["columns", "indexes", "policies"].some(k =>
      !Array.isArray(requirement[k]) || requirement[k].some((x: string) => !ident.test(x))) ||
      typeof requirement.rls !== "boolean") block("Supabase: relationens schemakontrakt är ogiltigt.");
  const query = "select c.relrowsecurity as rls, " +
    "array(select a.attname from pg_catalog.pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped) as columns, " +
    "array(select i.indexname from pg_catalog.pg_indexes i where i.schemaname='public' and i.tablename=c.relname) as indexes, " +
    "array(select p.polname from pg_catalog.pg_policy p where p.polrelid=c.oid) as policies " +
    "from pg_catalog.pg_class c where c.relnamespace='public'::regnamespace and c.relname='" + requirement.table + "'";
  for (const project of [dev, live]) {
    const [row] = await audit(project, "/database/query/read-only", query);
    if (!row || row.rls !== requirement.rls || ["columns", "indexes", "policies"].some(k =>
        requirement[k].some((name: string) => !row[k]?.includes(name))))
      block("Supabase: " + project + " saknar begärt schema, index eller RLS för public." + requirement.table + ".");
  }
}

export async function verifyInventory({ id, changes, registered, images, tree, readFile, mergedPr, published = false }: any) {
  const declaration = registered || {};
  if (!declaration || typeof declaration !== "object" || Array.isArray(declaration) ||
      Object.keys(declaration).some(k => !["files", "migrations", "assets", "functions", "prs", "relations", "rpcs"].includes(k) || !Array.isArray(declaration[k])))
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
    const query = "select version, encode(sha256(convert_to(array_to_string(statements, chr(10)), 'UTF8')), 'hex') as sha256 from supabase_migrations.schema_migrations where version = '" + version + "'";
    const expected = await digest(bytes.buffer);
    const registries = await Promise.all([dev, live].map(project => audit(project, "/database/query/read-only", query)));
    for (const [i, rows] of registries.entries()) {
      if (rows.length !== 1 || rows[0].sha256 !== expected)
        block("Supabase " + (i === 0 ? "DEV" : "LIVE") + ": kontrollera applicering och exakt SQL-innehåll för " + version + ". Registrera ett separat databasbeslut vid avvikelse.");
    }
  }
  const functions = declaration.functions || [];
  for (const path of names.filter((p: string) => p.startsWith("supabase/functions/"))) {
    const slug = path.split("/")[2];
    if (slug === "_shared" ? !functions.length || !declaration.files?.some((f: any) => f.path === path && /^[a-f0-9]{40}$/.test(f.blob)) : !functions.some((f: any) => f.slug === slug)) block("Edge Functions: registrera berörda LIVE-funktioner och granskade bundle-hashar för " + path + ".");
  }
  if (functions.length) {
    const deployed = await audit(live, "/functions");
    for (const f of functions) {
      if (!key.test(f.slug) || !hash.test(f.sha256) || !deployed.some((x: any) => x.slug === f.slug && x.status === "ACTIVE" && x.ezbr_sha256 === f.sha256))
        block("Edge Functions: verifiera LIVE-distributionen av " + f.slug + ".");
    }
  }
  const assetSensitive = names.some((p: string) => !/\.md$/i.test(p) && /^(hermes\/core\/queue\/|features\/(?:hermes-|trophy-room\/|honors\/|arcane-gallery\/|party\/|messenger\/|map\/adventure-gallery|material\/arcane-gallery))/.test(p));
  if (assetSensitive && !Array.isArray(declaration.assets) && !images.length)
    block("HERMES: registrera granskade bildberoenden för " + id + " innan LIVE-beslut.");
  for (const relation of declaration.relations || []) await checkRelation(relation);
  for (const rpc of declaration.rpcs || []) {
    if (!/^[a-z_][a-z0-9_]*$/.test(rpc.name) || !hash.test(rpc.sha256)) block("Supabase: ogiltigt RPC-kontrakt.");
    const query = "select encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') as sha256 from pg_catalog.pg_proc p " +
      "where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname='" + rpc.name + "'";
    for (const project of [dev, live]) {
      const rows = await audit(project, "/database/query/read-only", query);
      if (!rows.some(row => row.sha256 === rpc.sha256)) block("Supabase: kontrollera RPC-definitionen för " + rpc.name + " i " + project + ".");
    }
  }
  for (const asset of declaration.assets || []) {
    if (String(asset?.asset_key).startsWith("hermes-alea:")) await checkPrivateAsset(asset);
    else await checkAsset(asset, live);
  }
  for (const asset of images) {
    await checkAsset(asset, dev);
    if (published) await checkAsset(asset, live);
  }
}
