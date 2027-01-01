import { cp, readdir, mkdir, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build, defineConfig } from "vite";

function copyStaticTree(name, from, to) {
  return {
    name,
    apply: "build",
    async closeBundle() {
      await cp(resolve(from), resolve("dist", to), { recursive: true });
    },
  };
}

const cloudflareBranch = process.env.CF_PAGES === "1" ? process.env.CF_PAGES_BRANCH : "";
const isDevelopmentBuild = process.env.CF_PAGES === "1"
  ? process.env.CF_PAGES_BRANCH === "development"
  : process.env.ALEA_BUILD_ENV === "development";
const includeDevelopmentTests = isDevelopmentBuild || Boolean(cloudflareBranch && cloudflareBranch !== "main");
// DiamondView builds with its own root. Never share game startup chunks or
// copy its source into the Vite artifact. Limit review builds to its own branch.
const diamondView = (isDevelopmentBuild || cloudflareBranch === "feat/diamondview-pixi")
  ? [{
      name: "alea-build-diamondview",
      apply: "build",
      async closeBundle() {
        await build({
          root: resolve("apps/diamondview"),
          configFile: false,
          publicDir: false,
          base: "./",
          build: { outDir: resolve("dist/diamondview"), emptyOutDir: true }
        });
      }
    }]
  : [];
// Check the emitted dependency graph. A page that works when built alone
// can still import the game's startup code when the renderer is shared.
const trialIsolation = {
  name: "alea-check-prometheus-trial",
  apply: "build",
  generateBundle(_, bundle) {
    const entries = Object.values(bundle).filter(file => file.type === "chunk" && file.isEntry);
    const trials = entries.filter(file => ["prometheus89", "prometheus109"].includes(file.name));
    const game = entries.find(file => file.name === "index");
    if (trials.length !== 2 || !game) this.error("Missing game or PROMETHEUS entry in the DEV build");
    const pending = new Set(trials.map(trial => trial.fileName));
    for (const entry of entries) {
      if (entry.name === "parry164" || entry.name === "cast163" || entry.name === "pixels158" || entry.name === "motion149" || entry.name === "gaia140" || entry.name === "bystridRotation" || entry.name === "lyra139" || entry.name === "emerald118" || entry.name === "emerald119" || entry.name === "diceMax122") pending.add(entry.fileName);
    }
    for (const name of pending) {
      if (name === game.fileName) this.error("PROMETHEUS trial imports the main game entry");
      const file = bundle[name];
      if (file?.type !== "chunk") continue;
      for (const dep of [...file.imports, ...file.dynamicImports]) pending.add(dep);
    }
  },
};
const campaignBookPreview = isDevelopmentBuild || ["preview/campaign-book", "preview/campaign-presentation-admin", "preview/campaign-home-poster", "preview/campaign-admin-scope-v1", "preview/campaign-admin-archive", "preview/campaign-admin-context", "preview/campaign-scope-completion"].includes(cloudflareBranch) ||
  (!cloudflareBranch && process.env.ALEA_CAMPAIGN_BOOK_PREVIEW === "1");
const olympiaReviewBuild = /^(?:repair|fix)\/olympia-/.test(cloudflareBranch || "");
const developmentOnlyBuildPlugins = (isDevelopmentBuild || olympiaReviewBuild)
  ? [
      copyStaticTree("alea-copy-dev-storage-scope", "dev-storage-scope.js", "dev-storage-scope.js"),
      copyStaticTree("alea-copy-olympia", "olympia", "olympia"),
      copyStaticTree("alea-copy-olympia-v2", "olympia-v2", "olympia-v2"),
      {
        name: "alea-copy-olympia-ci-validation",
        apply: "build",
        async closeBundle() {
          await mkdir(resolve("dist/olympia-v2"), { recursive: true });
          await copyFile(resolve("supabase/functions/_shared/olympia-ci.js"), resolve("dist/olympia-v2/ci-validation.js"));
        },
      },
    ]
  : [];

const liveBuildIsolationPlugins = isDevelopmentBuild
  ? []
  : [{
      name: "alea-remove-dev-only-admin-tools-from-live",
      transformIndexHtml(html) {
        return html
          .replace(/<button\b(?=[^>]*\bdata-dev-only-tool="olympia")[^>]*>[\s\S]*?<\/button>/g, "")
          .replace(/<section\b(?=[^>]*\bdata-dev-only-tool="olympia")[^>]*>[\s\S]*?<\/section>/g, "");
      },
    }];

const cloudflareDeploymentManifestPlugins = process.env.CF_PAGES === "1"
  ? [{
      name: "alea-cloudflare-deployment-manifest",
      apply: "build",
      generateBundle() {
        const branch = process.env.CF_PAGES_BRANCH || "";
        const sourceSha = process.env.CF_PAGES_COMMIT_SHA || "";
        if (!/^[a-f0-9]{40}$/i.test(sourceSha)) throw new Error("Cloudflare Pages source SHA is unavailable.");
        const environment = branch === "main" ? "main" : branch === "development" ? "development" : "preview";
        if (branch.startsWith("olympia/pr-") || branch.startsWith("candidate-")) {
          this.emitFile({ type: "asset", fileName: "_headers",
            source: "/*\n  Content-Security-Policy: connect-src 'self' https://wkiuyklzzroavclnsxna.supabase.co wss://wkiuyklzzroavclnsxna.supabase.co; form-action 'self'; object-src 'none'; frame-src 'self'\n",
          });
        }
        this.emitFile({
          type: "asset",
          fileName: "deployment-manifest.json",
          source: JSON.stringify({ environment, branch, source_sha: sourceSha, deployment_url: process.env.CF_PAGES_URL || "" }),
        });
      },
    }]
  : [];

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [
    copyStaticTree("alea-copy-legacy", "legacy", "legacy"),
    copyStaticTree("alea-copy-features", "features", "features"),
    copyStaticTree("alea-copy-preview", "preview", "preview"),
    ...(includeDevelopmentTests
      ? [trialIsolation,
         {
           name: "alea-trophy-medal-dev",
           transformIndexHtml: {
             order: "pre",
             handler(html, context) {
               if (context.path !== "/index.html" && context.path !== "/") return html;
               return html.replace("</body>", '<script type="module" src="./dev-tests/trophy-medal/install.js"></script><script type="module" src="./dev-tests/place-3d/install.js"></script></body>');
             },
           },
         },
         copyStaticTree("alea-copy-party-panel-preview", "dev-tests/party-panel", "preview/party-panel"),
         copyStaticTree("alea-copy-honours-preview", "dev-tests/honours", "preview/honours")]
      : []),
    ...(campaignBookPreview ? [
      copyStaticTree("alea-copy-campaign-book-isolated-preview", "dev-tests/campaign-book", "dev-tests/campaign-book"),
      {
        name: "alea-inject-campaign-book-isolated-preview",
        transformIndexHtml(html, context) {
          if (context.path !== "/index.html" && context.path !== "/") return html;
          return { html, tags: [
            { tag: "link", attrs: { rel: "stylesheet", href: "./dev-tests/campaign-book/book.css" }, injectTo: "head" },
            { tag: "script", attrs: { type: "module", src: "./dev-tests/campaign-book/app.js" }, injectTo: "body" },
          ] };
        },
      },
    ] : []),
    ...developmentOnlyBuildPlugins,
    ...diamondView,
    ...cloudflareDeploymentManifestPlugins,
    ...liveBuildIsolationPlugins,
    copyStaticTree("alea-copy-navigation-assets", "assets/navigation", "assets/navigation"),
    {
      name: "alea-copy-root-image-assets",
      apply: "build",
      async closeBundle() {
        const sourceDir = resolve("assets");
        const outputDir = resolve("dist/assets");
        await mkdir(outputDir, { recursive: true });
        for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
          if (!entry.isFile() || !/\.(?:avif|gif|jpe?g|png|webp)$/i.test(entry.name)) continue;
          await copyFile(resolve(sourceDir, entry.name), resolve(outputDir, entry.name));
        }
      },
    },
    copyStaticTree("alea-copy-dice-assets", "alea-dicebox-assets-v1.1.4", "alea-dicebox-assets-v1.1.4"),
    // Runtime markup uses these literal URLs. A missing file on Pages returns
    // the SPA document with HTTP 200, which the image decoder cannot display.
    ...["attack", "movement", "other-actions", "end-round"].map(name => {
      const file = `assets/combat-actions/${name}.svg`;
      return copyStaticTree(`alea-copy-combat-${name}`, file, file);
    }),
    copyStaticTree("alea-copy-round-fallback", "assets/combat/round-hero-battle-pilot.avif", "assets/combat/round-hero-battle-pilot.avif"),
    copyStaticTree("alea-copy-committed-round-art", "assets/combat/round", "assets/combat/round"),
    // The legacy spell panel constructs this URL at runtime; Vite cannot discover it.
    copyStaticTree("alea-copy-preparation-hourglass", "assets/combat/frames/preparation-hourglass-1sr.webp", "assets/combat/frames/preparation-hourglass-1sr.webp"),
    copyStaticTree("alea-copy-arcane-system-art", "assets/arcane/system", "assets/arcane/system"),
    {
      name: "alea-copy-arcane-ivory-webp",
      apply: "build",
      async closeBundle() {
        const from = resolve("assets/spells/arcane-ivory");
        const to = resolve("dist/assets/spells/arcane-ivory");
        await mkdir(to, { recursive: true });
        for (const file of await readdir(from)) {
          if (/^[a-z0-9-]+\.webp$/.test(file) || file === "manifest.json") {
            await copyFile(resolve(from, file), resolve(to, file));
          }
        }
      },
    },
  ],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    ...(includeDevelopmentTests
      ? { rollupOptions: { input: { index: resolve("index.html"),
          emerald118: resolve("dev-tests/emerald-118/index.html"),
          emerald119: resolve("dev-tests/emerald-119/index.html"),
          diceMax122: resolve("dev-tests/dice-max-122/index.html"),
          prometheus89: resolve("dev-tests/prometheus-89/index.html"),
          prometheus109: resolve("dev-tests/prometheus-109/index.html"),
          motion149: resolve("dev-tests/prometheus-149/index.html"),
          parry164: resolve("dev-tests/prometheus-164/index.html"),
          cast163: resolve("dev-tests/prometheus-163/index.html"),
          stalls162: resolve("dev-tests/prometheus-162/index.html"),
          summon161: resolve("dev-tests/prometheus-161/index.html"),
          mobile160: resolve("dev-tests/prometheus-160/index.html"),
          pixels158: resolve("dev-tests/prometheus-158/index.html"),
          bystridRotation: resolve("dev-tests/bystrid-rotation/index.html"),
          gaia140: resolve("dev-tests/gaia-140/index.html"),
          lyra139: resolve("dev-tests/lyra-139/index.html"),
          trophyAtmosphere: resolve("dev-tests/trophy-atmosphere/index.html"),
          adventureBattleSetup: resolve("dev-tests/adventure-battle-setup/index.html") } } }
      : {}),
  },
});
