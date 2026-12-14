import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const legacy = readFileSync('legacy/app.js','utf8');
const parts = legacy.slice(legacy.indexOf('const DICE_SIDES='),legacy.indexOf('function validDieValue('));

function setup() {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id,{textContent:'',hidden:true});
    return elements.get(id);
  }
  const tray = element('diceTypes');
  tray.children = [];
  Object.defineProperty(tray,'innerHTML',{set(html) {
    tray.children = [...html.matchAll(/data-die="(\d+)"/g)].map(([,sides])=>{
      const count = {textContent:''};
      const active = new Set();
      return {sides:Number(sides), count, active, querySelector:()=>count,
        classList:{toggle:(key,on)=>on?active.add(key):active.delete(key)}};
    });
  }});
  const image = element('diceSubjectArt');
  image.removeAttribute = vi.fn();
  image.closest = () => ({classList:{remove:vi.fn()}});
  const render = runInNewContext(parts + '\n({renderDicePicker,changeDieCount,clearDiceSelection,renderDiceSubject})',
    {$:element,formatSkillModifier:n=>n>0?'+'+n:'±0'});
  return {element,tray,...render};
}

describe('ARCANE dice workspace',()=>{
  it('updates selected dice directly without replacing buttons or losing a mixed selection',()=>{
    const app=setup();
    app.renderDicePicker();
    const tiles=app.tray.children;
    app.changeDieCount(6,1);
    app.changeDieCount(6,1);
    app.changeDieCount(20,1);
    expect(app.tray.children).toBe(tiles);
    expect(tiles.filter(tile=>tile.active.has('active')).map(tile=>tile.sides)).toEqual([6,20]);
    expect(app.element('diceSelectionSummary').textContent).toBe('2 × T6 + 1 × T20');
    app.changeDieCount(6,-2);
    expect(app.element('diceSelectionSummary').textContent).toBe('1 × T20');
    app.clearDiceSelection();
    expect(tiles.some(tile=>tile.active.size)).toBe(false);
    expect(app.element('diceSelectionSummary').textContent).toBe('Inga valda tärningar');
  });

  it('shows the test details outside the roll result and resets them for free rolls',()=>{
    const app=setup();
    app.renderDiceSubject({type:'skill',skillName:'Klättra',targetLabel:'FV',baseTarget:8,target:10,modifier:2,difficulty:'Lätt'});
    expect(app.element('diceSubjectTitle').textContent).toBe('Klättra');
    expect(app.element('diceSubjectDetails').textContent).toBe('FV 8 → 10 · Lätt +2');
    app.renderDiceSubject({type:'spell',spellName:'Eld',target:12,effectGrade:2});
    expect(app.element('diceSubjectDetails').textContent).toBe('FV 12 · Effektgrad 2 · 2 PSY');
    app.renderDiceSubject(null);
    expect(app.element('diceSubjectTitle').textContent).toBe('Fritt tärningsslag');
    expect(app.element('diceSubjectArt').hidden).toBe(true);
  });
});
