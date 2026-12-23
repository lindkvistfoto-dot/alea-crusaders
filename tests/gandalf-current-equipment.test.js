import {describe,it,expect} from 'vitest';
import {readFileSync,existsSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('legacy/app.js');
const html=read('index.html');
const css=read('features/character/current-equipment-gandalf.css');
const assetPath=name=>new URL('../features/character/assets/'+name,import.meta.url);

describe('Gandalf – aktuell utrustning',()=>{
 it('uses the provided transparent square and tall gold frames without changing the hall',()=>{
   expect(html).toContain('current-equipment-gandalf.css?v='+JSON.parse(read('package.json')).version);
   expect(css).toContain('assets/alea-frame-square-transparent.png');
   expect(css).toContain('assets/alea-frame-tall-transparent.png');
   expect(css).toContain('assets/gandalf-hall.webp');
   for(const name of ['alea-frame-square-transparent.png','alea-frame-tall-transparent.png','gandalf-hall.webp'])
     expect(existsSync(assetPath(name))).toBe(true);
   for(const name of ['alea-frame-square-transparent.png','alea-frame-tall-transparent.png']){
     const png=readFileSync(assetPath(name));
     expect(Array.from(png.subarray(0,8))).toEqual([137,80,78,71,13,10,26,10]);
     expect(png[25]).toBe(6); // PNG RGBA: transparent exterior remains transparent
   }
   expect(css).toContain('background-color:transparent');
   expect(css).toContain('background:transparent');
 });
 it('lays out four armor placeholders in the requested order',()=>{
   expect(app).toContain("['head','arms','torso','legs'].map(currentEquipSlotHtml)");
   expect(app).toContain("head:'Huvud'");
   expect(app).toContain("torso:'Kropp'");
   expect(app).toContain("arms:'Armar'");
   expect(app).toContain("legs:'Ben'");
   for(const slot of ['head','arms','torso','legs'])
      expect(css).toContain('.gandalf-equip-'+slot);
 });
 it('retains equipment pickers and existing single/two handed mechanics',()=>{
   expect(app).toContain("onclick=\"openCurrentEquipmentPicker(");
   expect(css).toContain('[data-sword-slot="rightHand"] .gandalf-equip-rightHand{top:1%}');
   expect(css).toContain('[data-sword-slot="rightHand"] .gandalf-equip-leftHand{top:27%}');
   expect(app).toContain("currentEquipSlotHtml(main)+currentEquipSlotHtml(other)");
   expect(app).toContain("gandalfTwoHandSlotHtml(leftItem,main)");
   expect(app).toContain("Number(left.hands)===2&&equipRefEquals(left,right)");
   expect(app).toContain("if(g.hands===2){eq.leftHand={...ref};eq.rightHand={...ref}}");
   expect(css).toContain('.gandalf-equip-twohand');
 });
 it('automatically renders ammo matching equipped weapons and displays remaining stock',()=>{
   expect(app).toContain('gandalf-equip-projectiles');
   expect(app).toContain('currentEquipmentProjectileEntries(character)');
   expect(app).toContain('currentEquipProjectileSlotHtml(current)');
   expect(app).toContain('showCurrentEquipmentProjectileInfo');
   expect(app).not.toContain('Projektiler kopplas i Frodo-steget');
   expect(css).toContain('.gandalf-ammo-count');
 });
 it('packs four enlarged armor frames with narrow gaps and overlays vertical labels',()=>{
   expect(css).toContain('left:0.3%');
   expect(css).toContain('width:24.3%');
   expect(css).toContain('inset:0 auto 0 0');
   expect(css).toContain('writing-mode:vertical-rl');
   expect(css).toContain('pointer-events:none');
   for(const [slot,top] of [['head','0.6'],['arms','25.3'],['torso','50'],['legs','74.7']])
     expect(css).toContain(`.gandalf-equip-${slot}{top:${top}%}`);
 });
 it('centers the figure and stacks hand and ammo slots vertically',()=>{
   expect(css).toContain('inset:1% 25% 1% 25%');
   expect(css).toContain('justify-content:center');
   expect(css).toContain('.gandalf-equip-leftHand{top:1%;right:1%;left:auto;width:23%}');
   expect(css).toContain('.gandalf-equip-rightHand{top:27%;right:1%;left:auto;width:23%}');
   expect(css).toContain('.gandalf-equip-projectiles{top:53%;right:1%;left:auto;width:23%}');
   expect(css).toContain('.gandalf-equip-twohand{top:1%;right:1%;left:auto;width:23%;height:46%;gap:2px}');
   expect(css).toContain('background-image:url("./assets/alea-frame-tall-transparent.png")');
   expect(css).not.toContain('.gandalf-equip-twohand .gandalf-equip-face::after');
   expect(css).not.toContain('background-size:100% 50%,100% 50%');
   expect(existsSync(assetPath('alea-frame-tall-transparent.png'))).toBe(true);
 });
 it('does not accidentally hardcode a character into Gandalf background',()=>{
   expect(app).toContain('gandalf-equip-center');
   expect(app).not.toContain('id="gandalf-astrid-only"');
   expect(css).toContain('aspect-ratio:1/1');
   expect(css).toContain('@media(max-width:620px)');
 });
});
