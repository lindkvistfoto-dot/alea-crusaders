const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const isId = value => typeof value === 'string' && UUID.test(value);
export const PAGE_SIZE = 24;

const STOCKHOLM = 'Europe/Stockholm';
const sessionClock = new Intl.DateTimeFormat('sv-SE', { hour:'2-digit', minute:'2-digit', timeZone:STOCKHOLM });
export function sessionTimeRange(session) {
  if (session?.status !== 'closed' || !session.started_at || !session.ended_at) return '';
  const start = new Date(session.started_at), end = new Date(session.ended_at);
  if (!Number.isFinite(start.valueOf()) || !Number.isFinite(end.valueOf()) || end < start) return '';
  return sessionClock.format(start)+'–'+sessionClock.format(end);
}

// Confirmed rehearsal records, excluded only from the LIVE campaign book.
// The encounters and their logs remain available for operational use.
const skelettbyn = '846e8089-24da-4825-af34-32903117152a';
const skelettbynMap = 'dca58a7b-217d-46bc-8526-1468fad1dd69';
const rehearsals = [
  'f7354ea8-a593-418a-9e93-433fcdcfcf2b',
  'fc787c58-2a07-45a0-acd7-622f93e3f02c',
  '7f5275b6-d709-4f40-bd19-c9b811626431',
  '84eb9808-8f90-4209-9064-f26b7895bb38',
];
export function query(source, filters) {
  return source + '?' + new URLSearchParams(filters);
}
const scope = campaign => ({ campaign_id: 'eq.' + campaign });
const select = (source, campaign, filters) => query(source, { ...scope(campaign), ...filters });
export const exactCount = range => {
  const match = /\/(\d+)$/.exec(range || '');
  return match ? Number(match[1]) : null;
};
function value(result, fallback = null) {
  return result.status === 'fulfilled' ? result.value : fallback;
}
const text = val => typeof val === 'string' ? val.trim() : '';

async function countExploredMapLocations(get, count, campaignId, mapId) {
  const ids = new Set();
  for (let offset=0;;offset+=100) {
    const rows = await get(select('campaign_map_areas', campaignId, {
      select:'location_id', map_id:'eq.'+mapId, location_id:'not.is.null', order:'id.asc', limit:100, offset,
    }));
    if (!Array.isArray(rows)) return null;
    for (const row of rows) if (isId(row.location_id)) ids.add(row.location_id);
    if (rows.length<100) break;
  }
  const locations = [...ids];
  let total=0;
  for (let i=0;i<locations.length;i+=40) {
    const n=await count(select('campaign_location_state', campaignId, {
      select:'location_id', status:'eq.explored', location_id:'in.('+locations.slice(i,i+40).join(',')+')',
    }));
    if (n===null) return null;
    total+=n;
  }
  return total;
}

export async function readBook({ get, count, campaignId, environment, page = 0 }) {
  if (!isId(campaignId) || !Number.isSafeInteger(page) || page < 0) throw Error('Ogiltigt kampanjval.');
  const [campaign] = await get(query('campaigns', { select: 'id,name,description', id: 'eq.'+campaignId, limit: 1 }));
  if (campaign?.id !== campaignId) throw Error('Kampanjen är inte tillgänglig.');
  const sessions = select('game_sessions', campaignId, { select: 'id,title,adventure_name,session_date,status,started_at,ended_at', order: 'started_at.desc,id.desc', limit: PAGE_SIZE, offset: page * PAGE_SIZE });
  const liveSkelettbyn = campaignId === skelettbyn && String(environment).toLowerCase() === 'live';
  const result = await Promise.allSettled([
    get(select('campaign_members', campaignId, { select: 'user_id,role' })),
    get(sessions),
    count(select('game_sessions', campaignId, { select: 'id' })),
    count(select('combat_instances', campaignId, { select: 'id', status: 'in.(active,paused,completed)', ...(liveSkelettbyn ? { id: 'not.in.('+rehearsals.join(',')+')' } : {}) })),
    liveSkelettbyn ? countExploredMapLocations(get, count, campaignId, skelettbynMap) :
      count(select('campaign_location_state', campaignId, { select: 'location_id', status: 'eq.explored' })),
  ]);
  const members = value(result[0], []);
  const ids = [...new Set(members.map(m => m.user_id).filter(isId))];
  const profiles = [];
  for (let i=0; i<ids.length; i+=40) {
    try {
      profiles.push(...await get(query('profiles', { select: 'id,display_name', id: 'in.('+ids.slice(i,i+40).join(',')+')' })));
    } catch { /* No email or inferred identity as fallback. */ }
  }
  return {
    campaign, members, profiles,
    sessions: value(result[1]),
    stats: { sessions:value(result[2]), battles:value(result[3]), places:value(result[4]) },
  };
}

export function roster(characters, members, profiles, portrait) {
  const membership = new Map(members.map(row => [row.user_id,row.role]));
  const names = new Map(profiles.map(row => [row.id,text(row.display_name)]));
  return characters.filter(c => !c.isNpc).map(c => {
    const name = text(c.identity?.namn) || 'Namnlös rollperson';
    const owner = membership.has(c.ownerId) ? c.ownerId : null;
    const source = portrait(c);
    // Data images and existing same-origin/blob URLs only; never disclose a signed URL to another host.
    const picture = typeof source==='string' && (
      /^data:image\/(?:png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(source) ||
      /^blob:/.test(source) || /^\.?\/?assets\/[a-z\d_./%-]+\.(?:png|jpe?g|webp|avif)$/i.test(source)
    ) ? source : '';
    return { name, player: owner ? names.get(owner) || '' : '', picture };
  });
}
export async function readChapter({get,campaignId,session}) {
  if (!isId(campaignId) || !isId(session?.id)) throw Error('Ogiltigt spelmöte.');
  const [summaries, participants, endings] = await Promise.allSettled([
    session.status === 'closed' ?
      get(select('game_sessions', campaignId, { select: 'id,summary', status:'eq.closed', id:'eq.'+session.id, limit:1 }))
      : Promise.resolve([]),
    get(select('game_session_participants', campaignId, {
      select:'character_name_snapshot', session_id:'eq.'+session.id, participant_kind:'eq.player', order:'character_name_snapshot.asc',
    })),
    session.status === 'closed' ? get(query('rpc/read_group_endings', {
      p_campaign:campaignId,p_meetings:'{'+session.id+'}',p_limit:1
    })) : Promise.resolve([]),
  ]);
  const shared = value(endings, []).find(row=>row.session===session.id && row.kind==='meeting')?.message;
  return { summary: [text(value(summaries, [])[0]?.summary),text(shared)].filter(Boolean).join('\n\n'), participants: value(participants)?.map(p=>text(p.character_name_snapshot)).filter(Boolean) ?? null };
}
