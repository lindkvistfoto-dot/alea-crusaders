import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

test('campaign cover uses a separate shell, opens its intro, and clears on change', async () => {
  const node = tag => ({
    tag, children: [], events: {}, open: false, hidden: true,
    append(...children) { this.children.push(...children); },
    replaceChildren() { this.children = []; },
    addEventListener(name, fn) { this.events[name] = fn; },
    setAttribute() {},
    showModal() { this.open = true; },
    close() { this.open = false; },
  });
  const slot = node('aside');
  const dialog = node('dialog');
  const meetings = vi.fn();
  const map = vi.fn();
  vi.stubGlobal('document', { createElement: node, getElementById: key =>
    ({currentCampaignPoster: slot, currentCampaignIntro: dialog})[key] });
  vi.stubGlobal('window', { openGameSessionPanel: meetings, openMap: map });
  const { refreshCampaignPoster } = await import('../features/home/campaign-poster.js');
  const campaign = {id: 'first', name: 'Skelettbyns Hemlighet', account: 'player'};
  refreshCampaignPoster(campaign);
  expect(slot.hidden).toBe(false);
  const card = slot.children[0];
  expect(card.children[0].src).toMatch(/skelettbyn-campaign-poster.webp$/);
  expect(card.children[2].children[0].textContent).toBe('Skelettbyns hemlighet');
  refreshCampaignPoster(campaign);
  expect(slot.children[0]).toBe(card);
  card.events.click();
  expect(dialog.open).toBe(true);
  dialog.children.at(-1).children[0].events.click();
  expect(meetings).toHaveBeenCalledOnce();
  expect(dialog.open).toBe(false);
  card.events.click();
  dialog.children.at(-1).children[1].events.click();
  expect(map).toHaveBeenCalledOnce();
  card.events.click();
  refreshCampaignPoster({ ...campaign, id: 'second', name: 'Revolutionen i Kandra' });
  expect(dialog.open).toBe(false);
  expect(slot.hidden).toBe(true);
  expect(slot.children).toEqual([]);
  expect(dialog.children).toEqual([]);
});
