import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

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

  it('keeps the normal news layout without a poster and applies the side layout only on wide screens', () => {
    expect(css).toContain('.cb-poster-slot[hidden]{display:none}');
    expect(css).toMatch(/@media\(min-width:1050px\)[^]*?\.chronicle-frontpage:has\(> \.cb-poster-slot:not\(\[hidden\]\)\):has\(> #chronicleGrid:not\(:empty\)\)/);
  });
});
