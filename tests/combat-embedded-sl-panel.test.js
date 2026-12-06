import {readFileSync} from 'node:fs';
import {expect, it} from 'vitest';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const css = read('features/combat/sl-control-board.css');
const rules = new Map([...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([,selector,declarations]) => [
  selector.replace(/\/\*[\s\S]*?\*\//g, '').trim(), declarations,
]));
const embedded = 'html.adventure-tactical-overlay #combatPage .combat-below-map .slcb-panel';
const ordinary = ':is(#combatPage,#mapPage) .slcb-panel';

it('includes opened SL controls in the embedded combat shell without changing ordinary overlays', () => {
  expect(rules.get(ordinary)).toMatch(/position:\s*absolute/);
  expect(rules.get(ordinary)).toMatch(/max-height:[^;]+;overflow:auto/);
  expect(rules.get(embedded)).toMatch(/position:\s*static/);
  expect(rules.get(embedded)).toMatch(/margin-top:\s*6px/);
  expect(rules.get(embedded)).not.toMatch(/height|overflow/);
});

it('uses the shell resize observation to report the new iframe height', () => {
  const camera = read('features/map/adventure-encounter-camera.js');
  expect(camera).toContain('context.height(Math.ceil(shell.getBoundingClientRect().height))');
  expect(camera).toMatch(/new ResizeObserver\(layout\)[\s\S]*resize\.observe\(shell\)/);
});
