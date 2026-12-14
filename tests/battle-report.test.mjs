import {describe,expect,it} from 'vitest';
import {groupAwards,tierLabel} from '../features/chronicle/battle-report.js';

describe('Stridens utmärkelser',()=>{
  const badge={definition:'badge',title:'Skelettbane',category:'badge',stars:1,tier:'bronze'};
  it('samlar samma motiv och nivå men behåller mottagare och individuella meriter',()=>{
    const first={...badge,recipient:'Astrid'}, second={...badge,recipient:'Lyra'};
    const different={...badge,stars:2,tier:'silver',recipient:'Evalin'};
    const blow={definition:'award',title:'Förödande slag',tier:'silver',recipient:'Astrid',merit:{gross:18,round:4}};
    const pages=groupAwards([first,different,second,blow]);
    expect(pages.map(p=>p.recipients)).toEqual([[first,second],[different],[blow]]);
    expect(pages.map(tierLabel)).toEqual(['Brons','Silver','Silver']);
  });
  it('håller isär olika definitioner med samma namn och lämnar tomma resultat tomma',()=>{
    expect(groupAwards([badge,{...badge,definition:'other'}])).toHaveLength(2);
    expect(groupAwards([])).toEqual([]);
  });
});
