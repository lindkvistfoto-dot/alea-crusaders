import { expect, test, vi } from 'vitest';

test('a late session edition keeps the reader open until sign-out', async () => {
  const request = Promise.withResolvers();
  let signedIn = true;
  const grid = { replaceChildren: vi.fn() };
  const dialog = { open: false, addEventListener() {}, close() { this.open = false; } };
  const login = { classList: { contains: () => signedIn } };
  const nodes = { chronicleGrid: grid, arcaneChronicleDialog: dialog, loginScreen: login };
  const app = { dbJson: () => request.promise };
  vi.stubGlobal('centralCampaignId', 'campaign');
  vi.stubGlobal('ALEA_SUPABASE_CONFIG', { url: 'https://dev.example' });
  vi.stubGlobal('window', app);
  vi.stubGlobal('MutationObserver', class { observe() {} });
  vi.stubGlobal('document', {
    getElementById: id => nodes[id],
    createElement: () => ({ dataset: {}, classList: { add() {} }, append() {}, setAttribute() {}, addEventListener() {} }),
    addEventListener() {},
  });
  try {
    await import('../features/home/chronicle.js');
    expect(grid.replaceChildren).toHaveBeenCalledTimes(1);
    dialog.open = true;
    request.resolve([{ id: 'active-session' }]);
    await vi.waitFor(() => expect(grid.replaceChildren).toHaveBeenCalledTimes(2));
    expect(dialog.open).toBe(true);
    signedIn = false;
    await app.aleaRefreshChronicleEdition();
    expect(dialog.open).toBe(false);
    expect(grid.replaceChildren).toHaveBeenLastCalledWith();
  } finally {
    vi.unstubAllGlobals();
  }
});
