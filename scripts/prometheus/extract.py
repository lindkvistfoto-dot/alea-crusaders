"""Blender 4.3: export evaluated geometry without writing to the source scene."""
import bpy, sys, numpy as np
out=sys.argv[sys.argv.index('--')+1]
deps=bpy.context.evaluated_depsgraph_get()
data={}
for i,o in enumerate(bpy.context.scene.objects):
    if o.type=='CURVES' and o.name in {'Benan','Vågor','Flätor','Tinningar'}:
        e=o.evaluated_get(deps)
        a=np.array(e.matrix_world)
        attr=e.data.attributes['position'].data
        xyz=np.empty(3*len(attr),'f')
        attr.foreach_get('vector',xyz)
        data['hair|'+o.name]=(xyz.reshape(-1,3)@a[:3,:3].T+a[:3,3]).astype('f')
        continue
    if o.type not in {'MESH','CURVE','SURFACE','FONT'} or o.hide_render or not o.visible_camera or all(c.hide_render for c in o.users_collection) or 'Rundfond' in o.name:
        continue
    e=o.evaluated_get(deps)
    m=e.to_mesh()
    if not m or not m.polygons:
        e.to_mesh_clear()
        continue
    m.calc_loop_triangles()
    v=np.empty(3*len(m.vertices),'f')
    f=np.empty(3*len(m.loop_triangles),'i')
    m.vertices.foreach_get('co',v)
    m.loop_triangles.foreach_get('vertices',f)
    a=np.array(e.matrix_world)
    p=v.reshape(-1,3)@a[:3,:3].T+a[:3,3]
    name=str(i)+'|'+o.name+'|'+(o.active_material.name if o.active_material else '')
    print(name,len(f)//3,p.mean(0).round(2))
    data[name]=p.astype('f')
    data['f'+str(i)]=f.reshape(-1,3)
    e.to_mesh_clear()
np.savez(out,**data)
