"""Bake the 77 fitting pose into two-joint map skins. All anchors in studio units."""
import sys
from psk1 import write
from astrid_bind import bind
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
