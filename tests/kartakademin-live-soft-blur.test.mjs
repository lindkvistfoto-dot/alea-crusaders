import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { roomVisibility } from '../features/map/kartakademin-geometry.js';
const source = readFileSync(new URL('../features/map/kartakademin-renderer.js',import.meta.url),'utf8');

test('only the unexplored overlay uses the milder Pixi blur; the unknown mask stays black',()=>{
  assert.equal(roomVisibility('explored'),'sharp');
  assert.equal(roomVisibility('unexplored'),'blur');
  assert.equal(roomVisibility('unknown'),'black');
  assert.match(source,/new BlurFilter\(\{ strength: 1\.5, quality: 2 \}\)/);
  assert.match(source,/blurLayer\.mask = unexplored/);
  assert.match(source,/const layer = presentation === 'sharp' \? discovery : presentation === 'blur' \? unexplored : unknown/);
  assert.match(source,/const color = layer === unknown \? 0 : 0xffffff/);
});
