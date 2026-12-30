import {describe, expect, it, vi} from 'vitest';
import '../features/honors/award-renderer.js';
import {loadCollection} from '../features/trophy-room/room-collection.js';

const hero = {id:'local', _dbId:'astrid'};
const grant = (grant_id, honor_id, extra={}) => ({
  grant_id, honor_id, character_id:'astrid', granted_at:'2026-03-04T20:00:00Z', ...extra
});
const definition = (id,category,extra={}) => ({
  id, name:id, category, visibility:'public', status:'active', image_asset_id:'arcane-'+id, ...extra
});

function room(tables, admin=false) {
  return {
    activeUser:()=>({id:'player', admin}),
    centralCampaignId:'campaign',
    dbJson:vi.fn(async (path,options) => {
      const row = tables[path.split('?')[0]];
      if (row instanceof Error) throw row;
      if (typeof row === 'function') return row(path,options);
      return row || [];
    }),
    ArcaneAwardRenderer:{
      ...globalThis.ArcaneAwardRenderer,
      trophyImageUrls:vi.fn(async keys => new Map(keys.map(key=>[key,'resolved/'+key])))
    }
  };
}

describe('ARCANE trophy room collection',()=>{
  it('only resolves public earned motifs for the chosen character and joins a published variant by both IDs', async()=>{
    const app = room({
      arcane_trophy_public_grants:[
        grant('g1','a'), grant('g2','b'), grant('g3','secret'), grant('g4','draft'),
        grant('g5','other',{character_id:'lyra'}), grant('g6','c',{earned_gold_stars:3}),
        grant('g7','b',{earned_gold_stars:'2'}), grant('g8','wrong')
      ],
      arcane_trophy_public_definitions:[
        definition('a','award'), definition('b','badge',{published_variant_id:'preview'}),
        definition('secret','award',{visibility:'secret'}), definition('draft','medal',{status:'draft'}),
        definition('other','award'), definition('unearned','award'), definition('c','badge',{published_variant_id:'final'}),
        definition('wrong','badge',{published_variant_id:'other'})
      ],
      arcane_trophy_public_variants:[
        {id:'preview',honor_id:'b',status:'draft',image_asset_id:'arcane-hidden'},
        {id:'other',honor_id:'unearned',status:'published',image_asset_id:'arcane-private'},
        {id:'final',honor_id:'c',status:'published',image_asset_id:'hermes-alea:approved'}
      ]
    });
    const {items,errors} = await loadCollection(hero,app);
    expect(errors).toEqual([]);
    expect(items.map(i=>i.id)).toEqual(['a','b','c','wrong']);
    expect(items[0].tier).toBeNull();
    expect(items[1].stars).toBe(0);
    expect(items[2]).toMatchObject({kind:'badge',stars:3,image:'resolved/hermes-alea:approved'});
    expect(app.ArcaneAwardRenderer.trophyImageUrls).toHaveBeenCalledWith(
      ['arcane-a','arcane-b','hermes-alea:approved','arcane-wrong']);
    expect(app.dbJson.mock.calls[0][0]).toContain('&character_id=eq.astrid');
    expect(app.dbJson.mock.calls.every(([,options])=>!options.method)).toBe(true);
    expect(app.dbJson.mock.calls.some(([path])=>path.startsWith('honor_grants?'))).toBe(false);
  });

  it('keeps individual grants behind the best metal, including equal timestamps and a missing reason',async()=>{
    const app = room({
      arcane_trophy_public_grants:[
        grant('x','a',{award_tier:'gold'}),grant('y','a',{award_tier:'bronze'}),
        grant('z','a',{award_tier:'silver',granted_at:'2026-08-04T20:00:00Z'})
      ],
      arcane_trophy_public_definitions:[definition('a','award')],
      honor_grants:[
        {id:'x',character_id:'astrid',honor_id:'a',reason:'Avgjorde striden'},
        {id:'y',character_id:'lyra',honor_id:'a',reason:'Fel person'},
        {id:'z',character_id:'astrid',honor_id:'b',reason:'Fel medalj'}
      ]
    });
    app.centralCampaignRole = 'gm';
    const {items:[item]} = await loadCollection(hero,app);
    expect(item).toMatchObject({count:3,tier:'gold',stars:0});
    expect(item.events.map(e=>[e.tier,e.description])).toEqual([
      ['silver',''],['gold','Avgjorde striden'],['bronze','']
    ]);
    const path = app.dbJson.mock.calls.find(([p])=>p.startsWith('honor_grants?'))[0];
    expect(path).toContain('&revoked_at=is.null&character_id=eq.astrid&id=in.(x,y,z)');
  });

  it('uses the specific meeting linked by the SL and only the permitted meeting summary',async()=>{
    const app = room({
      arcane_trophy_public_grants:[grant('m','byn')],
      arcane_trophy_public_definitions:[definition('byn','medal',{description:'Skelettbyn'})],
      honor_grants:[{id:'m',character_id:'astrid',honor_id:'byn',reason:'Äventyret slutfört',ending_session_id:'session'}],
      game_sessions:[{id:'session',title:'Finalen',status:'closed',adventure_name:'Skelettbyn',summary:'Efter midnatt.'}],
      game_session_participants:[
        {session_id:'session',character_name_snapshot:'Astrid'},
        {session_id:'session',character_name_snapshot:'Lyra'},
        {session_id:'another',character_name_snapshot:'Fel person'}
      ],
      'rpc/read_group_endings':(_,{method,body})=>{
        expect(method).toBe('POST');
        expect(JSON.parse(body)).toEqual({p_campaign:'campaign',p_meetings:['session'],p_limit:1});
        return [
          {session:'session',kind:'battle',message:'Annan rapport'},
          {session:'session',kind:'meeting',message:'Kapellet är säkert.'}
        ];
      }
    });
    app.centralCampaignRole = 'gm';
    const {items:[item],errors} = await loadCollection(hero,app);
    expect(errors).toEqual([]);
    expect(item.kind).toBe('adventure');
    expect(item.events[0]).toMatchObject({
      date:'2026-03-04T20:00:00Z', title:'Finalen', description:'Äventyret slutfört', adventure:'Skelettbyn',
      participants:['Astrid','Lyra'], summary:'Efter midnatt.\n\nKapellet är säkert.'
    });
  });

  it('uses the exact rule and authorized RPC totals for the next badge target, never a guess by name or stars',async()=>{
    const data = {
      arcane_trophy_public_grants:[grant('g','bane',{award_tier:'bronze',earned_gold_stars:1})],
      arcane_trophy_public_definitions:[definition('bane','badge')],
      honor_grants:[{id:'g',character_id:'astrid',honor_id:'bane',source_event_id:'chronicle.bane:skelettbane'}],
      chronicle_bane_rules:[{rule_key:'skelettbane',bronze:1,silver:10,gold:25}],
      'rpc/chronicle_bane_progress':[{rule_key:'skelettbane',defeated:7}]
    };
    const player = room(data);
    expect((await loadCollection(hero,player)).items[0].progress).toBeUndefined();
    expect(player.dbJson.mock.calls.some(([p])=>p.includes('bane_progress'))).toBe(false);
    expect((await loadCollection(hero,room(data,true))).items[0].progress).toEqual({value:7,target:10});
  });

  it('retains the whole archive beyond nine slots and pages grants independently of the server limit',async()=>{
    const rows = Array.from({length:501},(_,n)=>grant('g'+n,'a'+(n%12)));
    const app = room({
      arcane_trophy_public_grants:path=>path.endsWith('&grant_id=gt.g499') ? rows.slice(500) : rows.slice(0,500),
      arcane_trophy_public_definitions:Array.from({length:12},(_,i)=>definition('a'+i,'award'))
    });
    const {items,errors} = await loadCollection(hero,app);
    expect(errors).toEqual([]);
    expect(items).toHaveLength(12);
    expect(items.reduce((sum,i)=>sum+i.events.length,0)).toBe(501);
  });

  it('keeps earned items on partial failures without exposing errors or another campaign',async()=>{
    const app = room({
      arcane_trophy_public_grants:[grant('g','a')],
      arcane_trophy_public_definitions:[definition('a','award')],
      honor_grants:Error('private database details')
    },true);
    app.ArcaneAwardRenderer.trophyImageUrls.mockRejectedValueOnce(Error('private URL'));
    const result = await loadCollection(hero,app);
    expect(result.items[0].image).toBe('');
    expect(result.errors).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain('private');
    app.ArcaneAwardRenderer.trophyImageUrls.mockImplementationOnce(async()=>{
      app.centralCampaignId = 'another';
      return new Map();
    });
    expect(await loadCollection(hero,app)).toEqual({items:[],errors:[]});
    const empty = room({});
    expect(await loadCollection(null,empty)).toEqual({items:[],errors:[]});
    empty.shopEligibleBuyers=()=>[{id:'someone-else'}];
    expect(await loadCollection(hero,empty)).toEqual({items:[],errors:[]});
    expect(empty.dbJson).not.toHaveBeenCalled();
  });
});
