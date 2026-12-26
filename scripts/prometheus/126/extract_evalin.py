"""Evalin 07 (locked). Evaluate visible adventure gear, pigment and feather vanes in world space."""
import bpy
import hashlib
import json
from pathlib import Path
import sys
import numpy as np

out = Path(sys.argv[-1])
out.mkdir(parents=True, exist_ok=True)
with open(bpy.data.filepath, 'rb') as src:
    assert hashlib.file_digest(src, 'sha256').hexdigest() == '518276c3a3e19137fbe74fce1d3788a6b76030a3e122c595d371d260fbbf5aa2'
objects = list(bpy.data.objects)
materials = list(bpy.data.materials)
assert objects[267].name == 'Evalin • kranium'
dg = bpy.context.evaluated_depsgraph_get()

def read(items, key, width, dtype=np.float32):
    a = np.empty((len(items),width),dtype)
    items.foreach_get(key,a.ravel())
    return a

meta = {}
for i,o in enumerate(objects):
    if i == 29 or o.hide_render or not o.visible_get() or o.type not in ('MESH','CURVE'):
        continue
    obj=o.evaluated_get(dg)
    mat=np.array(obj.matrix_world)
    mesh=obj.to_mesh(preserve_all_data_layers=True,depsgraph=dg)
    mesh.calc_loop_triangles()
    if mesh.loop_triangles:
        p=read(mesh.vertices,'co',3) @ mat[:3,:3].T + mat[:3,3]
        n=read(mesh.vertices,'normal',3) @ np.linalg.inv(mat[:3,:3])
        f=read(mesh.loop_triangles,'vertices',3,np.int32)
        m=read(mesh.loop_triangles,'material_index',1,np.int32).ravel()
        material=materials.index(o.data.materials[0])
        assert not m.any()
        attrs={}
        if 'Pigment' in mesh.attributes:
            attrs['color']=read(mesh.attributes['Pigment'].data,'vector',3)
        elif mesh.color_attributes:
            attrs['color']=read(mesh.color_attributes[0].data,'color',4)[:,:3]
        meta[i]=(o.name,material,len(p),len(f))
        np.savez(out/f'{i}.npz',p=p.astype('f'),n=n.astype('f'),f=f,m=m,**attrs)
        print(i,material,len(p),len(f),o.name,flush=True)
    obj.to_mesh_clear()
(out/'objects.json').write_text(json.dumps(meta,indent=2))
# Sample procedural pigmentation where plain vertex colour isn't sufficient.
# The scene is discarded; no datablock is written back to the original.
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=1
scene.cycles.use_denoising=False
scene.render.bake.target='VERTEX_COLORS'
scene.render.bake.use_selected_to_active=False
for layer in bpy.data.collections:
    layer.hide_select=False
for obj in objects:
    obj.hide_select=False
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
for o in objects:
    o.hide_render=True
for i in [2,3,4,7,8,11,12,13,14,9,10,15,16,18,19,25,26,27,28,32,33,35,36,267,485,513,514,348,353,599,600]:
    o=objects[i]
    if o.type!='MESH': continue
    for m in o.modifiers:
        m.show_render=False
    mat=o.data.materials[0]
    tree=mat.node_tree
    output=next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL' and n.is_active_output)
    pigment=tree.nodes['Principled BSDF'].inputs['Base Color'].links[0].from_socket
    em=tree.nodes.new('ShaderNodeEmission')
    tree.links.new(pigment,em.inputs[0])
    tree.links.new(em.outputs[0],output.inputs[0])
    o.hide_render=False
    attr=o.data.color_attributes.new(name='Base126',type='FLOAT_COLOR',domain='POINT')
    o.data.color_attributes.active_color=attr
    bpy.context.view_layer.objects.active=o
    o.select_set(True)
    bpy.context.view_layer.update()
    print(i,o.name,o.select_get(),len(bpy.context.selected_objects),flush=True)
    bpy.ops.object.bake(type='EMIT')
    rgb=read(o.data.color_attributes['Base126'].data,'color',4)[:,:3]
    assert np.isfinite(rgb).all() and rgb.mean()>0
    np.save(out/f'baked{i}.npy',rgb)
    print('BAKED',i,len(rgb),rgb.mean(0),flush=True)
    o.select_set(False)
    o.hide_render=True
