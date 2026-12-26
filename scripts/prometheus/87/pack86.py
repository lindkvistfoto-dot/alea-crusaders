"""Pack the fixed Astrid 86 .blend as a real-time skin and joint palette.

Use Blender 4.3.2 and run extract86.py and bake86.py separately, then
OPENBLAS_NUM_THREADS=1 python pack86.py motion86.npz color86.npz astrid-86.bin
Requires NumPy, scipy and fast-simplification 0.2.0. No external geometry.
"""
import gzip
import json
import struct
import sys
import numpy as np
from scipy.spatial import cKDTree

# Preserve high-frequency detail near the eyes and face. Keep the blade intact.
BUDGET = {0: 17500, 6: 3900, 33: 23500, 37: 1200, 38: 1200, 43: 1100, 44: 1100,
          58: 990, 60: 990, 67: 1200, 78: 990, 80: 990, 87: 1200, 306: 4200,
          344: 1400, 346: 1400, 345: 490, 347: 490, 349: 550, 350: 300, 351: 700,
          352: 210, 353: 850, 354: 420, 249: 1500, 271: 1500}
# Lock size and density are adapted from the geometry-node guides. Radii in m.
HAIR = {'Benan': (119, 14, .0052), 'Vågor': (173, 16, .0052),
        'Flätor': (116, 22, .0045), 'Tinningar': (36, 12, .0028),
        '59 • Ansiktsslingor': (23, 14, .0017), 'Bakom örat': (18, 12, .0041),
        'Ögonbryn': (230, 4, .0006), 'Ögonfransar': (72, 4, .00034)}


def unit(a):
    return a / np.maximum(1e-10, np.linalg.norm(a, axis=-1, keepdims=True))


def normals(p, f):
    a, b, c = p[f].transpose(1, 0, 2)
    cross = np.cross(b - a, c - a)
    n = np.zeros_like(p)
    for i in f.T:
        np.add.at(n, i, cross)
    return unit(n)


def hair(src):
    rng = np.random.default_rng(86)
    joint = list(src['labels']).index('70   |   Porträtt')
    for name, (count, samples, radius) in HAIR.items():
        off = src['offset_' + name]
        ids = rng.choice(len(off) - 1, count, replace=False)
        t = np.linspace(0, 1, samples)
        j = off[ids, None] + t * (np.diff(off)[ids, None] - 1)
        path = src['strand_' + name][np.rint(j).astype(int)].astype(float)
        axis = unit(np.gradient(path, axis=1))
        first = unit(np.cross(axis, [1, .2, .15]))
        second = np.cross(axis, first)
        omega = np.arange(3)[:, None] * (2 * np.pi / 3)
        n = first[:, :, None] * np.cos(omega) + second[:, :, None] * np.sin(omega)
        p = path[:, :, None] + radius * (1 - .93 * t**3)[None, :, None, None] * n
        a = np.arange(count * samples * 3).reshape(count, samples, 3)[:, :-1].ravel()
        b = a // 3 * 3 + (a + 1) % 3
        f = np.vstack([np.c_[a, b, b+3], np.c_[a, b+3, a+3]])
        col = [.053, .020, .010] if name.startswith('Ögon') else [.636, .416, .216]
        hue = rng.uniform(.69, 1.16, (count, 1, 1))
        rgb = col * hue * (.53 + .63 * np.sqrt(t))[None, :, None]
        # Share some of the scalp normal across each lock. Individual narrow
        # triangles otherwise switch from highlights to shadow in one pixel.
        center = np.broadcast_to([.005,1.596,.058], path.shape).copy()
        center[:,:,1] = np.minimum(center[:,:,1], path[:,:,1])
        n = unit(.68*n+unit(path-center)[:,:,None])
        yield ('hair', p.reshape(-1, 3), f, n.reshape(-1, 3),
               np.repeat(rgb.reshape(-1, 3), 3, axis=0), joint, None)


def shield(src):
    """Optional round shield follows the left bracer. Gilt rim and radial boss."""
    joint = list(src['labels']).index('79   |   Vänster armskena')
    center = src['p194'].mean(0)
    # Face outward over the forearm without projecting through the shoulder.
    z = unit(np.array([.819, .17, .572]))
    y = unit(np.cross(z, [0., 0., -1.]))
    x = np.cross(y, z)
    center += z * .114
    n = 48
    ang = np.arange(n) * (2*np.pi / n)
    radial = np.outer(np.cos(ang), x) + np.outer(np.sin(ang), y)
    def ring(name, profile, color):
        v = np.concatenate([center + r*radial + h*z for r, h in profile])
        a = np.arange(n*(len(profile)-1))
        b = a // n * n + (a + 1) % n
        f = np.vstack([np.c_[a, b+n, b], np.c_[a, a+n, b+n]])
        return name, v, f, normals(v, f), np.broadcast_to(color, v.shape), joint, None
    yield ring('wood', [(.0001,.04),(.13,.036),(.255,.014),(.285,0),(.285,-.029),
                        (.26,-.016),(.14,.005),(.0001,.01)], [.17,.067,.024])
    yield ring('rim', [(.267,.009),(.27,.015),(.287,.008),(.292,0),(.292,-.028),
                       (.285,-.035),(.27,-.031)], [.66,.385,.12])
    yield ring('rim', [(.0001,.051),(.06,.046),(.094,.046),(.098,.037)], [.49,.237,.066])
    yield ring('boss', [(.0001,.102),(.035,.091),(.065,.067),(.072,.046)], [.09,.14,.204])
    yield ring('wood', [(.041,.01),(.035,-.069),(.0001,-.069)], [.078,.028,.012])
    for i in range(0,n,4):
        pos = center + .242*radial[i] + .019*z
        v = pos + .008*np.array([x,y,-x,-y,z])
        f = np.array([[j,(j+1)%4,4] for j in range(4)])
        yield 'rim', v, f, normals(v,f), np.broadcast_to([.70,.47,.213],v.shape), joint, None


def meshes(src, baked):
    import fast_simplification as fs
    for key in src.files:
        if not key.startswith('f'):
            continue
        i = int(key[1:].split('|')[0])
        base = str(i)
        source, faces = src['p'+base].astype(float), src[key]
        target = BUDGET.get(i, min(830, max(44, round(len(faces)*.058))))
        # Compact sparse indices before simplification, notably the iris.
        used, compact = np.unique(faces, return_inverse=True)
        v, f = source[used], compact.reshape(-1,3)
        if len(f) > target:
            # Evaluate small features in cm. The absolute collapse error at
            # metre scale can bridge the opening of the sclera over the pupil.
            scale = 100 if i in (33,37,38) else 1
            v, f = fs.simplify(v * scale, f.astype('i'), target_count=target)
            v /= scale
        if not len(f):
            continue
        # Coalesce excess rivets and stitches, never deform the figure itself.
        if len(f) > target*2 and ('Nitar' in key or 'Lister' in key):
            _, ids, inv = np.unique(np.rint(v*285), axis=0, return_index=True, return_inverse=True)
            v, f = v[ids], inv.ravel()[f]
        _, keep = np.unique(np.sort(f, axis=1), axis=0, return_index=True)
        f = f[np.sort(keep)]
        a, b, c = v[f].transpose(1, 0, 2)
        f = f[np.linalg.norm(np.cross(b-a,c-a),axis=1)>1e-11]
        if not len(f):
            continue
        ids, new_f = np.unique(f,return_inverse=True)
        v,f = v[ids],new_f.reshape(-1,3)
        n = normals(v,f)
        d, near = cKDTree(source[used]).query(v,k=3)
        near = used[near]
        blend = 1/np.maximum(d,1e-7)
        blend /= blend.sum(axis=1,keepdims=True)
        m = src['m'+key[1:]]
        kind = 'metal' if m[3]>.4 else 'leather'
        color = np.broadcast_to(m[:3],v.shape)
        if i in (0,33): kind = 'skin'
        if i in (37,38): kind = 'eyes'
        if i in (43,44): kind = 'hair'
        if i == 6:
            kind = 'cloth'
            color = np.broadcast_to([.023,.022,.024],v.shape)
        if i in (344,346): kind = 'cloth'
        if m[3]>.4 and m[0] > m[2]*1.3: kind = 'gold'
        if 'color'+base in baked:
            sampled=baked['color'+base]
            assert sampled.shape==source.shape
            color = np.einsum('ij,ijk->ik',blend,sampled[near])
            n = unit(np.einsum('ij,ijk->ik',blend,normals(source,faces)[near])+.2*n)
        if i==0:
            # Match the neck seam in guard space. Both skin meshes retain
            # their authored shapes and independent rig attachments.
            joint=src['j0'][used]
            weight=src['w0'][used]
            m=np.sum(src['motion'][0][joint]*weight[:,:,None,None],axis=1)
            body=np.einsum('ijk,ik->ij',m[:,:3,:3],source[used])+m[:,:3,3]
            body_norm=np.einsum('ijk,ik->ij',m[:,:3,:3],normals(source,faces)[used])
            body_color=baked['color0'][used]
            body_index=cKDTree(body)
        if i==33:
            dist,at=body_index.query(v,k=5)
            mix=np.clip((1.464-v[:,1])/.025,0,1)*np.clip((.025-dist[:,0])/.014,0,1)
            color+=(body_color[at].mean(1)-color)*mix[:,None]
            n=unit(n+(unit(body_norm[at].mean(1))-n)*mix[:,None])
        if i in (37,38):
            # The eyelids occlude the top of the eye in the studio render.
            # Transfer that gradient and the eye light at combat resolution.
            light=np.clip(1.-(v[:,1]-1.574)*100,.3,1.4)
            color*=light[:,None]
            if 'Iris' in key:
                color*=[.54,.9,.98]
            if 'Pupill' in key or 'Iris' in key:
                offset=v[:,:2]-v[:,:2].mean(0)-[-.0015,.0017]
                color+=.56*np.exp(-np.sum(offset**2,axis=1,keepdims=True)/.0000008)
        if i==349: kind='blade'
        j,w=src['j'+base][near[:,0]],src['w'+base][near[:,0]]
        yield kind,v,f,n,color,j,w


def indices(t):
    delta=t.copy()
    delta[1:,0]-=t[:-1,0]
    delta[:,1:]-=t[:,:-1]
    d=delta.ravel()
    z=(d<<1) ^ (d>>31)
    chunks=[]
    for i in range(4):
        x=z>>(i*7)
        chunks.append(np.where((i==0)|(x!=0),(x&127)+128*(x>127),-1))
    v=np.stack(chunks,axis=1).ravel()
    return v[v>=0].astype('u1').tobytes()


def pack(src, baked, path):
    groups={}
    for stream in (meshes(src,baked),hair(src),shield(src)):
        for name,p,f,n,color,j,w in stream:
            assert np.isfinite(p).all() and np.abs(p).max()<3.27
            n[np.linalg.norm(n,axis=1)<.1]=[0,1,0]
            v=np.zeros((len(p),20),'u1')
            v[:,:6]=np.rint(p*10000).astype('<i2').view('u1')
            v[:,6:9]=np.rint(np.clip(n,-1,1)*127).astype('i1').view('u1')
            v[:,9:12]=np.rint(np.clip(color,0,1)**(1/2.2)*255).astype('u1')
            if w is None:
                v[:,12]=j
                v[:,16]=255
            else:
                v[:,12:16]=j
                v[:,16:]=np.rint(w*255).astype('u1')
            groups.setdefault(name,[]).append((v,f))
    matrices=src['motion']
    # The right bracer has a detached action in the studio scene. Bind it
    # to the matching forearm's evaluated motion relative to frame one.
    right=list(src['labels']).index('RightForeArm')
    bracer=list(src['labels']).index('84   |   Höger armskena')
    matrices[:,bracer]=matrices[:,right]@np.linalg.inv(matrices[0,right])
    mat=matrices[:,:,:3,:]
    assert mat.shape==(193,76,3,4) and np.abs(mat).max()<3.99
    frames=np.rint(mat*8192).astype('<i2')
    frames[1:]-=frames[:-1].copy()
    data=[frames.tobytes()]
    info=[]
    for name,parts in groups.items():
        n=0
        ts=[]
        for vs,t in parts:
            ts.append(t+n)
            n+=len(vs)
        v=np.concatenate([q[0] for q in parts])
        t=np.concatenate(ts).astype('i')
        b=indices(t)
        data.extend([v.T.tobytes(),b])
        info.append([name,n,t.size,len(b)])
    print(info, sum(i[2]//3 for i in info), 'triangles')
    header=json.dumps(info,separators=(',',':')).encode()
    header+=b' ' * (-len(header)%4)
    output=struct.pack('<4sI',b'A861',len(header))+header+b''.join(data)
    compressed=gzip.compress(output, compresslevel=8, mtime=0)
    print(len(compressed), 'bytes')
    with open(path,'wb') as f:
        f.write(compressed)


if __name__ == '__main__':
    pack(np.load(sys.argv[1]),np.load(sys.argv[2]),sys.argv[3])
