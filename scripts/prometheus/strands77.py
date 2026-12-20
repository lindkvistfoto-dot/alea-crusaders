"""Read the actual curve boundaries and facial hair from the 77 master."""
import sys

import bpy
import numpy as np

output = sys.argv[sys.argv.index('--') + 1]
deps = bpy.context.evaluated_depsgraph_get()
out = {}
for obj in bpy.context.scene.objects:
    if obj.type != 'CURVES':
        continue
    e = obj.evaluated_get(deps)
    matrix = np.array(e.matrix_world)
    offsets = np.empty(len(e.data.curve_offset_data), dtype='i')
    e.data.curve_offset_data.foreach_get('value', offsets)
    attr = e.data.attributes['position'].data
    xyz = np.empty(len(attr) * 3, 'f')
    attr.foreach_get('vector', xyz)
    out[obj.name] = (xyz.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]).astype('f')
    out[obj.name + '_offset'] = offsets
np.savez(output, **out)
