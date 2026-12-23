"""blender -t 2 -b --disable-autoexec Astrid_86.blend --python-exit-code 1 \
   --python extract-hair-motion.py -- hair-motion.npz"""
import bpy
import sys
import numpy as np

source={}
scene=bpy.context.scene
scene.frame_set(1)
for obj in scene.objects:
    if obj.type!='CURVES' or obj.hide_render:
        continue
    for modifier in obj.modifiers:
        if modifier.type!='NODES' or not modifier.node_group.name.startswith('82 '):
            continue
        tree=modifier.node_group
        transform=np.array([[.1,0,0],[0,0,.1],[0,-.1,0]]) @ np.array(obj.matrix_world)[:3,:3]
        tracks={}
        for node in tree.nodes:
            if node.type!='VECT_MATH' or node.operation!='SCALE':
                continue
            link=node.inputs['Scale'].links[0]
            key=link.from_node.inputs[0].links[0].from_node.inputs[0].default_value
            axis='XYZ'.index(link.from_socket.name)
            motion=tracks.setdefault(key,np.zeros((193,3,3),float))
            for channel in range(3):
                path=node.inputs[0].path_from_id('default_value')
                fc=tree.animation_data.action.fcurves.find(path,index=channel)
                assert fc
                motion[:,axis,channel]=[fc.evaluate(f) for f in range(1,194)]
        weights=[]
        for name,track in sorted(tracks.items()):
            arr=np.empty((len(obj.data.points),3),'f')
            obj.data.attributes[name].data.foreach_get('vector',arr.ravel())
            assert arr.min()>=0 and arr.max()<=1
            weights.append(arr)
            delta=(track-track[0]) @ transform.T
            if name in source:
                print(name,'difference',abs(source[name]-delta).max())
            source[name]=delta
            print(name,obj.name,abs(delta).max(),flush=True)
        weight=np.stack(weights,axis=1)
        source['weights_'+obj.name]=weight
        source['keys_'+obj.name]=np.array(sorted(tracks))
        print('ACTIVE',obj.name,np.unique(np.sum(np.max(weight,axis=2)>0,axis=1),return_counts=True),flush=True)
np.savez(sys.argv[sys.argv.index('--')+1],**source)
