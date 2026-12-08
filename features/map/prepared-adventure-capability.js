// Choose the modern map module at most once, before either module binds its DOM events.
// The server capability is campaign-scoped. A missing or incompatible release leaves
// the classic map in place; it never grants permissions or exposes a fallback raster.
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const capability = 'read_prepared_adventure_capability';

export function createAdventureModuleLoader({read, loadClassic, loadPrepared, isCurrent, timeout = 12000}) {
  let pending;
  return (scope) => pending ??= (async () => {
    if (!scope?.authenticated || !uuid.test(scope.campaign) || !isCurrent(scope.campaign,scope)) return loadClassic();
    const control = new AbortController();
    let timer;
    let supported = false;
    try {
      const unavailable = new Promise(resolve => {
        timer = setTimeout(() => { control.abort(); resolve(false); }, timeout);
      });
      const response = Promise.resolve().then(() => read('rpc/'+capability, {
        method: 'POST', body: JSON.stringify({p_campaign:scope.campaign}),
        signal: control.signal
      })).then(value => !control.signal.aborted &&
        value?.version === 1 && value?.campaign_id === scope.campaign && value?.prepared_raster === true).catch(() => false);
      supported = await Promise.race([response, unavailable]);
    } finally { clearTimeout(timer); }
    return supported && isCurrent(scope.campaign,scope) ? loadPrepared() : loadClassic();
  })();
}
