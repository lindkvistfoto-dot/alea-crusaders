// The public projection, not the editor or the presence of art, decides what hangs here.
const kinds = new Map([['medal', 'adventure'], ['award', 'award'], ['badge', 'badge']]);
const tiers = ['bronze', 'silver', 'gold'];
const campaignId = root => root.centralCampaignId ??
  (typeof centralCampaignId === 'string' ? centralCampaignId : null);
const campaignRole = root => root.centralCampaignRole ??
  (typeof centralCampaignRole === 'string' ? centralCampaignRole : null);
const characterId = c => c?._dbId || c?.dbId || c?.data?.id || c?.id;
const text = value => typeof value === 'string' ? value.trim() : '';

async function batches(ids, read) {
  const unique = [...new Set(ids.filter(Boolean))];
  const rows = [];
  // Keep the PostgREST URL short. read_group_endings also caps a result at 30.
  for (let i = 0; i < unique.length; i += 30) {
    const result = await read(unique.slice(i, i + 30));
    if (result) rows.push(...result);
  }
  return rows;
}

function inList(ids) {
  return 'in.(' + ids.map(encodeURIComponent).join(',') + ')';
}

async function readGrants(read, filter) {
  const grants = new Map();
  const path = 'arcane_trophy_public_grants?select=grant_id,honor_id,character_id,granted_at,award_tier,earned_gold_stars'
    + filter + '&order=grant_id.asc&limit=500';
  let cursor = '';
  for (;;) {
    const rows = await read(path + (cursor ? '&grant_id=gt.' + encodeURIComponent(cursor) : ''));
    for (const grant of rows) {
      if (grant.grant_id && grant.honor_id) grants.set(grant.grant_id, grant);
    }
    if (rows.length < 500) break;
    const next = rows.at(-1).grant_id;
    if (!next || next === cursor) throw Error('Ofullständig tilldelningshistorik');
    cursor = next;
  }
  return [...grants.values()];
}

function linkedSession(detail) {
  if (detail?.ending_session_id) return detail.ending_session_id;
  // This automatic award has a server-reserved session key. Never infer a
  // meeting from a matching name, a nearby timestamp or a character portrait.
  return /^chronicle\.award:mitt-i-plymen:session:([a-f0-9-]{36})$/i.exec(detail?.source_event_id)?.[1];
}

async function readMeetings(read, campaign, ids) {
  const meetings = new Map();
  const filter = '&campaign_id=eq.' + encodeURIComponent(campaign);
  await batches(ids, async group => {
    const [sessions, people, endings] = await Promise.all([
      read('game_sessions?select=id,title,adventure_name,summary,status' + filter + '&id=' + inList(group)),
      read('game_session_participants?select=session_id,character_name_snapshot' + filter
        + '&participant_kind=eq.player&session_id=' + inList(group) + '&order=character_name_snapshot.asc'),
      read('rpc/read_group_endings', {p_campaign:campaign, p_meetings:group, p_limit:group.length})
    ]);
    for (const session of sessions) {
      if (!group.includes(session.id)) continue;
      const message = endings.find(row => row.kind === 'meeting' && row.session === session.id)?.message;
      const summary = session.status === 'closed'
        ? [...new Set([text(session.summary), text(message)].filter(Boolean))].join('\n\n') : '';
      const participants = people.filter(row => row.session_id === session.id)
        .map(row => text(row.character_name_snapshot)).filter(Boolean);
      meetings.set(session.id, {title:text(session.title), adventure:text(session.adventure_name), participants, summary});
    }
  });
  return meetings;
}

async function readProgress(read, campaign, character, keys) {
  // The totals RPC is restricted to the SL and administrators. A star count
  // alone never implies a number of defeats or a threshold.
  const [rules, totals] = await Promise.all([
    read('chronicle_bane_rules?select=rule_key,bronze,silver,gold&rule_key=' + inList(keys)),
    read('rpc/chronicle_bane_progress', {p_campaign_id:campaign, p_character_id:character})
  ]);
  const result = new Map();
  for (const rule of rules) {
    const total = totals.find(row => row.rule_key === rule.rule_key);
    if (!total || !Number.isSafeInteger(total.defeated) || total.defeated < 0) continue;
    const target = [rule.bronze, rule.silver, rule.gold].find(n => Number.isSafeInteger(n) && n > total.defeated);
    if (target) result.set(rule.rule_key, {value:total.defeated, target});
  }
  return result;
}

export async function loadCollection(character, root = window) {
  const id = characterId(character);
  const empty = {items:[], errors:[]};
  if (!id) return empty;
  const campaign = campaignId(root);
  const role = campaignRole(root);
  const user = root.activeUser?.();
  const manager = user?.admin || user?.is_admin || role === 'gm';
  const current = () => {
    const active = root.activeUser?.();
    return campaignId(root) === campaign && campaignRole(root) === role && active?.id === user?.id
      && active?.admin === user?.admin && active?.is_admin === user?.is_admin;
  };
  const eligible = () => !root.shopEligibleBuyers ||
    root.shopEligibleBuyers()?.some(c => characterId(c) === id);
  if ((root.activeUser && !user?.id) || !eligible()) return empty;
  const errors = new Set();
  const filter = '&character_id=eq.' + encodeURIComponent(id);
  const renderer = root.ArcaneAwardRenderer;

  async function read(path, body) {
    if (!current()) return [];
    const options = {signal:AbortSignal.timeout?.(10000)};
    if (body) Object.assign(options, {method:'POST', body:JSON.stringify(body)});
    const rows = await root.dbJson(path, options);
    if (!Array.isArray(rows)) throw Error('Ogiltigt svar');
    return current() ? rows : [];
  }
  const optional = warning => async (...args) => {
    try { return await read(...args); }
    catch { errors.add(warning); return []; }
  };

  let grants, definitions, variants, details;
  try {
    grants = (await readGrants(read, filter)).filter(g => String(g.character_id) === String(id));
    if (!grants.length) return empty;
    const honors = grants.map(g => g.honor_id);
    const art = optional('Vissa badgebilder kunde inte hämtas.');
    const reasons = optional('Vissa tilldelningsgrunder kunde inte hämtas.');
    [definitions, variants, details] = await Promise.all([
      batches(honors, ids => read('arcane_trophy_public_definitions?select=id,name,description,status,visibility,category,image_asset_id,published_variant_id&id=' + inList(ids))),
      batches(honors, ids => art('arcane_trophy_public_variants?select=id,honor_id,status,image_asset_id&honor_id=' + inList(ids))),
      // Only the SL and admins have access to original grant reasons and links.
      manager ? batches(grants.map(g => g.grant_id), ids => reasons('honor_grants?select=id,honor_id,character_id,reason,ending_session_id,source_event_id&revoked_at=is.null' + filter + '&id=' + inList(ids))) : []
    ]);
  } catch {
    return current() ? {items:[], errors:['Det gick inte att läsa trofésamlingen.']} : empty;
  }
  const visible = new Map(definitions.filter(d => d.status === 'active' && d.visibility === 'public' && kinds.has(d.category))
    .map(d => [d.id, d]));
  const published = new Map(variants.filter(v => v.status === 'published').map(v => [v.id, v]));
  const reasons = new Map(details.filter(d => d.character_id === id && !d.revoked_at).map(d => [d.id, d]));
  const groups = new Map();
  const motifs = new Map();
  const linked = new Map();
  const rules = new Map();
  for (const grant of grants) {
    const d = visible.get(grant.honor_id);
    if (!d) continue;
    const kind = kinds.get(d.category);
    if (!groups.has(d.id)) {
      const variant = kind === 'badge' && published.get(d.published_variant_id);
      const motif = (variant && variant.honor_id === d.id && variant.image_asset_id) || d.image_asset_id;
      if (motif && !Object.values(renderer?.AWARD_FRAME_KEYS || {}).includes(motif)) motifs.set(d.id, motif);
      groups.set(d.id, {
        id:d.id, kind, name:text(d.name), description:text(d.description),
        image:'', tier:null, stars:0, count:0, events:[]
      });
    }
    const item = groups.get(d.id);
    // Historical grants without an explicit metal stay ungraded.
    const tier = kind !== 'adventure' && tiers.includes(grant.award_tier) ? grant.award_tier : null;
    const stars = kind === 'badge' ? (renderer?.earnedGoldStars?.(grant.earned_gold_stars) || 0) : 0;
    const reason = reasons.get(grant.grant_id);
    const detail = reason?.honor_id === d.id ? reason : null;
    const date = Number.isFinite(Date.parse(grant.granted_at)) ? grant.granted_at : '';
    const event = {date, tier, stars, title:item.name, description:text(detail?.reason)};
    const session = linkedSession(detail);
    if (session) linked.set(event, session);
    const key = /^chronicle\.bane:([a-z0-9_-]+)$/.exec(detail?.source_event_id)?.[1];
    if (kind === 'badge' && key) rules.set(item, key);
    item.events.push(event);
    item.count++;
    item.stars = Math.max(item.stars, stars);
    if (tiers.indexOf(tier) > tiers.indexOf(item.tier)) item.tier = tier;
  }

  const images = async () => {
    await batches([...motifs.values()], async keys => {
      try {
        if (!current()) return;
        const urls = await renderer.trophyImageUrls(keys);
        for (const [honor, key] of motifs) {
          if (keys.includes(key)) groups.get(honor).image = urls.get(key) || '';
        }
      } catch { /* Leave the model and its history available without a motif. */ }
    });
    if ([...motifs.keys()].some(key => !groups.get(key).image)) errors.add('Vissa trofémotiv kunde inte hämtas.');
  };
  const [meetings, progress] = await Promise.all([
    campaign && linked.size ? readMeetings(optional('Delar av krönikan kunde inte hämtas.'), campaign, [...linked.values()]) : new Map(),
    campaign && manager && rules.size ? readProgress(optional('Nivåmålen kunde inte hämtas.'), campaign, id, [...rules.values()]) : new Map(),
    images()
  ]);
  if (!current() || !eligible()) return empty;
  for (const [event, session] of linked) {
    const meeting = meetings.get(session);
    if (meeting) Object.assign(event, meeting, {title:meeting.title || event.title});
  }
  for (const [item, key] of rules) {
    if (progress.has(key)) item.progress = progress.get(key);
  }
  const items = [...groups.values()].sort((a,b) => a.name.localeCompare(b.name, 'sv'));
  for (const item of items) {
    item.events.sort((a,b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  }
  return {items, errors:[...errors]};
}
