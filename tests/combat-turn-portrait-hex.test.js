import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../features/combat/round-theme.css',import.meta.url),'utf8');
const start=runtime.indexOf('function combatTurnPortraitHtml(');
const end=runtime.indexOf('function combatTurnActionState(',start);
if(start<0||end<start)throw new Error('Active turn portrait renderer missing');
function portrait(source_type,url){
 const source={id:'lyra',source_type,name_snapshot:'Lyra Gråväv'};
 const combatRowPortraitUrl=vi.fn(()=>url);
 const scope={
  combatRowPortraitUrl,
  combatTokenInitials:()=> 'LG',
  escAttr:value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
 };
 runInNewContext(runtime.slice(start,end)+'\nthis.renderPortrait=combatTurnPortraitHtml;',scope);
 return {html:scope.renderPortrait(source),source,combatRowPortraitUrl};
}
describe('Runt porträtt för aktiv kombattant',()=>{
 it('visar den vanliga porträttbilden, utan hex-SVG eller hexmask',()=>{
  const {html,source,combatRowPortraitUrl}=portrait('character','blob:lyra.webp');
  expect(html).toContain('combat-turn-portrait player-row');
  expect(html).toContain('aria-label="Porträtt: Lyra Gråväv"');
  expect(html).toContain('<img src="blob:lyra.webp" alt="">');
  expect(combatRowPortraitUrl).toHaveBeenCalledWith(source,{allowCombatIcon:false});
  expect(html).not.toMatch(/<svg|<polygon|clipPath|hex/);
 });
 it('behåller SLP och fienders klasser och visar initialer när vanlig bild saknas',()=>{
  expect(portrait('npc','blob:npc').html).toContain('combat-turn-portrait npc-row');
  const {html}=portrait('monster','');
  expect(html).toContain('combat-turn-portrait enemy-row');
  expect(html).toContain('>LG</b>');
  expect(html).not.toContain('<img');
 });
 it('använder den befintliga guldcirkeln och stänger av hexklippning på bild och initialer',()=>{
  expect(css).toContain('border-radius:50%');
  expect(css).toContain('.combat-turn-panel .combat-turn-portrait :is(img,b){clip-path:none}');
  expect(css).toContain('object-fit:cover;object-position:center');
 });
});
