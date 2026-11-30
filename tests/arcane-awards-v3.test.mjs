import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

describe('ARCANE AWARDS V3',()=>{
 it('pins the three frame keys in one shared renderer used by admin and Trophy Room',()=>{
  const renderer=read('features/honors/award-renderer.js');
  const admin=read('features/honors/honors-admin.js');
  const room=read('features/trophy-room/room.js');
  for(const tier of ['bronze','silver','gold']) expect(renderer).toContain(`${tier}: 'arcane-award-frame-${tier}'`);
  expect(admin).toContain('awardRenderer.mountAward(');
  expect(room).toContain('root.ArcaneAwardRenderer.prepareAwards(');
  expect(room).not.toContain('assetMap.get(d.badge_frame_assets?.[tier])');
 });

 it('selects verified material for the mislabeled HERMES revision and respects later canonical revisions',async()=>{
  await import('../features/honors/award-renderer.js');
  const {AWARD_FRAME_KEYS,frameUrlFor,awardRenderLayers}=globalThis.ArcaneAwardRenderer;
  const registry=JSON.parse(read('tests/fixtures/honours-materials.json'));
  const url=key=>registry[key];
  for(const [metal,key] of Object.entries({bronze:'silver',silver:'gold',gold:'bronze'})){
    expect(frameUrlFor(metal,url)).toBe(url(AWARD_FRAME_KEYS[key]));
    expect(frameUrlFor(metal,id=>'/updated/'+id+'/new.webp')).toBe('/updated/'+AWARD_FRAME_KEYS[metal]+'/new.webp');
  }
  expect(awardRenderLayers(AWARD_FRAME_KEYS.gold,null).imageAssetId).toBeNull();
 });

 it('keeps awards to one HERMES ALEA definition image and hides per-award frame editing',()=>{
  const admin=read('features/honors/honors-admin.js');
  expect(admin).toContain("imageControls('definition',definition)");
  expect(admin).toContain("(isAward ? '' : '<label class=\"honors-wide\">Bildresurs-ID (HERMES)");
  expect(admin).toContain("(isAward ? '' : '<fieldset class=\"honors-frames honors-wide\">");
  expect(admin).toContain('En motivbild används för alla valörer.');
  expect(admin).toContain('illustrationen inom 80 % av diametern');
  expect(admin).toContain('äkta RGBA-transparens utanför cirkeln');
 });

 it('records the verified DEV and LIVE frame references and defers criteria',()=>{
  const doc=read('docs/arcane-honors/ARCANE_AWARDS_V3.md');
  for(const tier of ['bronze','silver','gold']) expect(doc).toContain(`arcane-award-frame-${tier}`);
  expect(doc).toContain('published to LIVE through HERMES CORE');
  expect(doc).toContain('No schema migration is required.');
  expect(doc).toContain('Award tier criteria and tier assignment are deferred to the next phase.');
 });
});
