/* Offline rehearsal only. No campaign, DB or storage calls.
 * Keep the tier boundary and qualification semantics in parity with the SQL preview. */
export function projectPerfektionisten(events, characterId, campaignId) {
  const relevant=events.filter(e=>e.campaign_id===campaignId);
  const corrected=new Set(relevant.map(e=>e.corrects_event_id).filter(id=>id!=null));
  const meetings=new Map(), journalIds=new Set();
  for(const event of relevant){
    if(event.corrects_event_id!=null || corrected.has(event.source_event_id??event.id)
       || event.actor_source_type!=='character' || event.actor_source_id!==characterId
       || event.event_type!=='play.skill_resolved' || event.payload?.result?.outcome!=='perfect'
       || !event.session_id || !event.journal_entry_id || journalIds.has(event.journal_entry_id)) continue;
    journalIds.add(event.journal_entry_id);
    meetings.set(event.session_id,(meetings.get(event.session_id)||0)+1);
  }
  const qualified=[...meetings.values()].filter(n=>n>=2);
  if(!qualified.length)return null;
  const bestMeetingCount=Math.max(...qualified);
  return {bestTier:bestMeetingCount>=5?'gold':bestMeetingCount>=3?'silver':'bronze',
    qualifyingMeetings:qualified.length,bestMeetingCount};
}
