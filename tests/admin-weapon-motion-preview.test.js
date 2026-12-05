import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {motionForWeapon,motionPose,visualLength,spriteReflection,weaponMotionArtHint,placeMotionArt} from '../features/equipment/weapon-motion-preview.js';

describe('isolated weapon motion preview',()=>{
 it('uses the editor choice first, then uses movement hints by class/category',()=>{
  expect(motionForWeapon({category:'projectile'})).toBe('projectile');
  expect(motionForWeapon({category:'thrown'})).toBe('projectile');
  expect(motionForWeapon({name:'Dolk',weaponClass:'dolkar'})).toBe('thrust');
  expect(motionForWeapon({name:'Pik'})).toBe('thrust');
  expect(motionForWeapon({name:'Kortsvärd'})).toBe('sweep');
  expect(motionForWeapon({name:'Dolk',weaponClass:'dolkar',motion:'sweep'})).toBe('sweep');
 });
 it('separates visual scale from range and treats zero as a real length',()=>{
  expect(visualLength('0','thrust')).toBeLessThan(visualLength('1','sweep'));
  expect(visualLength(1,'sweep')).toBeLessThan(visualLength(3,'sweep'));
  expect(visualLength('', 'sweep')).toBe(115);
  expect(visualLength('200','sweep')).toBe(visualLength(3,'sweep'));
  expect(visualLength(3,'projectile')).toBe(visualLength(1,'projectile'));
 });
 it('mirrors the sweep but keeps the forward axis, and returns thrust to base',()=>{
  for(const time of [0,.25,.5,.75,1]){
   const right=motionPose('sweep',time,'right'),left=motionPose('sweep',time,'left');
   expect(left.x).toBe(right.x);expect(left.angle).toBe(-right.angle);
  }
  expect(Math.abs(motionPose('sweep',.50).angle)).toBeLessThan(.1);
  expect(motionPose('thrust',.60).x).toBeGreaterThan(motionPose('thrust',.30).x);
  expect(motionPose('thrust',1).x).toBe(0);
  expect(motionPose('projectile',1).x).toBeGreaterThan(motionPose('projectile',0).x);
 });
 it.each([
  ['Katana','cc441df1-4137-4351-b477-69f0df42f303.webp',[.317,.749]],
  ['Wakizashi','3db4c7b7-99fc-4e65-b75f-c6906d82ef93.webp',[.318,.779]],
 ])('makes the pictured %s edge lead with either hand, without changing thrust',(_name,basename,edgePixel)=>{
  const art=weaponMotionArtHint('weapon/asset/'+basename);
  const [dx,dy]=art.tip.map((v,i)=>v-art.grip[i]);
  const edge=Math.sign(dx*(edgePixel[1]-art.grip[1])-dy*(edgePixel[0]-art.grip[0]));
  expect(edge).toBe(art.edge);
  for(const hand of ['right','left']){
   const motionDirection=Math.sign(motionPose('sweep',.52,hand).angle-motionPose('sweep',.48,hand).angle);
   expect(edge*spriteReflection('sweep',hand,art.edge)).toBe(motionDirection);
   expect(spriteReflection('thrust',hand,art.edge)).toBe(1);
   expect(spriteReflection('projectile',hand,art.edge)).toBe(1);
  }
  expect(weaponMotionArtHint('replacement.webp')).toBeNull();
 });
 it.each([
  ['e74d6a89-f895-4877-93c4-b832484ebb16.webp',[.938,.191]],
  ['01b381d4-359e-4aac-a048-7cf89c2fc505.webp',[.942,.248]],
 ])('takes the grip from the lower left and leads with the hammer face in %s',(reference,face)=>{
  const art=weaponMotionArtHint(reference), located=placeMotionArt(art,900,900);
  expect(located.grip[0]).toBeLessThan(.3);
  expect(located.grip[1]).toBeGreaterThan(.7);
  expect(located.axis[0]).toBeGreaterThan(0);
  expect(located.axis[1]).toBeLessThan(0);
  expect(placeMotionArt(art,900,900,true)).toEqual(located);
  const [dx,dy]=located.axis;
  expect(Math.sign(dx*(face[1]-art.grip[1])-dy*(face[0]-art.grip[0]))).toBe(art.edge);
 });
 it('swaps just the visual endpoints of uncalibrated art',()=>{
  const measured={grip:[.75,.25],tip:[.25,.75],estimated:true};
  expect(placeMotionArt(measured,400,200)).toEqual({grip:measured.grip,axis:[-200,100]});
  expect(placeMotionArt(measured,400,200,true)).toEqual({grip:measured.tip,axis:[200,-100]});
 });
 it('attaches the editor view and closes it from the real editor lifecycle',()=>{
  const text=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
  expect(text).toContain('ruleWeaponMotionPreviewEditor()+');
  expect(text).toContain('Visa markeringar');
  expect(text).toContain('function closeAdminEditor(){\n window.aleaWeaponMotionPreview?.close();');
  expect(text).toContain("if(!ammo&&ruleWeaponImagePreviewUrl)");
 });
});
