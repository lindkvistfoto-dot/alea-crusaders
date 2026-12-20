"""Bake the 77 fitting pose into two-joint map skins. All anchors in studio units."""
import sys
from psk1 import write
import fast_simplification as fs
import numpy as np
from scipy.ndimage import gaussian_filter
from skimage.measure import marching_cubes

palette = {
    'Hud': (237,172,137,0), 'Blånerat': (74,124,170,215),
    'Midnatt': (44,74,112,190), 'Polerat': (159,174,187,220),
    'Brons': (177,115,64,185), 'Mässing': (246,193,96,210),
    'Förgyll': (255,209,120,195), 'Fårskinn': (201,170,132,0),
    'Indigo': (42,62,107,0), 'Mocka': (71,47,38,0),
    'Hårrötter': (156,109,60,10), 'Benan': (246,204,139,15),
    'Flätor': (223,172,100,20), 'Vågor': (206,148,80,10),
    'Tinningar': (255,215,154,10), 'järn': (88,89,99,150),
    'Valnöt': (116,66,36,0)
}

def geometry(src):
    for name in src.files:
        if name.startswith('f') or 'Hornhinna' in name or 'Öga ' in name:
            continue
        p=src[name].astype(float)
        if name.startswith('hair'):
            # Reconstruct the volume of each independent strand family.
            lo=p.min(0)-.16
            vox=np.rint((p-lo)*24).astype(int)
            grid=np.zeros(vox.max(0)+5,'f')
            np.add.at(grid,tuple(vox.T),1)
            p,f,*_=marching_cubes(gaussian_filter(grid,1.15),.75)
            p=p/24+lo
        else:
            f=src['f'+name.split('|')[0]]
        material=name.split('|')[-1]
        color=next((v for k,v in palette.items() if k in material),(74,44,32,5))
        yield name,p,f,color

def bind(p,name):
    x,y,z=p.T
    # Studio faces -Y. The fight faces +Y, sword on Astrid's right.
    s=np.where(x>0,1,-1)
    a=np.abs(x)
    arm=(a>1.55+np.maximum(0,-z-3)*.33)&(z<-1.42)&(z>-8.7)
    if 'Axel' in name or 'lamell' in name:
        arm[:]=True
    if 'hair|' in name:
        arm[:]=False
    upper=np.where(s>0,35,29)
    thigh=np.where(s>0,24,19)
    j=np.where(z>-1.6,4,np.where(z>-6.7,3,np.where(z>-11.4,thigh,thigh+1)))
    j=np.where(arm,upper,j)
    # A joint transform is encoded as two local coordinates and a blend.
    # The third column of a segment matrix carries its animated length.
    def local(q):
        pos=np.column_stack((-x,-y,z))*.103
        for sign,leg,bicep in [(1,24,35),(-1,19,29)]:
            for bone,base,end in [
                (leg,(1.48,-.13,-11.41),(1.03,.22,-7.36)),
                (leg+1,(1.79,.1,-15.76),(1.48,-.13,-11.41)),
                (bicep,(2.76,.35,-4.84),(1.72,.17,-2.48)),
                (bicep+1,(2.76,.35,-4.84),(3.76,-.06,-6.95))]:
                mask=q==bone
                d=(p[mask]-np.array(base)*[sign,1,1])*[-1,-1,1]
                axis=(np.subtract(end,base)*[-sign,-1,1])
                u=np.cross([0,1,0],axis)
                u/=np.linalg.norm(u)
                v=np.cross(axis,u)/np.linalg.norm(axis)
                pos[mask]=d@np.array([u*.103,v*.103,axis/(axis@axis)]).T
            mask=q==leg-1
            pos[mask]=(p[mask]-[sign*1.79,.1,-15.76])*[-.103,-.103,.103]
        for bone,base,length in [(0,-7.23,1),(3,-7.23,4.75),(4,-2.48,2.19),(5,-.29,1)]:
            mask=q==bone
            pos[mask,1]+=.019
            pos[mask,2]=(z[mask]-base)*(.103 if length==1 else 1/length)
        return pos
    k=j.copy()
    w=np.zeros(len(j))
    def blend(mask,b,c,r):
        j[mask]=np.broadcast_to(b,z.shape)[mask]
        k[mask]=np.broadcast_to(c,z.shape)[mask]
        w[mask]=np.clip(r[mask],0,1)
    blend(~arm,3,4,(z+2.9)/.85)
    blend(~arm&(z>-.95),4,5,(z+.95)/.64)
    blend(~arm&(z<-6),3,0,(-z-6.2)/1.1)
    blend(~arm&(z<-7),0,thigh,(-z-7.15)/1.35)
    blend(~arm&(z<-10),thigh,thigh+1,(-z-10.95)/.95)
    blend(~arm&(z<-14),thigh+1,thigh-1,(-z-15.15)/.82)
    blend(arm,upper,upper+1,(-z-4.45)/.78)
    blend(arm&(z>-3.1),3,upper,(a-1.42)/.55)
    return local(j),local(k),j,k,w

layers=[[],[],[]]
for name,p,f,color in geometry(np.load(sys.argv[1])):
    if 'täckhår' in name or 'Nitar' in name or 'Foder' in name or 'foder' in name:
        continue
    if 'Lister' in name and not any(k in name for k in ['gold','edge']):
        continue
    size=np.linalg.norm(np.ptp(p,axis=0))
    for level,density in reversed(list(enumerate([.25,.52,1]))):
        if size<.22/density:
            continue
        target=int(density*(5100 if name.startswith('0|') else 1800 if 'Huvud' in name else
                           1100 if name.startswith('hair') else min(1150,18+size**2*24)))
        if name.startswith("0|"):
            f=f[~np.all((abs(p[f,0])>3.32)&(p[f,2]<-6.95),axis=1)]
        if len(f)>target:
            p,f=fs.simplify(p.astype(float),f.astype('i'),target_count=target)
        # Small disconnected ornaments resist edge collapse. Weld subpixel seams.
        if len(f)>target*1.6:
            _,ids,back=np.unique(np.rint(p*density*16),axis=0,return_index=True,return_inverse=True)
            p=p[ids]
            f=back.reshape(-1)[f]
            f=f[np.all(np.diff(np.sort(f,axis=1),axis=1)>0,axis=1)]
            ids,back=np.unique(f,return_inverse=True)
            p,f=p[ids],back.reshape(-1,3)
        if len(f):
            layers[level].append((name,p,f,color))
for level,items in enumerate(layers):
    write(sys.argv[2]+'-'+str(level)+'.bin',items,77,bind)
