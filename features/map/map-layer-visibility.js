// Follow the exact presentation switches in adventure-figures.css. Reading
// DOM attributes here never measures layout or scans a subtree per frame.
// A retained lighting canvas may move into a replacement combat SVG.
export function mapLayerVisibility(host, onChange, raster = false) {
  let page, frame, work, board, hidden = false;
  function covered() {
    return Boolean(page?.hidden || page?.classList.contains('hidden') || frame?.hidden ||
      work?.classList.contains('encounter-on-separate-map') || board?.hasAttribute('data-gaia-paved'));
  }
  const observer = typeof MutationObserver === 'function' && new MutationObserver(() => {
    const next = covered();
    if (next === hidden) return;
    hidden = next;
    onChange(hidden);
  });
  function refresh() {
    if (!observer) return;
    const owner = host.closest?.('#combatPage,#mapPage');
    const iframe = host.ownerDocument?.defaultView?.frameElement;
    const area = host.closest?.('#mapViewport')?.closest('#mapPage .mapworkarea');
    const svg = raster && host.matches?.('.combat-map-svg > foreignObject > [data-kartakademin-mount]')
      ? host.parentElement.parentElement : null;
    if (page !== owner || frame !== iframe || work !== area || board !== svg) {
      observer.disconnect();
      page = owner; frame = iframe; work = area; board = svg;
      if (page) observer.observe(page, {attributes:true, attributeFilter:['class','hidden']});
      if (frame) observer.observe(frame, {attributes:true, attributeFilter:['hidden']});
      if (work) observer.observe(work, {attributes:true, attributeFilter:['class']});
      if (board) observer.observe(board, {attributes:true, attributeFilter:['data-gaia-paved']});
    }
    hidden = covered();
  }
  refresh();
  return {refresh, get hidden(){return hidden;}, disconnect(){if (observer) observer.disconnect();}};
}
