import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
describe('landing page', () => {
  test('characters have a separate route', () => {
    const html = read('index.html');
    expect(html).toContain('id="landing"');
    expect(html).toContain('id="landingCharactersNavBtn"');
    expect(html).toContain('onclick="openCharacters()"');
  });
  test('news has no duplicate quick links and keeps the image gallery collapsed', () => {
    const html = read('index.html');
    const landing = html.slice(html.indexOf('id="landing"'), html.indexOf('<section id="home"'));
    expect(landing).not.toMatch(/Utforska rollfigurer|Öppna kartan|chronicle-links/);
    expect(landing).toContain('<details class="chronicle-gallery"><summary>Bildgalleri</summary>');
    expect(html).toContain('id="mapNavBtn"');
    expect(html).toContain('id="landingCharactersNavBtn"');
    expect(landing.match(/<img id="landingHeroImage"[^>]+>/)?.[0]).not.toMatch(/\ssrc=/);
    expect(landing).toContain('currentCampaignPoster');
    const home = read('features/home/home.js');
    expect(home).toContain("gallery?.addEventListener('toggle', loadOpenGallery)");
    expect(home).toContain('gallery?.open && currentIndex === -1');
  });
  test('home gallery code parses', () => {
    const code = read('features/home/home.js');
    expect(() => new Function(code)).not.toThrow();
    expect(code).toContain('Math.random()');
  });
});
