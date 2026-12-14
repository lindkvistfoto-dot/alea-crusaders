import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {adventureTacticalReadability} from '../features/map/adventure-tactical-readability.js';

const vertices='8,0 16,5 16,14 8,19 0,14 0,5';
const pc={status:'active',visible_to_players:true,source_type:'character',source_instance_key:'fig',source_id:'pc',side:'heroes',current_kp:9,max_kp:18};
const cell={x:22,y:40},size=42;
const player=adventureTacticalReadability({isPlayerFigure:(figure,character)=>figure==='fig'&&character==='pc'});

describe('embedded tactical map presentation',()=>{
 it('reads current shared preferences when the board is redrawn',()=>{
  const context={glow:0,motion:0},view=adventureTacticalReadability(context);
  const fields={blocked:[],difficult:[{q:0,r:0,x:0,y:0}]},grid={size:10,xPitch:Math.sqrt(3)*10};
  expect(view.terrainOverlay(fields,grid,false)).toBe('');
  expect(view.terrainOverlay(fields,grid,true)).toContain('terrain-marks');
  context.glow=65;
  expect(view.terrainOverlay(fields,grid,false)).toContain('terrain-still');
  context.motion=80;
  expect(view.terrainOverlay(fields,grid,false)).toContain('terrain-ambient');
 });
 it('outlines existing footprint polygons with no fill, but never replaces the gold turn or draws hidden actors',()=>{
  const hexes=[vertices,vertices],s=player.outline(pc,hexes,false);
  expect(s.match(/<polygon/g)).toHaveLength(4);
  expect(s).toContain('points="'+vertices+'" fill="none"');
  expect(s).toContain('#8cdda0');
  expect(player.outline({...pc,side:'enemies'},hexes,false)).toContain('#ff795f');
  expect(player.outline({...pc,side:'neutral'},hexes,false)).toContain('#7ec9ff');
  const salamander={...pc,source_type:'npc',state:{summon_template_key:'eldsalamander_frammanad'}};
  for(const view of [player,adventureTacticalReadability({gm:true})]){
   for(const count of [1,3,4]){
    const outline=view.outline(salamander,Array(count).fill(vertices),false);
    expect(outline.match(/#7ec9ff/g)).toHaveLength(count);
    expect(outline).not.toContain('#8cdda0');
   }
   expect(view.outline({...salamander,side:'enemies'},hexes,false)).toContain('#ff795f');
  }
  expect(player.outline(pc,hexes,true)).toBe('');
  expect(player.outline({...pc,visible_to_players:false},hexes,false)).toBe('');
  expect(player.outline({...pc,status:'dead'},hexes,false)).toBe('');
 });
 it('draws actual KP proportion at the feet and does not render a number or catch touches',()=>{
  const s=player.health(pc,cell,size);
  const tracks=html=>[...html.matchAll(/ width="([^"]+)"/g)].map(m=>Number(m[1]));
  expect(s).toContain('translate(22 52.6)');
  expect(s).toContain('pointer-events="none"');
  expect(s).not.toContain('9/18');
  const filled=tracks(player.health({...pc,current_kp:18},cell,size));
  expect(tracks(s)[1]).toBeCloseTo(filled[1]/2);
  expect(tracks(player.health({...pc,current_kp:99},cell,size))).toEqual(filled);
  expect(tracks(player.health({...pc,current_kp:0},cell,size))).toHaveLength(1);
 });
 it('only renders health for an actual party character, even for SL',()=>{
  const gm=adventureTacticalReadability({gm:true,isPlayerFigure:key=>key==='fig'});
  for(const view of [player,gm]){
   for(const changed of [{side:'enemies'},{side:'neutral'},{source_type:'npc'},{source_type:'monster'},{source_instance_key:'npc-character-figure'},{status:'removed'},{status:'dead'},{current_kp:null},{max_kp:0}]){
    expect(view.health({...pc,...changed},cell,size)).toBe('');
   }
  }
  expect(player.health({...pc,visible_to_players:false},cell,size)).toBe('');
  expect(gm.health({...pc,visible_to_players:false},cell,size)).toContain('adventure-combat-health');
 });
 it('is mounted only by the embedded camera and keeps the existing rendering order and discovery clip',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const render=read('features/combat/runtime.js').split('function renderCombatMap(){')[1].split('// Stridsdeltagare bär')[0];
  const camera=read('features/map/adventure-encounter-camera.js');
  const context=read('features/map/adventure-encounter.js');
  expect(camera).toContain("window.aleaAdventureTacticalReadability=adventureTacticalReadability(context)");
  expect(camera).toContain("if(el.tagName!=='defs')group.append(el)");
  expect(camera).toContain("group.setAttribute('clip-path','url(#encounter-discovery)')");
  expect(context).toContain("row.id===instanceId&&row.character_id===characterId");
  expect(render).toContain('const terrain=hexes+(readability?.terrainOverlay(fields,g,!!planningActor)');
  expect(render).toContain('footprintVisual+turnHalo+visual+turnBadge+flightBadge+status');
  expect(render).toContain('movementHitTargets');
  expect(render).toContain("if(kind==='blocked'&&planningActor&&inside)cls.push('adventure-show-blocked')");
  const css=read('features/map/terrain-shimmer.css');
  expect(css).toContain('pointer-events:none');
  expect(css).toMatch(/\.combat-hex\.adventure-show-blocked[^{]*\{[^}]*stroke-dasharray/);
 });
});
