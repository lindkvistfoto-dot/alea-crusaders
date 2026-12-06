// Read only the current encounter namespace. Resolving names through the
// viewer's already authorized map list avoids exposing private map titles.
export function campaignEncounterQuery(campaign, session) {
  return 'combat_instances?campaign_id=eq.'+encodeURIComponent(campaign)+
    '&session_id=eq.'+encodeURIComponent(session)+
    '&settings->>origin=eq.adventure&status=in.(active,paused)&select=id,campaign_id,session_id,map_id,status&order=updated_at.desc&limit=12';
}
export function desktopMapModes({maps, campaign, explorationId, session, rows, local}) {
  const name = id => maps.find(m=>m.id===id && m.campaign_id===campaign)?.name || '';
  const eligible = Array.isArray(rows) ? rows.filter(r=>r.campaign_id===campaign && r.session_id===session &&
    r.map_id && ['active','paused'].includes(r.status)) : [];
  const battle = (local?.status==='active' ? local : eligible.find(r=>r.status==='active')) ||
    (local?.status==='paused' ? local : eligible.find(r=>r.status==='paused'));
  return {
    explore: name(explorationId) || 'Ingen aktuell karta',
    battle: battle ? name(battle.map_id) || 'Stridskarta' : !session || Array.isArray(rows) ? 'Ingen aktiv strid' : 'Stridsstatus saknas',
    battleState: battle?.status ?? '',
    battleMap: battle && name(battle.map_id) ? battle.map_id : null
  };
}
