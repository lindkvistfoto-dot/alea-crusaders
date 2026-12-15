"""Pack the generated PROMETHEUS 04 geometry and poses. Offline authoring only."""
import gzip
import struct
import sys
from pathlib import Path

import numpy as np


def pack(src):
    with np.load(src / 'data/mesh.npz') as mesh:
        vertices = mesh['v']
        faces = mesh['f'].reshape(-1, 3)
    parts = vertices[faces, 10].astype(int)
    assert (parts == parts[:, :1]).all() and len(vertices) < 65536
    # Slot 45 formerly held the coin. The map already has its own artwork.
    keep = parts[:, 0] != 45
    joints = parts[keep, 0]
    sorted_faces = faces[keep][np.argsort(joints, kind='stable')]
    used, indices = np.unique(sorted_faces, return_inverse=True)
    v = vertices[used]
    runs = np.bincount(joints) * 3
    assert len(runs) == 58 and abs(v[:, :3]).max() < 2.4
    a = np.zeros((len(v), 14), 'u1')
    a[:, :6] = np.round(v[:, :3] * 13000).astype('<i2').view('u1')
    a[:, 6:9] = np.round(v[:, 3:6] * 127).astype('i1').view('u1')
    a[:, 10:] = np.round(np.minimum(255, v[:, 6:10] * [255, 255, 255, 128]))
    moves = gzip.decompress((src / 'build/moves.gz').read_bytes())
    assert len(moves) == 4 * 129 * 58 * 16
    data = (struct.pack('<2I', 0x0504, len(v)) + runs.astype('<u4').tobytes()
            + a.tobytes() + indices.astype('<u2').tobytes() + moves)
    return gzip.compress(data, compresslevel=9, mtime=0)


if __name__ == '__main__':
    dest = Path(__file__).resolve().parents[1] / 'features/map/prometheus/astrid-05.bin'
    dest.write_bytes(pack(Path(sys.argv[1])))
    print(dest, dest.stat().st_size)
