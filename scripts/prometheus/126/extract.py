"""Blender 4.3.2, Lyra_08.blend. Export in a disposable scene, never save it."""
import bpy
import numpy as np
from pathlib import Path
import sys
out = Path(sys.argv[-1])
out.mkdir(exist_ok=True)
scene = bpy.context.scene
objects = list(scene.objects)
assert objects[38].name == 'Lyra | Huvud och hals'
dg = bpy.context.evaluated_depsgraph_get()
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
scene.cycles.use_denoising = False
scene.render.bake.target = 'VERTEX_COLORS'
scene.render.bake.use_selected_to_active = False
bpy.ops.object.select_all(action='DESELECT')
for i,o in enumerate(objects):
    if i != 38:
        o.hide_render = True

def read(items, key, width, dtype=np.float32):
    a = np.empty((len(items),width),dtype)
    items.foreach_get(key,a.ravel())
    return a

def bake_face(o):
    mat = o.data.materials[0]
    tree = mat.node_tree
    output = next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL' and n.is_active_output)
    pigment = tree.nodes['Principled BSDF'].inputs['Base Color'].links[0].from_socket
    em = tree.nodes.new('ShaderNodeEmission')
    tree.links.new(pigment,em.inputs[0])
    tree.links.new(em.outputs[0],output.inputs[0])
    for m in o.modifiers:
        m.show_render=False
    attr=o.data.color_attributes.new(name='LyraBake',type='FLOAT_COLOR',domain='POINT')
    o.data.color_attributes.active_color=attr
    bpy.context.view_layer.objects.active=o
    o.select_set(True)
    bpy.ops.object.bake(type='EMIT')
    rgb=read(o.data.color_attributes['LyraBake'].data,'color',4)[:,:3]
    print('face',rgb.min(0),rgb.mean(0),rgb.max(0),flush=True)
    assert rgb.mean()>.01
    return rgb

colors=bake_face(objects[38])
np.save(out/'face.npy',colors)
for i in [38,39,40,45,46,76,77,78,79,81,82,83,84,85,86,87,88,90,91,92,93,41,42,47,51,52,*range(110,120)]:
    o=objects[i]
    matrix=np.array(o.matrix_world)
    def world(p):
        return p @ matrix[:3,:3].T + matrix[:3,3]
    if o.type=='CURVES':
        co=read(o.data.points,'position',3)
        np.savez(out/f'{i}.npz',p=world(co).astype('f'),offset=[c.first_point_index for c in o.data.curves]+[len(co)])
        continue
    for m in o.modifiers:
        if m.type in ('SOLIDIFY','SUBSURF'):
            m.show_viewport=False
    obj=o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh=obj.to_mesh()
    mesh.calc_loop_triangles()
    pos=world(read(mesh.vertices,'co',3))
    normal=read(mesh.vertices,'normal',3) @ np.linalg.inv(matrix[:3,:3])
    faces=read(mesh.loop_triangles,'vertices',3,np.int32)
    mat=read(mesh.loop_triangles,'material_index',1,np.int32).ravel()
    print(i,len(pos),len(faces),np.unique(mat),flush=True)
    np.savez(out/f'{i}.npz',p=pos,n=normal,f=faces,m=mat)
    obj.to_mesh_clear()
