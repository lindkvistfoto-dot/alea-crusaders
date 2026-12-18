"""Pack the 36.2 bind mesh only. Run after src/model.py in the 36.2 Kallkod directory.
python3 pack-gravgast-39.py path/to/work path/to/gravgast-39.bin
"""
import gzip
import json
from pathlib import Path
import struct
import sys
import numpy as np

work=Path(sys.argv[1])
spec=json.loads((work/'form.json').read_text())
vertices=np.fromfile(work/'form.bin','<f4').reshape(-1,17)[:spec['cut']]
faces=np.fromfile(work/'faces.bin','<u4').reshape(-1,3)[:spec['tri']]
assert faces.max()<len(vertices) and len(spec['bones'])==144
# Preserve the original tips for the procedural finger-ground solver.
tips={}
for i,b in enumerate(spec['bones']):
    if b['key'].startswith('D') and b['key'][2]=='2':
        xyz=vertices[vertices[:,9]==i,:3]
        tips[b['key']]=xyz[xyz[:,2].argmin()].tolist()
meta=json.dumps(dict(bones=spec['bones'],chains=spec['chains'],tips=tips),
                separators=(',',':'),ensure_ascii=False).encode()
out=bytearray(struct.pack('<II',0x3902,len(meta))+meta)
# Weld only within a material and a joint pair. Keep the silhouette of
# the skull, hands and tiny eyes, and the holes in the individual links.
for density in [15,29,60]:
    scale=np.array([1.24,2.1,1.08,3,.94,1.24,.72,1.65,1.08])[vertices[:,6].astype(int)]
    cells=np.rint(vertices[:,:3]*scale[:,None]*density)
    # Keep the lock that defines the approved 3.25 m rest height intact.
    crown=next(i for i,b in enumerate(spec['bones']) if b['key']=='lock4.R')
    pin=np.where(vertices[:,9]==crown,np.arange(1,len(vertices)+1),0)
    keys=np.column_stack([vertices[:,[6,9,10]],cells,pin]).astype(int)
    _,idx,remap=np.unique(keys,axis=0,return_index=True,return_inverse=True)
    remap=remap.ravel()
    f=remap[faces]
    f=f[(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,2]!=f[:,0])]
    f=f[np.sort(np.unique(np.sort(f,axis=1),axis=0,return_index=True)[1])]
    keep,f=np.unique(f,return_inverse=True)
    f=f.reshape(-1,3).astype('<u2')
    counts=np.bincount(remap)
    v=np.column_stack([np.bincount(remap,weights=a)/counts for a in vertices.T])[keep]
    assert len(v)<65536
    v[:,3:6]/=np.maximum(.00001,np.linalg.norm(v[:,3:6],axis=1)[:,None])
    out.extend(struct.pack('<II',len(v),len(f)*3))
    out.extend(np.rint(v[:,:3]*12000).astype('<i2').T.tobytes())
    out.extend(np.rint(v[:,3:6]*127).astype('i1').T.tobytes())
    out.extend(np.rint(v[:,[6,7,8,9,10,13]]*[1,255,255,1,1,255]).astype('u1').T.tobytes())
    # Neighbouring indices tend to be close in the sorted vertex table.
    out.extend(np.diff(f.ravel(),prepend=0).astype('<u2').tobytes())
    print(density,len(v),len(f),len(gzip.compress(out,5)))
Path(sys.argv[2]).write_bytes(gzip.compress(out,9,mtime=0))
