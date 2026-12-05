// Exploration only. Hysteresis prevents repeated art swaps near the threshold.
export function adventureOverviewMarker(width, scale, wasOverview = false, tactical = false) {
  if (tactical || !Number.isFinite(width) || !Number.isFinite(scale) || width <= 0 || scale <= 0) return false;
  return width * scale < (wasOverview ? 34 : 26);
}
