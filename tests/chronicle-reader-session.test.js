import { skills, spells } from './fixtures/chronicle-rules.js';
import { expect, test, vi } from 'vitest';

test('news ignores game sessions, keeps the reader open on refresh and closes it on sign-out', async () => {
  let signedIn = true;
  const grid = { replaceChildren: vi.fn() };
  const dialog = { open: false, addEventListener() {}, close() { this.open = false; } };
  const login = { classList: { contains: () => signedIn } };
  const nodes = { chronicleGrid: grid, arcaneChronicleDialog: dialog, loginScreen: login };
  const app = { dbJson: vi.fn(async () => []) };
  vi.stubGlobal('centralCampaignId', 'campaign');
  vi.stubGlobal('ALEA_SUPABASE_CONFIG', { url: 'https://dev.example' });
  vi.stubGlobal('window', app);
  vi.stubGlobal('MutationObserver', class { observe() {} });
  vi.stubGlobal('document', {
    getElementById: id => nodes[id],
    createElement: () => ({ dataset: {}, removeAttribute() {}, classList: { add() {} }, append() {}, setAttribute() {}, addEventListener() {} }),
    addEventListener() {},
  });
  try {
    await import('../features/home/chronicle.js');
    expect(grid.replaceChildren).toHaveBeenCalledTimes(1);
    dialog.open = true;
    await app.aleaRefreshChronicleEdition();
    expect(grid.replaceChildren).toHaveBeenCalledTimes(1);
    expect(app.dbJson.mock.calls.flat().join(' ')).not.toContain('game_sessions');
    expect(dialog.open).toBe(true);
    signedIn = false;
    await app.aleaRefreshChronicleEdition();
    expect(dialog.open).toBe(false);
    expect(grid.replaceChildren).toHaveBeenLastCalledWith();
  } finally {
    vi.unstubAllGlobals();
  }
});

test('open person art is discarded when refreshed roster no longer authorizes it', async () => {
  vi.resetModules();
  const valid = 'data:image/webp;base64,AAAA';
  const roster = ['Evalin Hugger', 'Lyra Gråväv'].map((namn, i) => ({
    _dbId: 'approved-' + i, identity:{namn}, figureImages:{base:valid}
  }));
  function makeNode() {
    const tags = new Set();
    return {
      dataset: {}, classList:{add: tag => tags.add(tag), toggle(){}}, append(){},
      get isPerson(){return tags.has('chronicle-person-card')},
      setAttribute(){}, addEventListener(_type, callback){this.click=callback},
      removeAttribute(){delete this.src}
    };
  }
  const plate = makeNode();
  const nodes = {
    chronicleGrid:{replaceChildren(...cards){this.cards=cards}},
    loginScreen:{classList:{contains:()=>true}}
  };
  const dialogNodes = { img:plate, h2:makeNode(), small:makeNode(), '.chronicle-text':{replaceChildren(){}} };
  nodes.arcaneChronicleDialog = {
    open:false, classList:{toggle(){}}, addEventListener(){},
    close(){this.open=false}, showModal(){this.open=true},
    querySelector:key=>dialogNodes[key]
  };
  let approved = roster;
  const app = { dbJson: async () => [], aleaGetAuthorizedChronicleRoster:()=>approved };
  vi.stubGlobal('centralCampaignId','campaign');
  vi.stubGlobal('centralReady',true);
  vi.stubGlobal('activeUser',()=>({id:'player'}));
  vi.stubGlobal('chars',roster);
  vi.stubGlobal('window',app);
  vi.stubGlobal('document',{getElementById:id=>nodes[id],createElement:makeNode,addEventListener(){}});
  vi.stubGlobal('MutationObserver',class {observe(){}});
  try {
    await import('../features/home/chronicle.js');
    // Identify public Personer title without depending on which desk is lead.
    for (const card of nodes.chronicleGrid.cards) {
      if (!card.isPerson) continue;
      card.click();
      break;
    }
    expect(nodes.arcaneChronicleDialog.open).toBe(true);
    expect(plate.src).toBe(valid);
    approved = []; // Remains cached in chars, but news no longer authorizes it.
    app.aleaRefreshChronicleEdition();
    expect(nodes.arcaneChronicleDialog.open).toBe(false);
    expect(plate.hidden).toBe(true);
    expect(plate.src).toBeUndefined();
  } finally {vi.unstubAllGlobals()}
});

test.each([
  ['morkervag','846e8089-24da-4825-af34-32903117152a','2026-12-10'],
  ['antimagi','qa-2','2027-01-09'],
])('%s uses the decoded full illustration in the square lead without showing a cutout', async (key,campaign,date) => {
  vi.resetModules();
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(date+'T12:00:00Z'));
  let finishDecode;
  const decoded = new Promise(resolve => {finishDecode=resolve;});
  const grid = {replaceChildren(...cards){this.cards=cards;}};
  const nodes = {
    chronicleGrid:grid,
    loginScreen:{classList:{contains:()=>true}},
    arcaneChronicleDialog:{addEventListener(){}}
  };
  const makeNode = () => ({
    dataset:{}, isConnected:true, classList:{add(){}},
    append(...children){this.children=children;}, closest(){return null;},
    setAttribute(){}, addEventListener(){}, removeAttribute(){delete this.src;}
  });
  const artFor=vi.fn((_row,kind)=>({path:kind}));
  vi.stubGlobal('ruleSkillsLoaded',true);
  vi.stubGlobal('ruleSkills',skills);
  vi.stubGlobal('ruleSpellsLoaded',true);
  vi.stubGlobal('ruleSpells',spells);
  vi.stubGlobal('centralCampaignId',campaign);
  vi.stubGlobal('activeUser',()=>({id:'player'}));
  vi.stubGlobal('centralReady',true);
  vi.stubGlobal('ALEA_SUPABASE_CONFIG',{url:'https://dev.example'});
  vi.stubGlobal('MutationObserver',class {observe(){}});
  vi.stubGlobal('Image',class {decode(){return decoded;}});
  vi.stubGlobal('document',{getElementById:id=>nodes[id],createElement:makeNode,addEventListener(){}});
  vi.stubGlobal('window',{
    dbJson:async ()=>[],
    aleaSpellArt:{artFor,resolveUrl:async kind=>'https://dev.example/'+kind+'.webp'}
  });
  try {
    await import('../features/home/chronicle.js');
    expect(grid.cards[0].dataset.newsLead).toBe(key);
    const art=grid.cards[0].children[0];
    expect(art.className).toBe('chronicle-rule-lead-art');
    const image=art.children[0];
    await vi.waitFor(()=>expect(artFor).toHaveBeenCalledWith(spells.find(s => s.spell_key === key),'illustration'));
    expect(image.hidden).toBe(true);
    expect(image.src).toBeUndefined();
    finishDecode();
    await vi.waitFor(()=>expect(image.src).toBe('https://dev.example/illustration.webp'));
    expect(artFor).not.toHaveBeenCalledWith(spells.find(s => s.spell_key === key),'cutout');
    expect(image.hidden).toBe(false);
  } finally {vi.unstubAllGlobals();vi.useRealTimers();}
});
