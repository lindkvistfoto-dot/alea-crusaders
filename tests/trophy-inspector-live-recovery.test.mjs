import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

describe('LIVE Trophy Inspector recovery',()=>{
  const room=read('features/trophy-room/room.js');
  const css=read('features/trophy-room/room.css');

  it('adds a separate award/badge dialog with keyboard, backdrop and focus restoration',()=>{
    expect(room).toContain("d.id='arcaneHonorInspector'");
    expect(room).toContain("if(e.target===d)d.close()");
    expect(room).toContain('honorFocus?.focus?.()');
    expect(room).toContain("d.addEventListener('cancel'");
    expect(room).toContain("e.key==='Enter'||e.key===' '");
    expect(room).toContain("kind==='award'?'Utmärkelse':'Badge'");
  });

  it('loads the shared Trophy Room scene after authenticated startup',()=>{
    expect(room).toContain('async function loadTrophyRoomImage()');
    expect(room).toContain("!root.activeUser?.()")
    expect(room).toContain('void loadTrophyRoomImage()');
  });

  it('renders only the recorded badge level, including when legacy input is incomplete',async()=>{
    await import('../features/honors/award-renderer.js');
    const {earnedGoldStars}=globalThis.ArcaneAwardRenderer;
    expect(room).toContain('earnedGoldStars(count)');
    for(const input of [null, undefined, -1, 0, 4, 2.5, true, '3', 'nope']) expect(earnedGoldStars(input)).toBe(0);
    for(const level of [1,2,3]) expect(earnedGoldStars(level)).toBe(level);
  });

  it('reads only safe public projections and never uses preview badge variants',()=>{
    expect(room).toContain('arcane_trophy_public_grants');
    expect(room).toContain('arcane_trophy_public_definitions');
    expect(room).toContain('arcane_trophy_public_variants');
    expect(room).toContain('variantsById.get(String(d.published_variant_id)),grant.award_tier,grant.earned_gold_stars');
    expect(room).not.toContain('preview_variant_id||');
  });

  it('offers the granting SL an explicit achieved level and positions the award and badge presentations',()=>{
    const admin=read('features/honors/honors-admin.js');
    const entry=read('features/honors/honors-entry.js');
    expect(admin).toContain('Uppnådda guldstjärnor');
    expect(admin).toContain('<option value="0">0 stjärnor</option>');
    expect(admin).toContain('<option value="3">3 stjärnor</option>');
    expect(entry).toContain('earned_gold_stars:stars');
    expect(room).toContain("kind==='award'?'green':'blue'");
    expect(css).toMatch(/\.arcane-medal-display-cushion > :is\(\.arcane-medal-display-image,\.arcane-honor-inspector-art\)\{[^}]*left:50%;top:51\.5%;transform:translate\(-50%,-50%\)/);
    expect(css).toMatch(/\.arcane-medal-display-cushion\{[^}]*aspect-ratio:var\(--medal-frame-ratio,1143 \/ 1376\)/);
    expect(css).not.toContain('translateY(8%)');
    expect(css).toContain('arcane-honor-inspector-stars');
  });
});
