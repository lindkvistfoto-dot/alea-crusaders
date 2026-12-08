import { cp, readdir, mkdir, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { defineConfig } from "vite";

function copyStaticTree(name, from, to) {
  return {
    name,
    apply: "build",
    async closeBundle() {
      await cp(resolve(from), resolve("dist", to), { recursive: true });
    },
  };
}

const developmentOnlyBuildPlugins = process.env.ALEA_BUILD_ENV === "development"
  ? [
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

const liveBuildIsolationPlugins = process.env.ALEA_BUILD_ENV === "development"
  ? []
  : [{
      name: "alea-remove-dev-only-admin-tools-from-live",
      transformIndexHtml(html) {
        return html
          .replace(/<button\b(?=[^>]*\bdata-dev-only-tool="olympia")[^>]*>[\s\S]*?<\/button>/g, "")
          .replace(/<section\b(?=[^>]*\bdata-dev-only-tool="olympia")[^>]*>[\s\S]*?<\/section>/g, "");
      },
    }];

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [
    // Combat creates these URLs at runtime, outside Vite's import graph.
    copyStaticTree("alea-copy-combat-actions", "assets/combat-actions", "assets/combat-actions"),
    copyStaticTree("alea-copy-slashes", "assets/combat/slashes", "assets/combat/slashes"),
    copyStaticTree("alea-copy-round-default", "assets/combat/round-hero-battle-pilot.avif", "assets/combat/round-hero-battle-pilot.avif"),
    copyStaticTree("alea-copy-preparation-hourglass", "assets/combat/frames/preparation-hourglass-1sr.webp", "assets/combat/frames/preparation-hourglass-1sr.webp"),
    copyStaticTree("alea-copy-legacy", "legacy", "legacy"),
    copyStaticTree("alea-copy-features", "features", "features"),
    {
      name: "alea-campaign-suite-production",
      transformIndexHtml: {
        order: "pre",
        handler(html, context) {
          if (context.path !== "/index.html" && context.path !== "/") return html;
          return { html, tags: [
            { tag: "link", attrs: { rel: "stylesheet", href: "./features/campaign-suite/book.css" }, injectTo: "head" },
            { tag: "script", attrs: { type: "module", src: "./features/campaign-suite/app.js" }, injectTo: "body" },
          ] };
        },
      },
    },
    copyStaticTree("alea-copy-preview", "preview", "preview"),
    ...developmentOnlyBuildPlugins,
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
    copyStaticTree("alea-copy-committed-round-art", "assets/combat/round", "assets/combat/round"),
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
  },
});
