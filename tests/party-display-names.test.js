import {describe, expect, it} from 'vitest';
import {buildPartyRoster, partyFirstName, partyPortraitKey, partyProfileName} from '../features/party/panel.js';

describe('party display names',()=>{
  it('keeps the first part of the character name, including hyphens',()=>{
    expect(partyFirstName('  Anna-Lisa från Caddo')).toBe('Anna-Lisa');
    expect(partyFirstName('Lyra Gråväv')).toBe('Lyra');
  });

  it.each([
    ['anna.svensson','Anna'],
    ['per_lind','Per'],
    ['eva+dev@example.test','Eva'],
    ['  åsa@example.test','Åsa'],
    ['Anna-Lisa Andersson','Anna-Lisa'],
    ['', 'Spelare'],
    [null, 'Spelare']
  ])('formats the profile fallback %s', (profile,expected)=>{
    expect(partyProfileName(profile,'Spelare')).toBe(expected);
  });
});

describe('party portraits and account identity',()=>{
  const members=[{user_id:'player',role:'player'},{user_id:'gm',role:'gm'}];
  const character={ownerId:'gm',_dbId:'pc1',id:'local',name:'Ada Grå',portrait:'ada.webp'};
  const other={ownerId:'player',id:'pc2',name:'Bo'};
  const roster=(characters,user='gm')=>buildPartyRoster({
    members,characters,user,profiles:[],storyteller:'sl.webp',
    sheet:{name:c=>c.name,portrait:c=>c.portrait}
  });

  it('keeps SL and every GM-owned player character distinct across refreshes and reordering',()=>{
    const second={...character,_dbId:'pc3',name:'Cia'};
    const npc={...character,_dbId:'npc',isNpc:true};
    const rows=roster([npc,character,other,second]);
    expect(rows.map(p=>p.name)).toEqual(['SL','Ada','Cia','Bo']);
    expect(rows[0]).toMatchObject({owner:'gm',self:true,portrait:'sl.webp'});
    expect(rows[1]).toMatchObject({owner:'gm',self:true,portrait:'ada.webp',character,gmCharacter:true});
    expect(new Set(rows.map(partyPortraitKey)).size).toBe(4);
    const refreshed=roster([second,{...character,id:'reloaded',name:'New name'},other],'player');
    expect(partyPortraitKey(refreshed[2])).toBe(partyPortraitKey(rows[1]));
    expect(refreshed.map(p=>p.self)).toEqual([false,false,false,true]);
    expect(refreshed.filter(p=>p.owner==='gm' && !p.gmCharacter).map(p=>p.name)).toEqual(['SL']);
  });

  it('keeps a separately owned character in the usual player slot only',()=>{
    const rows=roster([{...character,ownerId:'player'},other]);
    expect(rows.map(p=>p.name)).toEqual(['SL','Ada']);
    expect(rows.map(partyPortraitKey)).toEqual(['gm','player']);
    expect(roster([]).map(p=>p.name)).toEqual(['SL','Spelare']);
  });
});
