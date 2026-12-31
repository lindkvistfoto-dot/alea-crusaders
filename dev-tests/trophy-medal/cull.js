import {BufferAttribute, FrontSide, Vector3} from 'three';

// Static, individually owned relief geometry only. Keep steep facets visible
// even when the inscription is facing away from the viewer.
export function prepareRelief(mesh) {
  const geo = mesh.geometry;
  const {index, drawRange, groups} = geo;
  const full = () => {};
  if (!index || index.count < 3000 || drawRange.start || drawRange.count < index.count ||
      groups.length || mesh.material.side !== FrontSide || mesh.isSkinnedMesh ||
      mesh.isInstancedMesh || geo.morphAttributes.position) return full;

  const pos = geo.attributes.position;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const levels = 16, buckets = new Int8Array(index.count / 3);
  let radiusSq = 0, signedArea = 0;
  for (let i = 0; i < pos.count; i++) {
    radiusSq = Math.max(radiusSq, a.fromBufferAttribute(pos, i).lengthSq());
  }
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(pos, index.getX(i));
    b.fromBufferAttribute(pos, index.getX(i + 1)).sub(a);
    c.fromBufferAttribute(pos, index.getX(i + 2)).sub(a);
    b.cross(c);
    signedArea += b.z;
    // Use geometric winding, not the smoothed shading normals.
    buckets[i / 3] = Math.trunc(levels * b.normalize().z);
  }
  const sign = signedArea < 0 ? -1 : 1;
  const ends = new Uint32Array(levels + 1);
  for (let i = 0; i < buckets.length; i++) {
    buckets[i] = Math.max(0, sign * buckets[i]);
    ends[buckets[i]] += 3;
  }
  if (ends[0] > index.count * .9) return full;
  // Stable counting sort. After placement, ends[k] is the number of
  // indices needed when retaining all buckets up to and including k.
  let start = 0;
  for (let k = 0; k <= levels; k++) {
    const size = ends[k];
    ends[k] = start;
    start += size;
  }
  const sorted = new index.array.constructor(index.count);
  for (let i = 0; i < index.count; i += 3) {
    const k = buckets[i / 3];
    for (let j = 0; j < 3; j++) sorted[ends[k]++] = index.getX(i + j);
  }
  geo.setIndex(new BufferAttribute(sorted, 1));
  const radius = Math.sqrt(radiusSq), total = index.count;
  return function update(camera) {
    let count = total;
    if (camera.isPerspectiveCamera && mesh.material.side === FrontSide) {
      const eye = mesh.worldToLocal(a.copy(camera.position));
      const behind = -sign * eye.z;
      if (behind > radius) {
        const lateral = Math.hypot(eye.x, eye.y);
        // For every unit face normal and vertex in this suffix:
        // N·(eye − vertex) ≤ lateral √(1 − z²) − behind z + radius.
        // Leave a margin for float precision and keep all grazing faces.
        const margin = 1e-5 * (eye.length() + radius);
        for (let k = levels; k > 0; k--) {
          const z = k / levels;
          if (behind * z <= lateral * Math.sqrt(1 - z * z) + radius + margin) break;
          count = ends[k - 1];
        }
      }
    }
    geo.setDrawRange(0, count);
  };
}
