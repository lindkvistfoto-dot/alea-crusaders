"""Blender 4.3.2, Astrid 77 only. Bake material nodes into the evaluated
mesh, retaining vertex order for the companion extract.py geometry.
Temporary objects exist in memory only. Do not save the modified scene.
"""
import sys

import bpy
import numpy as np

output = sys.argv[sys.argv.index('--') + 1]
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
scene.cycles.device = 'CPU'
scene.cycles.use_denoising = False
scene.cycles.seed = 42
scene.render.bake.target = 'VERTEX_COLORS'
scene.render.bake.use_clear = True
scene.render.bake.use_selected_to_active = False
deps = bpy.context.evaluated_depsgraph_get()
objects = list(scene.objects)

# Faces, body and large pieces of armor have unique painted/procedural detail.
# Small embellishments use the material's optical characteristics and mid-tone.
chosen = [22, 23, 24, 0, 265, 44, 46, 53, 64, 66, 73, 266, 115, 121]
out = {}
targets = []
for i in chosen:
    src = objects[i]
    print('BAKE', i, src.name, flush=True)
    obj = bpy.data.objects.new('Bake ' + src.name, bpy.data.meshes.new_from_object(
        src.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps))
    obj.matrix_world = src.matrix_world
    targets.append(obj)

for o in objects:
    o.hide_render = True
for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    graph = mat.node_tree
    bs = next((n for n in graph.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bs:
        continue
    base = bs.inputs['Base Color']
    color = base.default_value[:3]
    ramp = next((n for n in graph.nodes if n.type == 'VALTORGB'), None)
    if base.is_linked and ramp:
        color = ramp.color_ramp.evaluate(.51)[:3]
    out['mat|' + mat.name] = np.array([*color, bs.inputs['Metallic'].default_value,
                                        bs.inputs['Roughness'].default_value])
    if not any(mat.name in obj.data.materials for obj in targets):
        continue
    # Evaluate only intrinsic color, with no studio lighting or view transform.
    output_node = next(n for n in graph.nodes if n.type == 'OUTPUT_MATERIAL')
    emission = graph.nodes.new('ShaderNodeEmission')
    if base.is_linked:
        graph.links.new(base.links[0].from_socket, emission.inputs['Color'])
    else:
        emission.inputs['Color'].default_value = base.default_value
    graph.links.new(emission.outputs[0], output_node.inputs['Surface'])

bpy.ops.object.select_all(action='DESELECT')
for i, obj in zip(chosen, targets):
    scene.collection.objects.link(obj)
    mesh = obj.data
    attr = mesh.color_attributes.new(name='BaseBake', type='FLOAT_COLOR', domain='POINT')
    mesh.color_attributes.active_color = attr
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if 'FINISHED' not in bpy.ops.object.bake(type='EMIT'):
        raise RuntimeError(obj.name)
    rgba = np.empty((len(mesh.vertices), 4), dtype='f')
    mesh.color_attributes['BaseBake'].data.foreach_get('color', rgba.ravel())
    print('BAKED', i, obj.name, rgba.shape, np.mean(rgba, axis=0), flush=True)
    out['color' + str(i)] = rgba[:, :3].copy()
    obj.select_set(False)
    obj.hide_render = True

np.savez(output, **out)
