"""Pack the high detail Astrid 77 body. Use Blender 4.3.2 and the locked 77 master.

The final Python step uses numpy 2.3.5, scipy 1.17.0, fast_simplification
0.2.0 and OPENBLAS_NUM_THREADS=1. Keep intermediate files outside the app.

blender -b Astrid_77.blend --python-exit-code 1 --python extract.py -- geometry.npz
blender -b Astrid_77.blend --python-exit-code 1 --python bake77.py -- surfaces.npz
blender -b Astrid_77.blend --python-exit-code 1 --python strands77.py -- strands.npz
python detail77.py geometry.npz surfaces.npz strands.npz astrid-77-detail.bin
"""
import gzip
import struct
import sys

import fast_simplification as fs
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

from astrid_bind import bind, frames

HAIR, SKIN, EYE, METAL, LEATHER, CLOTH, FUR = range(1, 8)
# Keep detail on exposed skin and pieces defining the silhouette.
BUDGET = {0: 16000, 6: 4300, 22: 38000, 23: 3600, 24: 3600, 29: 950, 30: 950,
          44: 1300, 46: 1300, 53: 1600, 64: 1300, 66: 1300, 73: 1600,
          115: 1700, 121: 1100, 147: 620, 170: 980, 185: 980,
          200: 1050, 208: 980, 221: 1700, 222: 1050, 230: 980, 243: 1700,
          264: 1700, 265: 4900, 266: 980, 267: 1050}
# Number of sampled strands, points per strand, root radius in studio units.
GROOM = {'Benan': (158, 15, .043), 'Vågor': (222, 19, .044),
         'Flätor': (150, 25, .040), 'Tinningar': (44, 13, .021),
         '59 • Ansiktsslingor': (28, 17, .013), 'Bakom örat': (20, 13, .038),
         'Ögonbryn': (115, 5, .005), 'Ögonfransar': (77, 5, .003)}


def unit(a):
    return a / np.maximum(1e-10, np.linalg.norm(a, axis=-1, keepdims=True))


def normals(p, f):
    a, b, c = p[f].transpose(1, 0, 2)
    cross = np.cross(b - a, c - a)
    n = np.zeros_like(p)
    for i in f.T:
        np.add.at(n, i, cross)
    return unit(n)


def hair(strands):
    rng = np.random.default_rng(77)
    for name, (count, samples, radius) in GROOM.items():
        offset = strands[name + '_offset']
        select = rng.choice(len(offset) - 1, count, replace=False)
        t = np.linspace(0, 1, samples)
        j = offset[select, None] + t * (np.diff(offset)[select, None] - 1)
        path = strands[name][np.rint(j).astype(int)].astype(float)
        # Triangular tapered locks swept along the original guide curves.
        direction = unit(np.gradient(path, axis=1))
        first = unit(np.cross(direction, [1, .2, .15]))
        second = np.cross(direction, first)
        omega = np.arange(3)[:, None] * (2 * np.pi / 3)
        n = first[:, :, None] * np.cos(omega) + second[:, :, None] * np.sin(omega)
        p = path[:, :, None] + radius * (1 - .93 * t**3)[None, :, None, None] * n
        a = np.arange(count * samples * 3).reshape(count, samples, 3)[:, :-1].ravel()
        b = a // 3 * 3 + (a + 1) % 3
        f = np.vstack([np.c_[a, b, b+3], np.c_[a, b+3, a+3]])
        # Stable variation between locks and along the root-to-tip gradient.
        rgb = [.053, .020, .010] if name.startswith('Ögon') else [.75, .469, .199]
        hue = rng.uniform(.53, 1.24, (count, 1, 1))
        albedo = rgb * hue * (.53 + .63 * np.sqrt(t))[None, :, None]
        yield ('hair|' + name, p.reshape(-1, 3), f, n.reshape(-1, 3),
               np.repeat(albedo.reshape(-1, 3), 3, axis=0), 0, HAIR, .4)


def meshes(geo, surfaces):
    for name in geo.files:
        if name.startswith(('hair|', 'f')):
            continue
        i = int(name.split('|')[0])
        if i in (27, 28):
            # The transparent corneal highlight is rendered by the eye shader.
            continue
        source, faces = geo[name].astype(float), geo['f' + str(i)]
        if i == 0:
            # Use the duel's hands so each hand stays locked onto its weapon.
            keep = ~np.all((abs(source[faces, 0]) > 3.32) & (source[faces, 2] < -6.95), axis=1)
            faces = faces[keep]
        target = BUDGET.get(i, min(1550, max(64, round(len(faces) * .043))))
        if len(faces) > target:
            p, f = fs.simplify(source, faces.astype('i'), target_count=target)
        else:
            p, f = source, faces
        if not len(f):
            continue
        # Some trim consists of hundreds of separate beads. Merge only very
        # close points on tiny islands if edge collapse couldn't reduce them.
        if len(f) > target * 2:
            _, ids, inv = np.unique(np.rint(p * 23), axis=0, return_index=True, return_inverse=True)
            p, f = p[ids], inv[f]
            f = f[np.all(np.diff(np.sort(f, axis=1), axis=1) > 0, axis=1)]
        if not len(f):
            continue
        # Edge collapse on tiny closed studs can leave coincident triangles
        # of opposite winding. Deduplicate them before averaging normals.
        _, keep = np.unique(np.sort(f, axis=1), axis=0, return_index=True)
        f = f[np.sort(keep)]
        a, b, c = p[f].transpose(1, 0, 2)
        f = f[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-10]
        if not len(f):
            continue
        ids, new_faces = np.unique(f, return_inverse=True)
        p, f = p[ids], new_faces.reshape(-1, 3)
        n = normals(p, f)
        # Object and material names may both contain the export separator.
        key, = [x for x in surfaces.files if x.startswith('mat|') and name.endswith('|' + x[4:])]
        values = surfaces[key]
        metal, rough = values[3:]
        if i in (23, 24):
            surface, rough = EYE, .18
        elif i in (0, 22):
            surface = SKIN
        elif i in (29, 30):
            surface = HAIR
        elif metal > .4:
            surface = METAL
        elif 'Indigo' in key or 'lin' in key:
            surface = CLOTH
        elif 'Fårskinn' in key:
            surface = FUR
        else:
            surface = LEATHER
        rgb = np.broadcast_to([.53, .39, .255] if surface == FUR else values[:3], p.shape)
        name_color = 'color' + str(i)
        if name_color in surfaces:
            color = surfaces[name_color]
            if color.shape != source.shape or not np.isfinite(color).all() or color.max() < .001:
                raise ValueError(f'Invalid Cycles bake for {name}')
            # Transfer normals and baked colors from the original evaluated
            # high-poly surface. Inverse-distance interpolation keeps eye
            # boundaries sharp and avoids sampling only one pore on the skin.
            dist, near = cKDTree(source).query(p, k=3)
            weight = 1 / np.maximum(dist, .00001)
            weight /= weight.sum(axis=1, keepdims=True)
            rgb = np.einsum('ij,ijk->ik', weight, color[near])
            n = unit(np.einsum('ij,ijk->ik', weight, normals(source, faces)[near]) + .25*n)
        yield name, p, f, n, rgb, metal, surface, rough


def occlusion(points, normals):
    """Approximate short-range ambient occlusion in the original fitting pose."""
    low = points.min(axis=0) - 1
    cells = (points - low) * 12
    grid = np.zeros(13 + np.ceil(cells.max(axis=0)).astype(int), dtype='f')
    grid[tuple(np.rint(cells).astype(int).T)] = 1
    density = gaussian_filter(grid, 1.8)
    x = map_coordinates(density, (cells + 2.4 * normals).T, order=1)
    return np.clip(1.07 - .94 * x, .76, 1)


def pack(items):
    """PSK2 interleaved vertices for duel-model.js, all numbers little endian.

    Two local xyz anchors and rest xyz are signed 16-bit fixed point /8192.
    Rest axes face +Y, Z up, zero at eye level. Byte 31 is reserved (zero).
    """
    packed, indices = [], []
    offset = 0
    positions, vectors = [], []
    for name, p, f, n, color, metal, surface, rough in items:
        positions.append(p.copy())
        vectors.append(n)
        a, b, j, k, w = bind(p.copy(), name, detail=True)
        v = np.zeros((len(p), 32), 'u1')
        for start, pts in [(0, a), (6, b), (24, p * [-.103, -.103, .103])]:
            assert np.all(np.abs(pts) < 3.99), name
            v[:, start:start+6] = np.rint(pts * 8192).astype('<i2').view('u1')
        assert np.min([j, k]) >= 0 and np.max([j, k]) < 40
        v[:, 12], v[:, 13] = j, k
        v[:, 14] = np.rint(w * 255)
        rgb = np.clip(color, 0, 1)
        srgb = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * rgb**(1/2.4) - .055)
        v[:, 15:18] = np.rint(srgb * 255)
        v[:, 18] = round(metal * 255)
        # A rare zero-length normal on a thin island gets a vertical fallback.
        short = np.linalg.norm(n, axis=1) < .1
        n[short] = [0, 0, 1]
        # Bind the normal to the dominant joint's orthonormal basis. The
        # motion matrices encode axial stretch separately from orientation.
        local = n * [-1, -1, 1]
        dominant = np.where(v[:, 14] < 128, j, k)
        for bone, _, axes, _ in frames():
            local[dominant == bone] = local[dominant == bone] @ axes
        v[:, 19:22] = np.rint(local * 127).astype('i1').view('u1')
        v[:, 22] = surface
        v[:, 23] = round(rough * 255)
        packed.append(v)
        assert f.min() >= 0 and f.max() < len(p)
        indices.append(f + offset)
        offset += len(p)
    vertices = np.concatenate(packed)
    vertices[:, 30] = np.rint(255 * occlusion(np.concatenate(positions), np.concatenate(vectors)))
    faces = np.concatenate(indices).astype('<u4')
    print(len(vertices), 'vertices,', len(faces), 'triangles')
    print('triangles per surface', np.bincount(vertices[faces[:, 0], 22]))
    header = struct.pack('<4sIII', b'PSK2', 77, offset, faces.size)
    return gzip.compress(header + vertices.tobytes() + faces.tobytes(), mtime=0)


if __name__ == '__main__':
    geo, surfaces, strands, output = sys.argv[1:]
    items = list(meshes(np.load(geo), np.load(surfaces)))
    items.extend(hair(np.load(strands)))
    asset = pack(items)
    print(output, len(asset), 'bytes')
    with open(output, 'wb') as file:
        file.write(asset)
