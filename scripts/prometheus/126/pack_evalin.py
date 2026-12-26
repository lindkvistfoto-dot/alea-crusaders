"""Evalin 07 adventure costume and head, in the bind frame of the 68-joint Evalin 42."""
import gzip
import hashlib
import json
from pathlib import Path
import runpy
import sys
import numpy as np

codec=runpy.run_path(str(Path(__file__).resolve().parents[1]/'94/pack-max.py'))
src,out=map(Path,sys.argv[1:3])
out.mkdir(exist_ok=True,parents=True)
meta=json.loads((src/'objects.json').read_text())
manifest={'batches':[],'triangles':{},'bytes':0}

def smooth(x):
    t=np.clip(x,0,1)
    return t*t*(3-2*t)

def head(i,p,n):
    # Align eye centres in depth and height, retaining the proportions
    # of the studio skull. Blend to the body frame inside the scarf.
    x,y,z=p.T
    t=smooth((z-8.0)/1.0)[:,None]
    q=p*[.100,-.100,.108]+[0,-.022,.031]
    q+=t*(p*[.103,-.103,.103]+[0,-.030,.090]-q)
    normals=n*[1,-1,1]
    joints=np.zeros((len(p),4),'u1')
    weights=np.zeros((len(p),4),'f')
    def pair(a,b=0,w=0):
        joints[:,0]=a
        joints[:,1]=b
        weights[:,0]=1-w
        weights[:,1]=w

    if i in (2,3,4,5,6):
        pair({2:6,3:6,4:62,5:24,6:7}[i])
    elif i in (7,8):
        # The lids are one continuous mesh. Pin the orbital rim to the
        # skull and blend the two blink arcs only at the canthi.
        upper=smooth((z-9.953)/.066)
        edge=smooth((.42-np.abs(z-9.982))/.31)
        joints[:,:3]=[25,66,5] if i==7 else [8,64,5]
        weights[:,0]=upper*edge
        weights[:,1]=(1-upper)*edge
        weights[:,2]=1-edge
    elif i in (200,203,207):
        pair(5,np.where(x>0,65,67),.60*smooth((abs(x)-.10)/.32))
    elif i in (305,309,312,358,455,459,463,469):
        # Keep shafts rooted at the skull as the tips lag behind a turn.
        wave=smooth((z-10.02)/1.3)*(.32+.68*smooth((y+1.3)/1.9))
        pair(5,41+int([305,309,312,358,455,459,463,469].index(i)%6),wave)
    elif i in (443,447,362,354):
        pair(5,47+[443,447,362,354].index(i),smooth((9.96-z)/1.48))
    elif i in (266,291,295,299,302,211,215,218):
        # Each overlapping transition uses two successive links only.
        root=q[:,2]
        joints[:]=[2,3,4,5]
        a=smooth((root-.83)/.095)
        b=smooth((root-.925)/.086)
        c=smooth((root-1.011)/.061)
        weights[:,0]=1-a
        weights[:,1]=a-b
        weights[:,2]=b-c
        weights[:,3]=c
    else:
        pair(5)
    return q,normals,joints,weights

# Group contiguous draw buffers by surface. Keep neck, masks and
# overlapping vanes distinct so no single transfer contains the full bird.
def surface(i,mat):
    if mat==0:return 'eyes'
    if mat==1:return 'beak'
    if mat in (2,41):return 'eyelids'
    if i in (11,13):return 'grip'
    if mat in (13,14,15,17):return 'scales'
    if mat in (18,21,28):return 'leather'
    if mat in (20,26):return 'brass'
    if mat in (42,39):
        if i<200 or 531<=i<=571 or i>=649:return 'featherBody'
        if i<=302 and i>=211:return 'featherNeck' if i<=279 else 'featherThroat'
        if 324<=i<=344:return 'featherCheek'
        if i>=440:return 'featherCrest'
        return 'feather'
    if mat in (19,22):return 'cloth'
    if mat in (27,29,30):return 'clothWrap'
    return 'clothTrim'

# Linear mid-tones of the studio ramps on trim, stitchwork and leather.
palette={
    18:[.054,.022,.013],19:[.571,.429,.295],20:[.47,.28,.112],
    21:[.171,.091,.045],22:[.052,.034,.026],23:[.03,.017,.012],
    24:[.158,.075,.031],25:[.307,.213,.123],26:[.184,.102,.042],
    27:[.082,.081,.05],28:[.10,.041,.022],29:[.077,.075,.052],
    30:[.032,.034,.022],31:[.14,.131,.077],32:[.218,.178,.116],
    33:[.759,.578,.337],34:[.109,.074,.04],35:[.262,.183,.111],
    36:[.026,.01,.006],37:[.161,.102,.066],39:[.0152,.0091,.0078],
    41:[.034,.022,.018]
}

def export(name,objects):
    parts=[]
    for i,mat in objects:
        a=np.load(src/f'{i}.npz')
        p,n,f=a['p'],a['n'],a['f']
        if i<=8 or 200<=i<=221 or i in (266,267,575,579) or 275<=i<=347 or 354<=i<=365 or 440<=i<=474:
            pos,normals,j,w=head(i,p,n)
        else:
            from evalin_body import body
            pos,normals,j,w=body(i,p,n)
        if mat in (1,2,13,14,15,17,41) or i in (485,513,514,348,353,599,600):
            rgb=np.load(src/f'baked{i}.npy')
            assert len(p)%len(rgb)==0
            c=np.tile(rgb,(len(p)//len(rgb),1))
        elif 'color' in a:
            c=a['color']
        else:
            c=np.broadcast_to(palette[mat],p.shape)
        if mat==0:c=c*[1.45,1.30,1.0]
        assert len(p)==len(c)==len(j)==len(w)
        assert j.min()>=0 and j.max()<68 and w.min()>=0 and np.allclose(w.sum(1),1)
        normals=normals/np.maximum(np.linalg.norm(normals,axis=-1,keepdims=True),1e-10)
        targets={}
        if name=='grip':
            from evalin_body import curl
            targets['grip']=curl(pos,normals)
        parts.append((pos.astype('f'),f[:,::-1],normals.astype('f'),c.astype('f'),j,w,targets))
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

groups={}
for key,(_,mat,_,_) in meta.items():
    i=int(key)
    groups.setdefault(surface(i,mat),[]).append((i,mat))
for name,objects in groups.items():
    export(name,objects)
manifest['total']=sum(manifest['triangles'].values())
assert manifest['total']==sum(o[3] for o in meta.values())
(out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
