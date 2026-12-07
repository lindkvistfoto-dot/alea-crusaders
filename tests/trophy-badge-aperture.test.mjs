import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

describe('Trophy Room square badge aperture',()=>{
 const room=read('features/trophy-room/room.js');
 const css=read('features/trophy-room/room.css');
 const motif='arcane-honor-relief-example-new-revision';
 const fullBleed={full_bleed_asset_ids:[motif]};
 const window={ArcaneAwardRenderer:{},addEventListener(){}};
 runInNewContext(room.replace('})(window);','root.aperture=badgeMotifAperture;})(window);'),{
   window,document:{getElementById:()=>null}
 });
 it('opts in exactly the published immutable asset, not a legacy, named, or missing asset',()=>{
  const frame='arcane-badge-frame-bronze-mechanism';
  expect(window.aperture(frame,motif,fullBleed,false)).toBe('mechanism');
  expect(window.aperture(frame,'arcane-honor-relief-example-old-revision',fullBleed,false)).toBeUndefined();
  expect(window.aperture(frame,motif,{full_bleed_asset_ids:motif},false)).toBeUndefined();
  expect(window.aperture(frame,motif,{},false)).toBeUndefined();
  expect(window.aperture(frame,null,fullBleed,false)).toBeUndefined();
 });
 it('uses only calibrated bezel families and never overrules configured overhang',()=>{
  for(const [key,expected] of [
   ['bronze-mechanism','mechanism'],['patinated-bronze','patinated-bronze'],
   ['polished-silver','polished-silver'],['gold','gold']
  ]){
   expect(window.aperture('arcane-badge-frame-'+key,motif,fullBleed,false)).toBe(expected);
   expect(window.aperture('arcane-badge-frame-'+key,motif,fullBleed,true)).toBeUndefined();
   expect(css).toContain('data-badge-aperture="'+expected+'"');
  }
  expect(window.aperture('arcane-badge-frame-unknown',motif,fullBleed,false)).toBeUndefined();
  expect(window.aperture('__proto__',motif,fullBleed,false)).toBeUndefined();
 });
 it('shares the same full-bleed layer between wall and inspector, with the bezel above it',()=>{
  expect(room).toContain('if(reliefUrl&&frameUrl)');
  expect(room).toContain('badgeMotifAperture(frameKey,motifKey,d.badge_frame_assets,variant?.allow_overhang)');
  expect(room).toContain('const clone=data.art.cloneNode(true)');
  expect(css).toMatch(/badge-bleed\{[^}]*transform:scale\(var\(--badge-frame-scale\)\);z-index:1/);
  expect(css).toMatch(/\.trophy-room-badge-frame\{z-index:2;transform:scale\(var\(--badge-frame-scale\)\)/);
  expect(css).toContain('inset:var(--badge-aperture)');
  expect(css).toContain('transform:none;object-fit:cover');
  expect(css).toContain('#arcaneHonorInspector .arcane-honor-inspector-object{--badge-frame-scale:1}');
 });
});
