import { expect, test, vi } from 'vitest';

test('news ignores game sessions, keeps the reader open on refresh and closes it on sign-out', async () => {
  let signedIn = true;
  const grid = { replaceChildren: vi.fn() };
  const dialog = { open: false, addEventListener() {}, close() { this.open = false; } };
  const login = { classList: { contains: () => signedIn } };
  const nodes = { chronicleGrid: grid, arcaneChronicleDialog: dialog, loginScreen: login };
  const app = { dbJson: vi.fn(async () => []) };
  vi.stubGlobal('centralCampaignId', 'campaign');
  vi.stubGlobal('ALEA_SUPABASE_CONFIG', { url: 'https://dev.example' });
  vi.stubGlobal('window', app);
  vi.stubGlobal('MutationObserver', class { observe() {} });
  vi.stubGlobal('document', {
    getElementById: id => nodes[id],
    createElement: () => ({ dataset: {}, removeAttribute() {}, classList: { add() {} }, append() {}, setAttribute() {}, addEventListener() {} }),
    addEventListener() {},
  });
  try {
    await import('../features/home/chronicle.js');
    expect(grid.replaceChildren).toHaveBeenCalledTimes(1);
    dialog.open = true;
    await app.aleaRefreshChronicleEdition();
    expect(grid.replaceChildren).toHaveBeenCalledTimes(1);
    expect(app.dbJson.mock.calls.flat().join(' ')).not.toContain('game_sessions');
    expect(dialog.open).toBe(true);
    signedIn = false;
    await app.aleaRefreshChronicleEdition();
    expect(dialog.open).toBe(false);
    expect(grid.replaceChildren).toHaveBeenLastCalledWith();
  } finally {
    vi.unstubAllGlobals();
  }
});
