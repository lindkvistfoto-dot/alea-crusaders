"""Rebind the original miniature shells to the animated PROMETHEUS 05 skeleton."""
import numpy as np, struct, gzip, json, sys
from pathlib import Path
src=Path(sys.argv[1])
raw=np.load(src/'data/mesh.npz')
original=raw['v']; triangles=raw['f'].reshape(-1,3)
geometry=json.loads(Path(sys.argv[2]).read_text())
vertices=[]; faces=[];count=0

def add(v,f):
 global count
 vertices.append(v);faces.append(f+count);count+=len(v)

def mount(key,joint,axis='body',offset=(0,0,0),scale=(1,1,1),metal=.2,tint=(1,1,1),tilt=0):
 g=geometry[key]
 p,n,c=[np.array(g[k]).reshape(-1,3) for k in ('v','n','c')]
 if axis=='body':
  R=np.array([[0,1,0],[-1,0,0],[0,0,1]])
 elif axis=='prop':
  R=np.array([[0,0,1],[1,0,0],[0,1,0]])
 else:R=np.eye(3)
 if tilt:
  a=np.cos(tilt);b=np.sin(tilt)
  R=R@np.array([[a,0,b],[0,1,0],[-b,0,a]])
 p=(p@R)*scale+offset;n=(n@R)/scale;n/=np.maximum(1e-8,np.linalg.norm(n,axis=1)[:,None])
 c=np.clip(c*tint,0,1)
 gloss=np.where((c[:,0]>c[:,2]*1.4)&(c[:,1]<.37),.19,metal)
 if key in ['Sc0','xc0']:gloss[:]=.13
 add(np.column_stack([p,n,c,gloss,np.full(len(p),joint)]),np.array(g['f']).reshape(-1,3))

# Keep the entire animation, gauntlets, plaits and moving limbs from 05.
skip=[5,28,33,34,39,42,43,44,45]
f=triangles[~np.isin(original[triangles[:,0],10],skip)]
used,idx=np.unique(f,return_inverse=True)
body=original[used].copy()
# The two new pauldrons cover an earlier set of studs on the ribcage.
add(body,idx.reshape(-1,3))
mount('xc0',5,offset=(0,0,.005),scale=(1.03,1.03,1.04))
mount('Sc0',5,offset=(0,-.139,.04),scale=(1.04,1.21,.86),tint=(.90,.83,.76))
for joint,side in [(33,1),(39,-1)]:
 mount('wc0',joint,offset=(.013*side,0,0),tilt=-side*.22,metal=.6)
mount('gc0',34,'disc',scale=(.98,.98,1),metal=.58)
mount('bc0',28,'prop',scale=(.91,.96,.93),metal=.83)
mount('xc1',42,offset=(0,0,-.019),scale=(.99,.99,1))
for side in [-1,1]:
 mount('wc1',41,offset=(side*.225,0,.009),tilt=-side*.32,metal=.46,scale=(.94,.97,.99))
mount('gc1',44,'disc',scale=(.99,.99,1),metal=.63,tint=(.85,.76,.80))
mount('bc1',45,'prop',scale=(.94,.94,.92),metal=.71)
v=np.vstack(vertices);f=np.vstack(faces)
# Weld UV seams and pole duplicates without blending across material boundaries.
def weld(v,f,steps):
 grid=np.rint(v*steps).astype('<i4')
 _,ids,back=np.unique(grid,axis=0,return_index=True,return_inverse=True)
 faces=back.reshape(-1)[f]
 pick=(faces[:,0]!=faces[:,1])&(faces[:,1]!=faces[:,2])&(faces[:,2]!=faces[:,0])
 chosen=ids[faces[pick]]
 used,indices=np.unique(chosen,return_inverse=True)
 return v[used],indices.reshape(-1,3)
def sorted_mesh(v,f):
 j=v[f[:,0],10].astype(int)
 f=f[np.argsort(j,kind='stable')]
 counts=np.bincount(j,minlength=58)*3
 return v,f,counts
v,f=weld(v,f,[13000]*3+[127]*3+[255]*3+[128,1])
print('max geometry',len(v),len(f))
v,f,counts=sorted_mesh(v,f)
def make(v,f,counts):
 assert len(v)<65536 and abs(v[:,:3]).max()<2.4
 a=np.zeros((len(v),14),'u1')
 a[:,:6]=np.round(v[:,:3]*13000).astype('<i2').view('u1')
 a[:,6:9]=np.round(v[:,3:6]*127).astype('i1').view('u1')
 a[:,9]=v[:,10]
 a[:,10:]=np.round(np.minimum(255,v[:,6:10]*[255,255,255,128]))
 return counts.astype('<u4').tobytes()+a.tobytes()+f.astype('<u2').tobytes()
moves=gzip.decompress((src/'build/moves.gz').read_bytes())
data=struct.pack('<2I',0x0504,len(v))+make(v,f,counts)+moves
out=Path('features/map/prometheus/astrid-05.bin')
out.write_bytes(gzip.compress(data,compresslevel=7,mtime=0))
print(len(data),out.stat().st_size)
