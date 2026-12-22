"""Export every visible curve in Astrid_86.blend, keeping all control points.

blender -t 2 -b --disable-autoexec Astrid_86.blend --python-exit-code 1 \
  --python pack-hair.py -- hair-raw.npz
OPENBLAS_NUM_THREADS=1 python pack-hair.py motion86.npz hair-raw.npz hair/
motion86.npz is the output of 87/extract86.py. Blender units are decimetres.
"""
import gzip
import json
from pathlib import Path
import struct
import sys
import numpy as np


def extract(path):
    import bpy
    bpy.context.scene.frame_set(1)
    deps = bpy.context.evaluated_depsgraph_get()
    raw = {}
    for obj in bpy.context.scene.objects:
        if obj.type != 'CURVES' or obj.hide_render:
            continue
        data = obj.evaluated_get(deps).data
        prefix = obj.name + '|'
        raw[prefix+'matrix'] = np.array(obj.matrix_world)
        mat, = data.materials
        raw[prefix+'color'] = np.array(mat.diffuse_color[:3])
        for node in mat.node_tree.nodes:
            if node.type == 'VALTORGB':
                raw[prefix+'ramp'] = np.array([node.color_ramp.evaluate(i/255)[:3] for i in range(256)])
            if node.type == 'MIX_RGB' and node.blend_type == 'MIX':
                raw[prefix+'mix'] = np.array([s.default_value[:3] for s in node.inputs[1:3]])
            if node.type == 'MAP_RANGE':
                raw[prefix+'falloff'] = np.array([s.default_value for s in node.inputs[1:5]])
            if node.type == 'MATH' and node.operation == 'MULTIPLY_ADD':
                raw[prefix+'tint'] = np.array([s.default_value for s in node.inputs[1:3]])
        for a in data.attributes:
            if a.data_type == 'FLOAT':
                arr = np.empty(len(a.data), np.float32)
                a.data.foreach_get('value', arr)
            elif obj.name.startswith('Ö') and a.data_type == 'FLOAT_VECTOR':
                arr = np.empty((len(a.data), 3), np.float32)
                a.data.foreach_get('vector', arr.ravel())
            else:
                continue
            raw[prefix+a.name] = arr
    np.savez(path, **raw)


def colors(name, controls, offsets):
    # Blender samples the colour ramp once per curve. Use a fixed random stream
    # so opening the same room twice cannot change highlights on the braid.
    sizes = np.diff(offsets)
    rng = np.random.default_rng(86)
    pick = rng.random(len(sizes))[:, None]
    if 'ramp' in controls:
        rgb = controls['ramp'][np.rint(pick[:, 0]*255).astype('i')]
        factor, bias = controls['tint']
        rgb *= (factor * controls['59 · Linblond'] + bias)[:, None]
        start, end, dark, bright = controls['falloff']
        t = (np.arange(offsets[-1]) - np.repeat(offsets[:-1], sizes)) / np.repeat(sizes-1, sizes)
        depth = controls.get('63 • Tondjup', 1.)
        fade = depth * np.interp(t, [start, end], [dark, bright])
        return np.repeat(rgb, sizes, axis=0)*fade[:, None]
    if 'mix' in controls:
        a, b = controls['mix']
        return np.repeat(a + pick*(b-a), sizes, axis=0)
    return np.broadcast_to(controls['color'], (offsets[-1], 3))


def channels(a):
    # Byte planes keep small curvature changes next to one another in gzip.
    return a.copy(order='C').view('u1').reshape(len(a), -1).T.tobytes()


def pack(source, raw, target):
    root = Path(target)
    root.mkdir(exist_ok=True, parents=True)
    stats = dict(files=[], curves=0, samples=0, triangles=0, groups={})
    for key in source.files:
        if not key.startswith('strand_'):
            continue
        name = key[7:]
        fields = {k[len(name)+1:]: raw[k] for k in raw.files if k.startswith(name+'|')}
        offsets = source['offset_'+name]
        centers = source[key]
        sizes = np.diff(offsets)
        assert sizes.min() > 1 and sizes.max() <= 65535
        assert offsets[-1] == len(centers) == len(fields['radius'])
        colors8 = np.rint(np.clip(colors(name, fields, offsets), 0, 1)*255).astype('u1')
        # 10 nm radius resolution and 1 µm positions. No thinning, resampling
        # or rounding of point counts. Face guides share the original controls.
        radii = np.rint(fields['radius']*1e7)
        assert radii.min() >= 0 and radii.max() < 65536
        matrix = np.array([[.1,0,0],[0,0,.1],[0,-.1,0]]) @ fields['matrix'][:3,:3]
        keys = ('78 Koncentration', '79 Kraft', '79 Återhämtning', '80 Blinkning')
        shapes = [(i,fields[k] @ matrix.T) for i,k in enumerate(keys) if k in fields]
        mask = sum(1 << i for i,_ in shapes)
        kind = 1 if name == 'Ögonbryn' else 2 if name == 'Ögonfransar' else 0
        count = len(centers)
        stats['groups'][name] = [len(sizes), count]
        stats['curves'] += len(sizes)
        stats['samples'] += count
        stats['triangles'] += 2*(count-len(sizes))

        def chunk(lo, hi):
            a, b = offsets[lo], offsets[hi]
            # Split at curve boundaries only to keep HTTP payloads small.
            p = np.rint(centers[a:b].astype('d') * 1e6).astype('<i4')
            p[1:] -= p[:-1]
            p[1:] -= p[:-1]
            data = [struct.pack('<4sIIBBxx', b'H941', hi-lo, b-a, mask, kind),
                    sizes[lo:hi].astype('<u2').tobytes(), channels(p),
                    channels(radii[a:b].astype('<u2')), channels(colors8[a:b])]
            for _, delta in shapes:
                dp = np.rint(delta[a:b]*1e6)
                assert np.abs(dp).max() < 32768
                data.append(channels(dp.astype('<i2')))
            blob = gzip.compress(b''.join(data), compresslevel=5, mtime=0)
            if len(blob)>1390000:
                mid = (lo+hi)//2
                assert lo < mid < hi
                chunk(lo,mid)
                chunk(mid,hi)
                return
            filename = 'hair-%02d.bin' % len(stats['files'])
            (root/filename).write_bytes(blob)
            stats['files'].append(filename)
            print(filename, name, hi-lo, b-a, len(blob), flush=True)
        chunk(0, len(sizes))
    assert set(stats['groups']) == {k[:-7] for k in raw.files if k.endswith('|radius')}
    (root/'manifest.json').write_text(json.dumps(stats, ensure_ascii=False, indent=2)+'\n')
    print(stats)


if __name__ == '__main__':
    if '--' in sys.argv:
        extract(sys.argv[sys.argv.index('--')+1])
    else:
        with np.load(sys.argv[1]) as source, np.load(sys.argv[2]) as raw:
            pack(source, raw, sys.argv[3])
