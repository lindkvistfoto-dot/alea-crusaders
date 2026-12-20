"""Astrid 77 in studio units, shared by PSK1 and PSK2 exporters."""
import numpy as np


def frames():
    for sign,leg,bicep in [(1,24,35),(-1,19,29)]:
        for bone,base,end in [
                (leg,(1.48,-.13,-11.41),(1.03,.22,-7.36)),
                (leg+1,(1.79,.1,-15.76),(1.48,-.13,-11.41)),
                (bicep,(2.76,.35,-4.84),(1.72,.17,-2.48)),
                (bicep+1,(2.76,.35,-4.84),(3.76,-.06,-6.95))]:
            axis=(np.subtract(end,base)*[-sign,-1,1])
            u=np.cross([0,1,0],axis)
            u/=np.linalg.norm(u)
            v=np.cross(axis,u)/np.linalg.norm(axis)
            length=np.linalg.norm(axis)
            yield bone,np.array(base)*[sign,1,1],np.array([u,v,axis/length]).T,length


def bind(p,name,detail=False):
    x,y,z=p.T
    # Studio faces -Y. The fight faces +Y, sword on Astrid's right.
    s=np.where(x>0,1,-1)
    a=np.abs(x)
    arm=(a>1.55+np.maximum(0,-z-3)*.33)&(z<-1.42)&(z>-8.7)
    if 'Axel' in name or 'lamell' in name:
        arm[:]=True
    if 'hair|' in name:
        arm[:]=False
    # In the detail mesh bracer studs and trim are separate islands.
    # Classify them with their bracer, not a threshold across the wrist.
    if detail:
        idx=int(name.split('|')[0]) if not name.startswith('hair') else -1
        if 156<=idx<=165 or 171<=idx<=180:
            arm[:]=True
        elif 186<=idx<=199:
            arm[:]=(a>2.)&(z>-8.)
        elif idx==0:
            arm[:]=(a>1.55+np.clip((-z-3)*.25,0,.7))&(z<-1.42)&(z>-8.7)
        else:
            arm[:]=False
    upper=np.where(s>0,35,29)
    thigh=np.where(s>0,24,19)
    j=np.where(z>-1.6,4,np.where(z>-6.7,3,np.where(z>-11.4,thigh,thigh+1)))
    j=np.where(arm,upper,j)
    # A joint transform is encoded as two local coordinates and a blend.
    # The third column of a segment matrix carries its animated length.
    def local(q):
        pos=np.column_stack((-x,-y,z))*.103
        for bone,base,axes,length in frames():
            mask=q==bone
            d=(p[mask]-base)*[-1,-1,1]
            pos[mask]=(d@axes)*[.103,.103,1/length]
        for sign,leg in [(1,24),(-1,19)]:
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
    if not detail:
        return local(j),local(k),j,k,w
    if 115<=idx<=136:
        mask=(a<.87)&(z<-6.)
        blend(mask,3,0,(-z-6.2)/.82)
        p[mask,1]+=np.sign(p[mask,1])*np.clip((-z[mask]-6.)*.115,0,.62)
    if 40<=idx<=88:
        blend(np.ones(len(a),bool),3,upper,(a-1.42)/.92)
    if idx>=255:
        blend(np.ones(len(a),bool),3,3,z*0)
    return local(j),local(k),j,k,w
