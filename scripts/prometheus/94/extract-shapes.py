"""Bake the 86 facial controls, sleeve, strap and seven moving shoulder pieces.

OPENBLAS_NUM_THREADS=1 blender -t 2 -b --disable-autoexec Astrid_86.blend \
  --python-exit-code 1 --python extract-shapes.py -- full.npz shapes.npz curves.json
Coordinates and vertex order are those of 94/extract-max.py. The source is not saved.
Also refresh the generated weight table in max-expression.js.
"""
from pathlib import Path
import json
import sys
import bpy
import numpy as np

source, output, curves = sys.argv[sys.argv.index('--') + 1:]
original = np.load(source)
scene = bpy.context.scene
objects = list(scene.objects)
assert scene.name.startswith('86 ') and len(objects) == 374
frames = range(1, 194)
pad = list(range(359, 366))
strap = [334, 339, 340, 341, 343]
face = {
    'focus': '78 • Koncentration',
    'eyes': '79.1 • Anspänning runt ögonen',
    'lips': '79.1 • Läppspänning',
    'breath': '79 • Utandning',
    'recovery': '79 • Återhämtning',
    'blink': '80 • Ögonlock',
}
controls = {'78 Koncentration': 'focus', '79 Kraft': 'eyes', '79 Käke': 'lips',
            '79 Andning': 'breath', '79 Återhämtning': 'recovery', '80 Blinkning': 'blink'}
tracks, shapes = {}, {}


def sample(fcurve):
    return np.array([fcurve.evaluate(f) for f in frames], dtype='d')


for c in objects[9].animation_data.action.fcurves:
    tracks[controls[c.data_path[2:-2]]] = sample(c)
assert set(tracks) == set(face)
convert = np.array([[.1, 0, 0], [0, 0, .1], [0, -.1, 0]])
scene.frame_set(1)
for obj in objects:
    for m in obj.modifiers:
        m.show_viewport = m.show_render and m.type != 'ARMATURE'
        if m.type == 'SUBSURF':
            m.levels = m.render_levels
scene.frame_set(1)
deps = bpy.context.evaluated_depsgraph_get()
indices = [0, 33, 35, 37, 38, 41, 42, *pad, *strap]
transform = {i: convert @ np.array(objects[i].evaluated_get(deps).matrix_world)[:3, :3] for i in indices}


def mesh(i):
    obj = objects[i].evaluated_get(deps)
    data = obj.to_mesh()
    p = np.empty((len(data.vertices), 3), 'f')
    data.vertices.foreach_get('co', p.ravel())
    obj.to_mesh_clear()
    return p


def movement(i):
    return (mesh(i) - rest[i]) @ transform[i].T


rest = {i: mesh(i) for i in indices}
for i, p in rest.items():
    expected = original['p' + str(i)]
    assert expected.shape == p.shape, (i, p.shape, expected.shape)
    residual = expected - p @ transform[i].T
    assert np.abs(residual - residual.mean(axis=0)).max() < 1e-6, i
keys = {i: objects[i].data.shape_keys for i in indices if i != 35}
for i, k in keys.items():
    anim = k.animation_data
    if anim.action:
        values = sample(anim.action.fcurves[0])
        if i == 0:
            tracks['sleeve'] = values
        if i in (37, 38):
            assert np.array_equal(tracks.setdefault('gaze', 1 - values), 1 - values)
        if i in pad:
            assert np.allclose(values, np.arange(193) * 10)
        if i in strap:
            assert np.array_equal(tracks.setdefault('strap', values), values)
        anim.action = None
    for d in anim.drivers:
        if any(s in d.data_path for s in [*face.values(), '78 • Fixering', '59 • Blick mot kameran']):
            d.mute = True
deps.update()


def delta(i, name, keyname, target):
    block = keys[i].key_blocks[keyname]
    start = block.value
    block.value = target
    deps.update()
    shape = movement(i)
    print(i, name, 'start', start, 'peak mm', np.abs(shape).max() * 1000, flush=True)
    assert np.any(shape), (i, name)
    shapes[f'{i}|{name}'] = shape.astype('f')
    block.value = start
    deps.update()


for name, key in face.items():
    delta(33, name, key, 1)
for i in [37, 38, 41, 42]:
    delta(i, 'focus', '78 • Fixering', 1)
    assert keys[i].key_blocks[1].value == 1
    delta(i, 'gaze', '59 • Blick mot kameran', 0)
delta(0, 'sleeve', '79 • Tryck under höger ärm', 1)
driver = objects[35].animation_data.drivers[0]
assert driver.driver.expression == '-.065*a'
assert driver.driver.variables[0].targets[0].data_path == '["79 Andning"]'
jaw = np.zeros(3)
jaw[driver.array_index] = -.065
shapes['35|breath'] = np.broadcast_to(
    convert @ np.array(objects[35].parent.matrix_world @ objects[35].matrix_parent_inverse)[:3, :3] @ jaw,
    rest[35].shape).astype('f')

# Absolute shape keys and bevelled splines are evaluated before compression.
# Work in the reference frame. The parent transform is in the rig already.
pieces = pad + strap
sampled = {}
for fr in frames:
    for i in pad:
        keys[i].eval_time = (fr - 1) * 10
    for i in strap:
        keys[i].key_blocks[1].value = tracks['strap'][fr-1]
    deps.update()
    for i in pieces:
        sampled.setdefault(i, []).append(movement(i))
    if fr % 40 == 1:
        print('padding', fr, flush=True)
del tracks['strap']
for i in pieces:
    sampled[i] = np.array(sampled[i])
    assert np.abs(sampled[i][0]).max() < 1e-6, i
    assert np.abs(sampled[i][-1]).max() < 1e-6, i


def encode(ids, name):
    """Retain every source frame and solve for a common temporal basis.
    Add components until the largest 3D vertex error is below ten micrometres.
    """
    data = np.concatenate([sampled[i] for i in ids], axis=1)
    mat = data.reshape(len(frames), -1)
    _, vectors = np.linalg.eigh(mat @ mat.T)
    residual = data.copy()
    for rank, weight in enumerate(vectors.T[::-1], 1):
        block = weight @ mat
        scale = np.abs(weight).max()
        basis = (block.reshape(-1, 3) * scale).astype('f')
        weight = (weight / scale).astype('f')
        # Fix the sign ambiguity between BLAS implementations.
        if weight[np.argmax(np.abs(weight))] < 0:
            basis *= -1
            weight *= -1
        weight[[0, -1]] = 0
        key = name + str(rank - 1)
        tracks[key] = weight
        at = 0
        for i in ids:
            end = at + len(rest[i])
            shapes[f'{i}|{key}'] = basis[at:end]
            at = end
        residual -= weight[:, None, None] * basis
        peak = np.sqrt(np.einsum('ijk,ijk->ij', residual, residual).max())
        if peak < 1e-5:
            print(name, rank, 'components, peak error (micrometres)', peak * 1e6, flush=True)
            return
    raise ValueError(f'Could not encode {name}')


encode(pad, 'pad')
encode(strap, 'strap')
np.savez(output, **shapes)
with open(curves, 'w') as stream:
    json.dump({name: values.tolist() for name, values in tracks.items()}, stream)

# Keep the sampled weights and the geometry from the same run. The signed
# basis of a different shoulder export need not be numerically identical.
marker = 'const curves={'
module = Path(__file__).resolve().parents[3] / 'features/map/prometheus/max-expression.js'
header, separator, old_table = module.read_text().partition(marker)
assert separator and 'const names=Object.keys(curves);' in old_table
lines = [header + marker]
for name, values in tracks.items():
    # 9 significant figures round-trip all float32 samples.
    numbers = [format(float(np.float32(v)), '.9g') if v else '0' for v in values]
    lines.append('  ' + name + ':[')
    for i in range(0, len(numbers), 12):
        lines.append('    ' + ','.join(numbers[i:i+12]) + ',')
    lines.append('  ],')
lines.extend(['};', 'const names=Object.keys(curves);', ''])
module.write_text('\n'.join(lines))
