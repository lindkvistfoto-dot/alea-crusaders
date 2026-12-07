export const SCENE_WIDTH = 1280;
export const SCENE_HEIGHT = 720;

// Calibrated against the published V2.2 painting, in the painting's own coordinates.
export const BRAZIERS = Object.freeze([
  [55,305,1.12], [1223,312,1.18], [496,476,.78], [769,476,.74],
]);
export const CANDLES = Object.freeze([
  [72,133,.48], [1192,166,.55], [297,363,.46], [984,358,.43],
  [476,287,.46], [809,285,.43], [187,468,.27], [1046,470,.28],
]);
export const SUNBEAMS = Object.freeze([
  [544,2,346,510,118,.15], [599,0,490,582,153,.19],
  [710,0,813,492,125,.16], [756,2,938,555,155,.12],
]);

export function sceneBox(width, height) {
  const scale = Math.min(width / SCENE_WIDTH, height / SCENE_HEIGHT);
  const w = SCENE_WIDTH * scale, h = SCENE_HEIGHT * scale;
  return { left:(width-w)/2, top:(height-h)/2, width:w, height:h };
}

export function canAnimate({ ready, visible, tabVisible, onScreen, reduced, enabled }) {
  return ready && visible && tabVisible && onScreen && !reduced && enabled;
}
