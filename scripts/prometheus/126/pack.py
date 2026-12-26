"""Lyra 08 portrait + unmerged 33.5 costume in the Lyra 40 bind frame."""
from pathlib import Path
import hashlib
import gzip
import json
import runpy
import sys
import numpy as np

codec=runpy.run_path(str(Path(__file__).resolve().parents[1]/'94/pack-max.py'))
src,out=map(Path,sys.argv[1:3])
out.mkdir(exist_ok=True,parents=True)
rng=np.random.default_rng(126)
groups={}
def unit(v):
    return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-10)

def add(name,p,n,f,c,j,w):
    assert len(p)==len(n)==len(c)==len(j)==len(w)
    assert j.max()<160 and w.sum(1).min()>0
    groups.setdefault(name,[]).append((p,f,unit(n),c,j,w,{}))

# The old bind pose has its crown turned 8.6 degrees. Align both pupils
# simultaneously. Joint 8 carries the head, not the shoulder mantle.
rot=np.array([[.9887,.1494,0],[-.1494,.9887,0],[0,0,1]])
def head(name,p,n,f,color,joint=8):
    c=np.broadcast_to(color,p.shape)
    j=np.zeros((len(p),4),dtype='u1')
    w=np.zeros((len(p),4))
    j[:,0]=joint
    w[:,0]=1
    if joint==8:
        # Keep the seam inside the cowl during both head turns and spells.
        t=np.clip((-p[:,2]-1.12)/.98,0,1)
        j[:,1]=31
        w[:,1]=t*t*(3-2*t)
        w[:,0]=1-w[:,1]
    add(name,p@rot*.103+[-.020,-.020,1.541],n@rot,f,c,j,w)

def load(i):
    return np.load(src/f'{i}.npz')

def portrait(p):
    # Local studio coordinates, before the rig rotation. Reduce the broad
    # shadow projected onto each cheek. Keep the narrow ink and eye sockets.
    photo=np.load(src/'face.npy')
    base=np.load(src/'unprojected.npy')
    x,y,z=p.T
    x=np.abs(x)
    front=np.clip((-y-.48)/.16,0,1)
    cheek=np.exp(-((x-.46-.48*(z+.24))/.113)**2-((z+.24)/.16)**2)
    cheek*=front*np.clip((-z-.055)/.075,0,1)
    weight=.58*cheek*np.clip((.27-photo[:,0])/.15,0,1)
    # Retain lip creases and the closed mouth. Restore some of the original
    # wine pigment on the vermilion, with no change to the chin.
    lips=front*np.exp(-(x/.19)**4-((z+.464)/.067)**4)
    weight+=.27*lips*np.clip((photo[:,0]-.018)/.058,0,1)
    return photo+weight[:,None]*(base-photo)

a=load(38)
head('skin',a['p'],a['n'],a['f'],portrait(a['p']))
for i in [39,40]:
    a=load(i)
    pigment=np.load(src/f'eye{i}.npy')
    for k in range(3):
        at,faces=np.unique(a['f'][a['m']==k],return_inverse=True)
        p=a['p'][at]
        # Sclera, iris and pupil use the studio node graphs. Preserve the
        # darker upper lid, outer ring and radial colour variation in MAX.
        c=pigment[at].copy()
        height=np.clip((p[:,2]-.208)/.058,-1,1)
        if k==1:
            c*=np.array([1.66,1.58,1.19])*(1-.23*height[:,None])
        elif k==0:
            c*=np.array([1.35,1.55,1.62])*(1-.26*height[:,None])
        head('eyes',p,a['n'][at],faces.reshape(-1,3),c,6+i-39)
    # The two transparent shells follow the same eye joints as the pupils.
    shell=load(i+4)
    head('cornea',shell['p'],shell['n'],shell['f'],[.065,.082,.10],6+i-39)

for i in (45,46,76,77,78,79,81,82,83,84,85,86,87,88,90,91,92,93):
    a=load(i)
    root=i in (45,46)
    color=[.016,.010,.008] if root else [.054,.041,.039] if i in (76,81,85,90) else [.19,.124,.088]
    if i in (76,85):
        head('lining',a['p']-.025*unit(a['n']),-a['n'],a['f'][:,::-1],[.012,.008,.006])
    head('hair' if root else 'cloth',a['p'],a['n'],a['f'],color)

# Sweep narrow tapered three-sided locks along the authored hair guides.
# Keep the original root, tip, parting and direction on both sides.
def locks(i,count,steps,width,color):
    a=load(i)
    starts=a['offset']
    pick=rng.choice(len(starts)-1,min(count,len(starts)-1),replace=False)
    t=np.linspace(0,1,steps)
    at=starts[pick,None]+np.rint((np.diff(starts)[pick,None]-1)*t).astype(int)
    q=a['p'][at]
    tangent=unit(np.gradient(q,axis=1))
    u=unit(np.cross(tangent,[0.,-1.,0.]))
    v=np.cross(tangent,u)
    angle=np.arange(3)*2*np.pi/3
    normal=u[:,:,None,:]*np.cos(angle[:,None])+v[:,:,None,:]*np.sin(angle[:,None])
    scale=rng.uniform(.68,1.31,(len(pick),1,1))
    radius=width*scale*np.clip((1.-t**4)[None,:,None],.035,1.)
    pos=q[:,:,None,:]+radius[:,:,None,:]*normal
    col=np.broadcast_to(rng.uniform(.54,1.6,(len(pick),1,1,1))*color,pos.shape)
    left=np.arange(len(pick)*steps*3).reshape(len(pick),steps,3)[:,:-1].ravel()
    right=np.where(left%3==2,left-2,left+1)
    faces=np.stack([left,right,left+3,right,right+3,left+3],axis=1)
    head('hair',pos.reshape(-1,3),normal.reshape(-1,3),faces.reshape(-1,3),col.reshape(-1,3))

locks(41,712,6,.0032,[.026,.014,.009])
locks(42,408,6,.0023,[.009,.006,.005])
for i in (110,111,112,113,114,115,116,117,118,119):
    k=(i-110)%5
    locks(i,[395,130,65,21,6][k],22,[.012,.011,.008,.004,.003][k],
          [.024,.014,.011] if k<2 else [.078,.057,.046])
for i in (47,51,52):
    locks(i,185,24,.009,[.024,.015,.013])

body=src/'body'
assert {f.stem for f in body.glob('*.p')}=={'cloth','gold','gem','oak','skin','leather'}
for file in sorted(body.glob('*.p')):
    def read(ext,dtype,n=3):
        return np.fromfile(file.with_suffix('.'+ext),dtype).reshape(-1,n)
    add(file.stem,read('p','<f'),read('n','<f'),read('f','<u4').astype(int),
        (read('rgb','u1')/255)**2.2,read('j','u1',4),read('w','u1',4)/255)

manifest={'batches':[],'triangles':{},'bytes':0}
for name,parts in groups.items():
    header,block=codec['segment']([name,.6,0],parts)
    payload=codec['encode'](b'A94M',[header],block)
    compressed=gzip.compress(payload,compresslevel=6,mtime=0)
    print(name,header[1],header[2]//3,len(compressed),flush=True)
    names=[]
    for offset in range(0,len(compressed),950000):
        chunk=compressed[offset:offset+950000]
        filename=name+'-'+hashlib.sha256(chunk).hexdigest()[:16]+'.bin'
        (out/filename).write_bytes(chunk)
        names.append(filename)
    manifest['batches'].append(names)
    manifest['triangles'][name]=header[2]//3
    manifest['bytes']+=len(compressed)
manifest['total']=sum(manifest['triangles'].values())
(out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
