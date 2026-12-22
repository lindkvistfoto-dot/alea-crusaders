"""python pack-hair-motion.py hair-motion.npz hair/
Adds each P82 control packet before its matching curve packet in the manifest.
"""
import gzip
import json
from pathlib import Path
import struct
import sys
import numpy as np


def pack(src,path):
    manifest = path/'manifest.json'
    stats = json.loads(manifest.read_text())
    files = []
    groups = iter(stats['groups'].items())
    end = 0
    for name in stats['files']:
        if name.startswith('sway-'):
            continue
        if not end:
            group, (_,end) = next(groups)
            start = 0
            animated = 'weights_'+group in src.files
            if animated:
                w = src['weights_'+group]
                tracks = np.stack([src[k] for k in src['keys_'+group]],axis=1)
                assert w.shape[0] == end and tracks.shape == (193,w.shape[1],3,3)
        packet = gzip.decompress((path/name).read_bytes())
        count = struct.unpack_from('<I',packet,8)[0]
        if animated:
            part = w[start:start+count]
            assert np.max(np.sum(np.max(part,axis=2)>0,axis=1)) <= 1
            q = np.empty((count,4),'<u2')
            q[:,:3] = np.rint(part.max(axis=1)*65535)
            q[:,3] = np.argmax(part.max(axis=2),axis=1)
            raw = struct.pack('<4sII',b'MT94',count,tracks.shape[1])
            raw += tracks.astype('<f4').tobytes()
            raw += q.view('u1').T.tobytes()
            blob = gzip.compress(raw,compresslevel=5,mtime=0)
            assert len(blob)<1390000
            side = 'sway-'+name[5:]
            print(side,group,len(blob))
            (path/side).write_bytes(blob)
            files.append(side)
        files.append(name)
        start += count
        end -= count
        assert end >= 0
    assert not end and next(groups,None) is None
    stats['files']=files
    manifest.write_text(json.dumps(stats,ensure_ascii=False,indent=2)+'\n')


with np.load(sys.argv[1]) as source:
    pack(source,Path(sys.argv[2]))
