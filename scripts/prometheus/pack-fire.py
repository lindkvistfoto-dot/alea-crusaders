"""Pack the mesh exported by PROMETHEUS 34.3. Run from ALEA with its Kallkod path."""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np

source = Path(sys.argv[1]) / 'work'
spec = json.loads((source / 'form.json').read_text())
vertices = np.fromfile(source / 'form.bin', '<f4').reshape(-1,17)
faces = np.fromfile(source / 'faces.bin', '<u4').reshape(-1,3)
# Retain the facial morph indices, fingers and the 14 articulated locks.
# The additional filament geometry is represented by the plume pass.
indices, ranges = [], []
remap = np.full(len(vertices), -1, dtype=int)
for name, start, count, material in spec['ranges']:
    if name.endswith('.strand'):
        continue
    ids = np.arange(start,start+count)
    if name=='Column':
        row,col=np.divmod(np.arange(count),120)
        remap[ids]=len(indices)+row//2*60+col//2
        ids=ids[(row%2==0)&(col%2==0)]
    else:
        remap[ids]=len(indices)+np.arange(count)
    ranges.append([name,len(indices),len(ids),material])
    indices.extend(ids)
faces=remap[faces]
a,b,c=faces.T
faces=faces[(faces.min(1)>=0)&(a!=b)&(a!=c)&(b!=c)]
v=vertices[indices]
assert len(v)<65536 and len(spec['bones'])<256
spec.update(ranges=ranges,count=len(v),num=faces.size)
# Delta coding makes the long strips and uniformly spaced indices cheap.
meta=json.dumps(spec,separators=(',',':'),ensure_ascii=False).encode()
def quant(x,k,dtype):
    return np.rint(x*k).astype(dtype).tobytes()
def delta(x):
    return np.diff(x.astype('i4'),axis=0,prepend=0).astype('<i2').tobytes()
out=Path(sys.argv[2])
out.write_bytes(gzip.compress(b''.join([
    struct.pack('<II',0x34314658,len(meta)), meta,
    delta(np.rint(v[:,:3]*13500)),quant(v[:,3:6],125,'i1'),
    quant(np.clip(v[:,6:9],0,1),255,'u1'),quant(v[:,9:13],1,'u1'),
    quant(v[:,13:17],255,'u1'),delta(faces.reshape(-1))
]),compresslevel=9,mtime=0))
print(len(v),len(faces),len(spec['bones']),len(meta),out.stat().st_size)
