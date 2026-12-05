import { readFileSync } from 'node:fs';
import { expect,test } from 'vitest';
import { expectedFiles } from '../scripts/olympia/apply-arcane-news-port.mjs';

const manifest=JSON.parse(readFileSync(new URL('../supabase/functions/olympia-control/arcane-news-port.json',import.meta.url)));
const byPath=new Map(manifest.files.map(row=>[row.path,row]));
const asEntry=value=>value?'100644 '+value:null;
const paths=[...byPath.keys()];
const args=()=>({sourceMerge:manifest.devSha,tested:manifest.devSha,portPaths:paths,
  liveEntry:path=>asEntry(byPath.get(path).base),devEntry:path=>asEntry(byPath.get(path).dev),
  currentEntry:path=>asEntry(byPath.get(path).dev),portEntry:path=>asEntry(byPath.get(path).result)});

test('accepts only the 13 checked news paths and the single adapted LIVE test',()=>{
  expect(expectedFiles(args())).toEqual(paths);
  expect(paths).toContain('features/home/chronicle-weapons.js');
  expect(paths).toContain('features/home/chronicle-weapon-master.webp');
  expect(manifest.files.filter(row=>row.dev!==row.result).map(row=>row.path)).toEqual(['tests/chronicle-edition.test.js']);
});
test('refuses a stale DEV acceptance or a later edit such as the campaign poster hook',()=>{
  expect(()=>expectedFiles({...args(),tested:'e'.repeat(40)})).toThrow('exact accepted #1074');
  const ctx=args();
  expect(()=>expectedFiles({...ctx,currentEntry:path=>path.endsWith('/chronicle.js')?'100644 '+'e'.repeat(40):ctx.currentEntry(path)})).toThrow('DEV input changed');
});
test('refuses any changed LIVE input, changed output, or scope expansion',()=>{
  const ctx=args();
  expect(()=>expectedFiles({...ctx,liveEntry:path=>path.endsWith('/chronicle.css')?'100644 '+'e'.repeat(40):ctx.liveEntry(path)})).toThrow('LIVE input changed');
  expect(()=>expectedFiles({...ctx,portEntry:path=>path.endsWith('/chronicle.css')?'120000 '+'e'.repeat(40):ctx.portEntry(path)})).toThrow('reconciled file changed');
  expect(()=>expectedFiles({...ctx,portPaths:[...paths,'legacy/app.js']})).toThrow('path inventory changed');
});
