"""Lossless topology for Astrid MAX. Input order: full.npz, max-color.npz,
shapes.npz, output directory. No sampling, decimation or LOD pass.
Reuses only the 87 shield, normals and delta index codec.
"""
import gzip
import json
from pathlib import Path
import struct
import sys
import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'87'))
import pack86

# Chunking is for transport. A triangle can cross any transport boundary.
def write_file(folder,name,data):
    zipped=gzip.compress(data,compresslevel=6,mtime=0)
    files=[]
    for i,offset in enumerate(range(0,len(zipped),1350000)):
        file=name+'-'+str(i)+'.bin'
        (folder/file).write_bytes(zipped[offset:offset+1350000])
        files.append(file)
    return files

def encode(kind, header, *blocks):
    data=json.dumps(header,separators=(',',':')).encode()
    return struct.pack('<4sI',kind,len(data))+data+b''.join(blocks)

def planes(a,dtype):
    return np.ascontiguousarray(a,dtype).view('u1').T.tobytes()

def shapes_for(i,src,shapes):
    key=str(i)+'|'
    result={}
    for name in shapes.files:
        if not name.startswith(key): continue
        shape=shapes[name]
        assert shape.shape==src.shape,(name,shape.shape,src.shape)
        if shape.any(): result[name[len(key):]]=shape
    return result

def material(i,name,params):
    color,metal,rough=params[:3],params[3],params[4]
    kind='metal' if metal>.4 else 'leather'
    if metal>.4 and color[0]>color[2]*1.3:kind='gold'
    if i in (0,33):kind='skin'
    if i in (34,35,36):kind='mouth'
    if i in (37,38):kind='eyes'
    if i in (41,42):kind='cornea'
    if i in (43,44,262,284):kind='hair'
    if i in (6,344,346):kind='cloth'
    if i==349:kind='blade'
    if kind=='eyes':rough=.27
    if kind=='cornea':rough=.12
    return kind,round(float(rough),4),round(float(metal),4)

def body(src,baked,shapes):
    # Shared contact at the base of the neck. Interpolate only the colour
    # and normals there. Neither the face nor the neck is repositioned.
    j,w=src['j0'],src['w0']
    motion=src['motion'][0]
    m=sum(motion[j[:,k]]*w[:,k,None,None] for k in range(4))
    body=np.einsum('ijk,ik->ij',m[:,:3,:3],src['p0'])+m[:,:3,3]
    body_n=np.einsum('ijk,ik->ij',m[:,:3,:3],src['n0'])
    neck=cKDTree(body)
    base_color=baked['color0']
    del m
    for key in src.files:
        if not key.startswith('f'):continue
        i=int(key[1:].split('|')[0])
        params=src['m'+key[1:]]
        base=str(i)
        source=src['p'+base]
        faces=src[key]
        normals=src['n'+base]
        kind,rough,metal=material(i,key,params)
        color=np.broadcast_to(params[:3],source.shape).copy()
        if 'color'+base in baked:color=baked['color'+base].astype('d')
        assert color.shape==source.shape,(i,source.shape,color.shape)
        if i==6:color[:]=[.023,.022,.024]
        if i==33:
            color*=[1.04,1.095,1.085]
            band=np.where(source[:,1]<1.484)[0]
            dist,at=neck.query(source[band],k=6)
            mix=np.clip((1.484-source[band,1])/.029,0,1)*np.clip((.025-dist[:,0])/.012,0,1)
            color[band]+=(base_color[at].mean(1)-color[band])*mix[:,None]
            normals[band]=pack86.unit(normals[band]+(pack86.unit(body_n[at].mean(1))-normals[band])*mix[:,None])
        if i in (37,38):
            color*=np.clip(1.-(source[:,1]-1.574)*100,.3,1.4)[:,None]
            if 'Iris' in key:color*=[.54,.9,.98]
            iris=np.clip((color[:,2]-color[:,0])/.055,0,1)
            color*=1-iris[:,None]*[.14,.39,.53]
        if kind=='cornea':color[:]=[.42,.61,.8]
        if kind=='hair' and i in (262,284):color[:]=[.25,.17,.1]
        delta=shapes_for(i,source,shapes)
        # Separate untouched faces to avoid allocating a dense set of
        # empty morphs for the entire torso. A shared point has the same
        # position and normal in both draw calls.
        active=np.zeros(len(source),bool)
        morph={}
        if delta:
            for name,d in delta.items():
                changed=(d!=0).any(1)
                if name.startswith('pad') or name.startswith('strap'):
                    # Absolute padding animation has independently moving
                    # rigid surfaces. SVD coefficients may be signed.
                    dn=None
                else:
                    dn=pack86.normals(source+d,faces)-pack86.normals(source,faces)
                    changed |= (dn!=0).any(1)
                active |= changed
                morph[name]=(d,dn)
        affected=active[faces].any(1)
        joints=src['j'+base]
        weights=src['w'+base]
        for face_set,targets in [(faces[~affected],{}),(faces[affected],morph)]:
            if not len(face_set):continue
            v,local=np.unique(face_set,return_inverse=True)
            indices=local.reshape(-1,3)
            yield (kind,rough,metal),source[v],indices,normals[v],color[v],joints[v],weights[v],{
                name:(d[v],dn[v] if dn is not None else None) for name,(d,dn) in targets.items()
            }

def assemble(src,baked,shapes):
    groups={}
    for material,p,f,n,color,j,w,targets in body(src,baked,shapes):
        groups.setdefault((material,tuple(targets)),[]).append((p,f,n,color,j,w,targets))
    for name,p,f,n,color,j,_ in pack86.shield(src):
        props={'wood':(.63,0),'rim':(.34,.71),'boss':(.35,.61)}
        joints=np.zeros((len(p),4),'u1')
        joints[:,0]=j
        weights=np.zeros_like(joints)
        weights[:,0]=1
        groups.setdefault(((name,*props[name]),()),[]).append((p,f,n,color,joints,weights,{}))
    return groups

def segment(props,parts):
    count=0
    fs=[]
    for p,f,*_ in parts:
        fs.append(f+count)
        count+=len(p)
    p,n,c,j,w=[np.concatenate([q[i] for q in parts]) for i in [0,2,3,4,5]]
    assert np.isfinite(p).all() and np.isfinite(c).all() and np.isfinite(n).all()
    n[np.linalg.norm(n,axis=1)<.01]=[0,1,0]
    f=np.concatenate(fs).astype('i')
    assert f.min()>=0 and f.max()<count
    indices=pack86.indices(f)
    # Store every position at its original float32 precision. Planar
    # streams separate high and low bytes for compression without rounding.
    records=[planes(p,'<f4'),planes(np.rint(n.clip(-1,1)*32767),'<i2'),
             planes(np.rint(np.clip(c,0,1)**(1/2.2)*255),'u1'),planes(j,'u1'),
             planes(np.rint(w.clip(0,1)*65535.0),'<u2'),indices]
    sliders=[]
    for name in parts[0][-1]:
        channels=[name]
        for column in (0,1):
            a=parts[0][-1][name][column]
            if a is None:continue
            d=np.concatenate([q[-1][name][column] for q in parts])
            scale=float(np.abs(d).max())/32767 or 1
            channels.append(scale)
            records.append(planes(np.rint(d/scale),'<i2'))
        sliders.append(channels)
    return [props,count,f.size,len(indices),sliders],b''.join(records)

def main():
    out=Path(sys.argv[4])
    out.mkdir(exist_ok=True,parents=True)
    src,baked,shapes=map(np.load,sys.argv[1:4])
    matrices=src['motion']
    labels=list(src['labels'])
    arm=labels.index('RightForeArm')
    bracer=labels.index('84   |   Höger armskena')
    matrices[:,bracer]=matrices[:,arm]@np.linalg.inv(matrices[0,arm])
    assert matrices.shape==(193,76,4,4)
    manifest={'motion':write_file(out,'motion',matrices[:,:,:3,:].astype('<f4').tobytes()),'batches':[]}
    groups=assemble(src,baked,shapes)
    block,headers=[],[]
    def flush():
        if not headers:return
        label='surface-'+str(len(manifest['batches']))
        files=write_file(out,label,encode(b'A94M',headers,*block))
        manifest['batches'].append(files)
        headers.clear()
        block.clear()
    totals={}
    for (mat,keys),parts in groups.items():
        spec,bytes_=segment(mat,parts)
        headers.append(spec)
        block.append(bytes_)
        totals[mat[0]]=totals.get(mat[0],0)+spec[2]//3
        print(mat,spec[1],spec[2]//3,'triangles',len(keys),'channels',flush=True)
        if sum(map(len,block))>=5500000:flush()
    flush()
    expected=sum(len(src[k]) for k in src.files if k.startswith('f'))
    assert sum(totals.values())==expected+2064
    manifest.update(triangles=totals,sourceTriangles=expected)
    (out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    print(sum(totals.values()),totals)

if __name__=='__main__':main()
