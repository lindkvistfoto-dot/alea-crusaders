"""Export Astrid 86 with the final surface modifiers, corneas and boot lining.
Run Blender 4.3.2 headless: blender -b --disable-autoexec Astrid_86.blend
--python-exit-code 1 --python extract-max.py -- full.npz. No blend writes.
"""
import sys

import bpy
import numpy as np

out = {}
scene = bpy.context.scene
objects = list(scene.objects)
rigs = [next(o for o in objects if o.name.startswith(prefix)) for prefix in
        ('PROMETHEUS 2.1 | Astrid 71', '84   |   Benskenor och läder')]
assert scene.name.startswith('86 ') and scene.render.fps == 24 and len(objects) == 374
parts = (9, 37, 38, 348, 355, 356, 357, 358, 368)
assert 'Svärdsfäste' in objects[348].name and 'Klinga' in objects[349].name
labels = [b.name for r in rigs for b in r.pose.bones] + [objects[i].name for i in parts]
assert len(set(labels)) == len(labels) < 128
# Studio units are decimetres and the old portrait scene centres on eye level.
# World-to-arena basis, left +X, up +Y, forward +Z, in metres.
convert = np.array([[.1, 0, 0, 0], [0, 0, .1, 1.65], [0, -.1, 0, .04], [0, 0, 0, 1.]])
scene.frame_set(1)
rig = rigs[0]
ankles = [(convert @ np.array(rig.matrix_world) @ np.r_[b.head, 1])[:3]
          for b in (rig.pose.bones['LeftFoot'], rig.pose.bones['RightFoot'])]
convert[[0, 2], 3] -= np.mean(ankles, axis=0)[[0, 2]]
rest = {i: np.linalg.inv(convert @ np.array(objects[i].matrix_world)) for i in parts}
out['labels'] = labels


def point(mat, xyz):
    return xyz @ mat[:3, :3].T + mat[:3, 3]


def values(data, prop, width=3, dtype='f'):
    arr = np.empty((len(data), width), dtype=dtype)
    data.foreach_get(prop, arr.ravel())
    return arr


def albedo(mat):
    bs = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
    if not bs:
        return (*mat.diffuse_color[:3], mat.metallic, mat.roughness)
    ramp = next((n for n in mat.node_tree.nodes if n.type == 'VALTORGB'), None)
    inp = bs.inputs['Base Color']
    color = (ramp.color_ramp.evaluate(.51) if inp.is_linked and ramp else inp.default_value)
    return (*color[:3], bs.inputs['Metallic'].default_value, bs.inputs['Roughness'].default_value)


# Keep every render modifier except skinning, which runs on the GPU.
# Bake the shell, edge bevels and final Catmull-Clark levels in bind space.
for obj in objects:
    for m in obj.modifiers:
        m.show_viewport = m.show_render and m.type != 'ARMATURE'
        if m.type == 'SUBSURF':
            m.levels = m.render_levels
print('Render modifiers ready',flush=True)
scene.frame_set(1)
deps = bpy.context.evaluated_depsgraph_get()
for i, obj in enumerate(objects):
    if obj.hide_render or obj.type not in ('MESH', 'CURVE', 'CURVES') or i in (10, 373):
        continue
    e = obj.evaluated_get(deps)
    matrix = convert @ np.array(e.matrix_world)
    if i == 349:
        out['blade'] = point(matrix, values(e.data.vertices, 'co'))
    if obj.type == 'CURVES':
        out['strand_' + obj.name] = point(matrix, values(e.data.attributes['position'].data, 'vector')).astype('f')
        out['offset_' + obj.name] = values(e.data.curve_offset_data, 'value', 1, 'i').ravel()
        continue
    mesh = e.to_mesh()
    if not mesh or not len(mesh.loop_triangles):
        e.to_mesh_clear()
        continue
    p = point(matrix, values(mesh.vertices, 'co'))
    f = values(mesh.loop_triangles, 'vertices', 3, 'i')
    ids = values(mesh.loop_triangles, 'material_index', 1, 'i').ravel()
    j = np.zeros((len(p), 4), dtype='u1')
    w = np.zeros((len(p), 4), dtype='f')
    parent = objects.index(obj.parent)
    if parent == 8:
        names = {vg.index: labels.index(vg.name) for vg in obj.vertex_groups if vg.name in labels}
        for v in mesh.vertices:
            influences = sorted(((g.weight, names[g.group]) for g in v.groups if g.group in names), reverse=True)
            for k, (weight, bone) in enumerate(influences[:4]):
                w[v.index, k] = weight
                j[v.index, k] = bone
        w[w.sum(axis=1) < 1e-5, 0] = 1
        w /= w.sum(axis=1, keepdims=True)
    else:
        key = {41:37,42:38}.get(i, i if i in (37, 38) else parent)
        j[:, 0] = labels.index(objects[key].name)
        w[:, 0] = 1.
        if i == 33:
            anchor = obj.vertex_groups['79 • Halsfäste'].index
            j[:, 1] = labels.index(objects[355].name)
            for v in mesh.vertices:
                for g in v.groups:
                    if g.group == anchor:
                        w[v.index, 0:2] = 1. - g.weight, g.weight
    n = values(mesh.vertices,'normal') @ np.linalg.inv(matrix[:3,:3])
    out['n%d' % i] = (n / np.maximum(1e-10,np.linalg.norm(n,axis=1,keepdims=True))).astype('f')
    print(i,obj.name,len(f),flush=True)
    out['p%d' % i] = p.astype('f')
    out['j%d' % i] = j
    out['w%d' % i] = w
    for m in np.unique(ids):
        mat = mesh.materials[m]
        name = f'{i}|{obj.name}|{mat.name}'
        out['f' + name] = f[ids == m]
        out['m' + name] = albedo(mat)
    e.to_mesh_clear()
print('Geometry ready', labels, flush=True)
for o in objects:
    if o.type in ('CURVES', 'MESH', 'CURVE') and o not in [objects[37], objects[38]]:
        o.hide_viewport = True

palette = []
for fr in range(1, 194):
    scene.frame_set(fr)
    block = []
    for arm in rigs:
        a = convert @ np.array(arm.matrix_world)
        ai = np.linalg.inv(a)
        for bone in arm.pose.bones:
            skin = np.array(bone.matrix @ bone.bone.matrix_local.inverted())
            block.append(a @ skin @ ai)
    attachments = [convert @ np.array(objects[i].matrix_world) @ rest[i] for i in parts]
    palette.append(block + attachments)
    if fr in (1, 90, 99, 101, 102, 103, 104, 105, 109, 145):
        blade = point(attachments[parts.index(348)], out['blade'])
        tip = blade[np.argmax(np.linalg.norm(blade - blade.mean(axis=0), axis=1))]
        print('FRAME', fr, 'blade', np.round(blade.min(axis=0), 3), np.round(blade.max(axis=0), 3), 'tip', np.round(tip,3), flush=True)
out['motion'] = np.array(palette, 'f')
np.savez(sys.argv[sys.argv.index('--') + 1], **out)
print('Exported', out['motion'].shape)
