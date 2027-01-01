#!/usr/bin/env node
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const root = resolve(process.argv[2] || '');
const indexPath = join(root, 'index.html');
if (!existsSync(indexPath)) throw new Error(`LIVE Pages root is missing ${indexPath}`);

// GitHub Pages stages both the source checkout and the LIVE build.
// Remove development tools from both trees, even if a stale build was staged.
for (const path of ['olympia', 'olympia-v2', 'olympia-mini', 'apps/diamondview', 'diamondview']) {
  rmSync(join(root, path), { recursive: true, force: true });
}

const html = readFileSync(indexPath, 'utf8')
  .replace(/<button\b(?=[^>]*\bdata-dev-only-tool="olympia")[^>]*>[\s\S]*?<\/button>/g, '')
  .replace(/<section\b(?=[^>]*\bdata-dev-only-tool="olympia")[^>]*>[\s\S]*?<\/section>/g, '');
if (/data-dev-only-tool="olympia"|\.\/olympia-v2\//i.test(html)) {
  throw new Error('LIVE Pages still contains an OLYMPIA entry point after isolation.');
}
writeFileSync(indexPath, html);
