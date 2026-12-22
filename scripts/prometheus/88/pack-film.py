"""Detailed Astrid from the original Astrid_86.blend.

Use the same Blender 4.3.2 extraction and color bake as 87, then run
OPENBLAS_NUM_THREADS=1 python pack-film.py motion86.npz color86.npz astrid-86-film.bin
with NumPy, scipy and fast-simplification 0.2.0. This is a separate CLI.
The game can share the A861 decoder, palette, timing and bracer correction.
"""
from pathlib import Path
import sys
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '87'))
import pack86

# Preserve more of the evaluated skin, eyelids, breastplate and leather.
# This works on the source geometry before reduction. Subdividing the
# already simplified Bas package would not restore the authored contours.
PORTRAIT = {
    0: 33200, 6: 6100, 33: 63200, 34: 600, 35: 600, 37: 2100, 38: 2100,
    43: 2420, 44: 2420, 58: 2500, 60: 2500, 67: 2800, 78: 2500, 80: 2500,
    87: 2800, 194: 2000, 249: 2800, 271: 2800, 296: 4900, 306: 11700,
    344: 4100, 345: 950, 346: 4100, 347: 950, 349: 550, 350: 300, 351: 980,
    352: 410, 353: 1200, 354: 800
}
# Sample finer locks from Blender's guides and retain short hair in silhouette.
# Each value gives number of locks, centreline samples and root radius in metres.
LOCKS = {
    'Benan': (163, 16, .0043), 'Vågor': (235, 19, .0043),
    'Flätor': (160, 30, .0039), 'Tinningar': (53, 14, .0022),
    '59 • Ansiktsslingor': (37, 16, .0014), 'Bakom örat': (28, 16, .0033),
    'Tinningfäste': (23, 12, .0023), '58 | Ljusa slingor': (24, 16, .0015),
    'Ögonbryn': (292, 5, .00052), 'Ögonfransar': (109, 5, .00029)
}

base_meshes, base_hair = pack86.meshes, pack86.hair


def portrait_meshes(src, baked):
    """Match normals across the two overlapping skins in guard space."""
    for kind, p, f, n, color, j, w in base_meshes(src, baked):
        if kind == 'skin' and j[:, 0].max() < 67:
            m = np.sum(src['motion'][0][j]*w[:, :, None, None], axis=1)
            body = np.einsum('ijk,ik->ij', m[:, :3, :3], p) + m[:, :3, 3]
            body_n = np.einsum('ijk,ik->ij', m[:, :3, :3], n)
            body_color = color
            neck = cKDTree(body)
        elif kind == 'skin':
            # Retain lip, brow and freckle pigments while softening isolated
            # one-sample bake noise under the portrait's moving lights.
            dist, idx = cKDTree(p).query(p, k=18)
            weights = np.exp(-(dist/.003)**2)
            weights /= weights.sum(axis=1, keepdims=True)
            local = np.einsum('ij,ijk->ik', weights, color[idx])
            color = (.74*local + .26*color)*[1.04, 1.095, 1.085]
            d, at = neck.query(p, k=6)
            mix = np.clip((1.484-p[:, 1])/.029, 0, 1)*np.clip((.025-d[:, 0])/.012, 0, 1)
            color += (body_color[at].mean(1)-color)*mix[:, None]
            n = pack86.unit(n + (pack86.unit(body_n[at].mean(1))-n)*mix[:, None])
        elif kind == 'eyes':
            # The film shader contributes its own blue sky and eye light.
            iris = np.clip((color[:, 2]-color[:, 0])/.055, 0, 1)
            color *= 1 - iris[:, None]*[.14, .39, .53]
        yield kind, p, f, n, color, j, w


def portrait_hair(src):
    """Filter subpixel kinks along each lock without changing its roots."""
    for name, part in zip(LOCKS, base_hair(src), strict=True):
        kind, p, f, n, color, j, w = part
        if not name.startswith('Ögon'):
            count, samples, _ = LOCKS[name]
            strands = p.reshape(count, samples, 3, 3)
            line = strands.mean(axis=2)
            delta = gaussian_filter1d(line, .72, axis=1, mode='nearest') - line
            delta[:, [0, -1]] = 0
            strands += delta[:, :, None]
            # Preserve the original blonde and the separate highlights
            # under the warmer reflection term of the 05 hair material.
            color *= [1.01, 1.14, 1.37] if 'Ljusa' not in name else [1.19, 1.33, 1.58]
        yield kind, p, f, n, color, j, w


if __name__ == '__main__':
    with np.load(sys.argv[1]) as source, np.load(sys.argv[2]) as colors:
        for key in source.files:
            if key.startswith('f'):
                i = int(key[1:].split('|')[0])
                # Keep small ornaments and the original seam paths readable.
                target = min(1810, max(72, round(len(source[key]) * .127)))
                pack86.BUDGET[i] = PORTRAIT.get(i, max(target, pack86.BUDGET.get(i, 0)))
        pack86.HAIR = LOCKS
        pack86.meshes = portrait_meshes
        pack86.hair = portrait_hair
        pack86.pack(source, colors, sys.argv[3])
