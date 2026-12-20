"""Map skin writer. Studio axes face -Y, game faces +Y."""
import gzip, struct
import numpy as np

def pack(name,p,f,color,bind):
    a,b,j,k,w=bind(p,name)
    v=np.zeros((len(p),22),'u1')
    for off,xyz in [(0,a),(6,b)]:
        assert np.max(np.abs(xyz))<3.99
        v[:,off:off+6]=np.rint(xyz*8192).astype('<i2').view('u1')
    assert np.min([j,k])>=0 and np.max([j,k])<256 and w.min()>=0 and w.max()<=1
    v[:,12]=j
    v[:,13]=k
    v[:,14]=np.rint(w*255)
    v[:,15:19]=color
    normals=np.zeros_like(p,dtype=float)
    u,t,r=p[f].transpose(1,0,2)
    for index in f.T:
        np.add.at(normals,index,np.cross(t-u,r-u))
    normals/=np.maximum(1e-10,np.linalg.norm(normals,axis=1,keepdims=True))
    v[:,19:]=np.rint(normals*[-127,-127,127]).astype('i1').view('u1')
    return v

def write(path,items,revision,bind):
    vertices,faces=[],[]
    offset=0
    for name,p,f,color in items:

        vertices.append(pack(name,p,f,color,bind))
        assert f.min()>=0 and f.max()<len(p)
        faces.append(f+offset)
        offset+=len(p)
    assert 0<offset<65536
    idx=np.concatenate(faces).astype('<u2')
    raw=struct.pack('<4sIII',b'PSK1',revision,offset,idx.size)+np.concatenate(vertices).tobytes()+idx.tobytes()
    with open(path,'wb') as out:
        out.write(gzip.compress(raw,mtime=0))
    print(path,offset,len(idx),len(raw))
