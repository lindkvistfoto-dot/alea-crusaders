// Both SL map workflows use exact-campaign catalog responses. Do not mix
// drafts, cached client arrays or other campaigns into the placement picker.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function createCampaignFigureSources({rest}) {
  return async campaign => {
    if(!uuid.test(campaign))throw Error('Kampanjen kunde inte identifieras.');
    const filter='?campaign_id=eq.'+encodeURIComponent(campaign);
    const actors=table=>rest(table+filter+'&active=eq.true&select=id,campaign_id,name,race,gender,active&order=name.asc,id.asc');
    const [characters,npcs,monsters]=await Promise.all([
      rest('characters'+filter+'&select=id,campaign_id,name,is_npc,data->identity&order=name.asc,id.asc'),
      actors('campaign_npcs'),
      actors('campaign_monsters'),
    ]);
    const scope=rows=>rows.filter(r=>r?.campaign_id===campaign&&uuid.test(r.id));
    const s=scope(characters);
    const character=(kind,row)=>({[kind]:row.id,name:row.name||'Namnlös',race:row.identity?.ras,gender:row.identity?.kon});
    const actor=(kind,row)=>({[kind]:row.id,name:row.name||'Namnlös',race:row.race,gender:row.gender});
    return {
      character:s.filter(r=>r.is_npc===false).map(r=>character('character_id',r)),
      npc:[...s.filter(r=>r.is_npc===true).map(r=>character('npc_character_id',r)),
        ...scope(npcs).filter(r=>r.active===true).map(r=>actor('npc_id',r))],
      monster:scope(monsters).filter(r=>r.active===true).map(r=>actor('monster_id',r)),
    };
  };
}
