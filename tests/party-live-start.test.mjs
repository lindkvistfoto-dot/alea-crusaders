import {afterEach, expect, it, vi} from 'vitest';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([
  ['live', true, true],
  ['development', true, true],
  ['live', false, false],
  ['unknown', true, false],
])('starts Party Panel in the %s top-level=%s app when supported', async (name, topLevel, expected) => {
  const page = { ALEA_SUPABASE_CONFIG: {name}, addEventListener() {} };
  page.parent = topLevel ? page : {};
  vi.stubGlobal('window', page);
  const main = { querySelectorAll: () => [] };
  vi.stubGlobal('document', {querySelector: () => main, getElementById: () => ({}), addEventListener() {}});
  vi.stubGlobal('MutationObserver', class {observe() {}});
  vi.useFakeTimers();
  await import('../features/party/login-panel.js');
  expect(typeof page.aleaPartyRail?.refresh === 'function').toBe(expected);
});
