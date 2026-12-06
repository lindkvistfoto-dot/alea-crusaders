import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { readPosterFrame } from '../dev-tests/campaign-book/presentation.js';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const markup = source('index.html');
const presentation = source('dev-tests/campaign-book/presentation.js');
const book = source('dev-tests/campaign-book/app.js');
const css = source('dev-tests/campaign-book/book.css');

describe('kampanjens affisch på förstasidan', () => {
  it('reserves one hidden slot beside the news grid, before the gallery', () => {
    expect(markup).toMatch(/class="chronicle-frontpage"[^]*?id="chronicleGrid"[^]*?id="currentCampaignPoster"[^>]+hidden/);
    expect(markup.match(/id="currentCampaignPoster"/g)).toHaveLength(1);
    expect(markup.indexOf('id="currentCampaignPoster"')).toBeLessThan(markup.indexOf('class="chronicle-gallery"'));
  });

  it('passes the current book context, reads only the poster slot, and keeps the existing book action', () => {
    expect(book).toMatch(/const context=currentScope\(\)[^]*?syncPresentation\(context,entry,open\)/);
    const render = presentation.slice(presentation.indexOf('async function updatePoster'), presentation.indexOf('function select'));
    expect(render).toContain('imageAt(get,scope.id,slots?.poster_image_id)');
    expect(render).not.toContain('banner_image_id');
    expect(render).toContain('if(seq===generation && matchScope(scope))onOpen?.()');
    expect(render).toContain("node('span','Aktuell kampanj'");
    expect(render.indexOf('slot.hidden=false')).toBeLessThan(render.indexOf('await imageAt'));
  });

  it('uses only the system registry frame and never uses an unverified URL', async () => {
    const key='arcane-campaign-poster-frame';
    const asset_path='hermes/system-asset/'+key+'/image.webp';
    const get=vi.fn().mockResolvedValue([{asset_key:key,asset_path}]);
    expect(await readPosterFrame(get)).toMatch(/\/storage\/v1\/object\/public\/alea-hermes-public\/hermes\/system-asset\/arcane-campaign-poster-frame\/image.webp$/);
    expect(get).toHaveBeenCalledWith(expect.stringContaining('asset_key=eq.'+key));
    get.mockResolvedValue([{asset_key:'other',asset_path}]);
    expect(await readPosterFrame(get)).toBe('');
    get.mockResolvedValue([{asset_key:key,asset_path:'https://example.com/image.webp'}]);
    expect(await readPosterFrame(get)).toBe('');
    get.mockResolvedValue([]);
    expect(await readPosterFrame(get)).toBe('');
  });

  it('keeps the normal news layout without a poster and applies the side layout only on wide screens', () => {
    expect(css).toContain('.cb-poster-slot[hidden]{display:none}');
    expect(css).toMatch(/@media\(min-width:1050px\)[^]*?\.chronicle-frontpage:has\(> \.cb-poster-slot:not\(\[hidden\]\)\):has\(> #chronicleGrid:not\(:empty\)\)/);
  });
});
