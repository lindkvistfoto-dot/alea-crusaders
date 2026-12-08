// A read-only adapter for the legacy Object Library, not the Living Objects editor.
// PostgREST retains the campaign's RLS. Players never download the GM obstacles;
// player move commands are still validated against geometry on the server.
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const finite = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value));
const point = value => Array.isArray(value) && value.length === 2 && value.every(finite);

function intersects(row, from, to, ppm) {
  const angle = +row.rotation * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const local = ([x,y]) => [(x-row.x)*c+(y-row.y)*s,(y-row.y)*c-(x-row.x)*s];
  const a = local(from), b = local(to);
  let enter = 0, leave = 1;
  for (const [axis, half] of [[0, row.width*ppm/2], [1, row.depth*ppm/2]]) {
    const d = b[axis] - a[axis];
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(a[axis]) > half) return false;
      continue;
    }
    const t1 = (-half-a[axis])/d, t2 = (half-a[axis])/d;
    enter = Math.max(enter, Math.min(t1,t2));
    leave = Math.min(leave, Math.max(t1,t2));
  }
  return enter <= leave;
}

export function createLegacyAdventureObstacles({mapId, campaignId, manager, read, getScale}) {
  let rows = null, generation = 0, closed = false;
  return {
    async refresh() {
      const request = ++generation;
      rows = null;
      if (!manager || closed || !uuid.test(mapId) || !uuid.test(campaignId)) return false;
      try {
        const list = await read('campaign_map_objects?campaign_id=eq.'+campaignId+'&map_id=eq.'+mapId+
          '&movement_blocking=eq.true&select=campaign_id,map_id,x,y,rotation,geometry:arcane_object_definitions(width_m,depth_m)');
        if (request !== generation || closed) return false;
        if (!Array.isArray(list) || list.some(row => !row || row.campaign_id !== campaignId || row.map_id !== mapId ||
            ![row.x,row.y,row.rotation,row.geometry?.width_m,row.geometry?.depth_m].every(finite) ||
            !(+row.geometry.width_m > 0 && +row.geometry.depth_m > 0))) return false;
        rows = list.map(row=>({x:+row.x,y:+row.y,rotation:+row.rotation,width:+row.geometry.width_m,depth:+row.geometry.depth_m}));
        return true;
      } catch { return false; }
    },
    blocks(from, to = from) {
      if (!manager) return false;
      if (closed || rows === null || !point(from) || !point(to)) return true;
      if (!rows.length) return false;
      const scale = Number(getScale());
      return !(Number.isFinite(scale) && scale > 0) || rows.some(row=>intersects(row,from,to,scale));
    },
    destroy() { closed = true; rows = null; generation++; }
  };
}
