"""Fit Evalin 07 adventure gear to Evalin 42's metre-scale bind pose.

The pinned source has no armature. Use its object groups and anatomical
landmarks so that a feather touching the belt cannot pick up a hip weight.
The same field binds each garment and its piping, stitches and fasteners.
"""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def body(i, p, n):
    """Return bind positions, normals, four palette indices and weights.

    Input is Blender world space. As for the portrait, reverse the face
    winding in the caller because studio -Y becomes the rig's +Y.
    """
    x, y, z = p.astype(float).T
    right = (x < 0).astype(np.int32)
    sign = 1 - 2*right
    side = 17*right  # index offset for the rig's paired limbs
    hand = 11 <= i <= 14
    arm = (hand or 42 <= i <= 113 or 268 <= i <= 273 or 475 <= i <= 482 or i in (513, 514)
           or 662 <= i <= 684)
    leg = (9 <= i <= 36 and not hand or 114 <= i <= 199 or 348 <= i <= 353
           or 366 <= i <= 369 or 649 <= i <= 660)
    skirt = 583 <= i <= 648

    def align(h):
        # Waist joint t2 is at 0.673 m, chest r at 0.831 m. Bring the
        # trousers, webbing and cuffs around the bent knees at z=0.328.
        sx = sy = .1
        dx = 0.
        dy = -.022*smooth(4.5, 7.6, h)
        height = .108*h + .031*smooth(2.8, 5.85, h)
        if arm:
            # Follow the line of the forearm to the wrist. The hand is
            # centred around the original grip, not the shaft's rest mesh.
            wrist = smooth(6.5, 5., h)
            sx = .1-.025*wrist
            sy = .1-.029*wrist
            dx = .020*wrist
            dy = -.022*smooth(6.4, 7.6, h) + .001*wrist
            height += (.527+.081*(h-4.95)-height)*wrist
        elif leg or skirt:
            foot = smooth(1.55, .55, h)
            # Scale the sole about b0/b1. The middle toe must clear the
            # ground even at maximum forward pitch during parry recoil.
            sx = sy = .1-.0235*foot
            dx = .035*foot
            dy -= .0022*foot
            dy += .026*smooth(1.2, 3.05, h)*smooth(4.75, 3.05, h)
            height += .001*foot
        return sx, sy, x*sx + sign*dx, -y*sy + dy, height

    sx, sy, u, v, h = align(z)
    pos = np.column_stack((u, v, h))
    # Inverse transpose of the local fit, including the shear at the elbow.
    _, _, du, dv, dh = align(z+.0001)
    nx, ny = n[:, 0]/sx, -n[:, 1]/sy
    nz = (.0001*n[:, 2] - (du-u)*nx - (dv-v)*ny)/(dh-h)
    normal = np.column_stack((nx, ny, nz))
    normal /= np.maximum(1e-10, np.linalg.norm(normal, axis=1, keepdims=True))

    joints = np.zeros((len(p), 4), dtype=np.uint8)
    weights = np.zeros((len(p), 4), dtype=np.float32)

    def skin(*pairs):
        for k, (bone, weight) in enumerate(pairs):
            joints[:, k] = bone
            weights[:, k] = weight

    if hand:
        # Keep the scales glued to their skin. Work along the palm, using
        # the two neighbouring finger tracks and a separate opposing thumb.
        wrist = smooth(4.8, 5.32, z)
        thumb = smooth(2.34, 2.12, abs(x))*smooth(1.05, 1.4, -y)
        bend = smooth(4.55, 4.07, z)
        finger = np.clip((-y-.8)*4.5, 0., 3.)
        near = np.minimum(finger.astype(int), 2)
        f = bend*(1.-thumb)
        skin((11+side, 1.-wrist-f-.24*bend*thumb),
             (19+side+near, f*(1.-finger+near)),
             (20+side+near, f*(finger-near)), (23+side, .24*bend*thumb))
        # Forearm replaces the fourth influence above the knuckles.
        joints[wrist > 0, 3] = 10+side[wrist > 0]
        weights[wrist > 0, 3] = wrist[wrist > 0]
    elif arm:
        chest = smooth(7.47, 8.44, z)*smooth(2.13, 1.11, abs(x))
        upper = smooth(5.96, 6.78, z)
        wrist = smooth(5.32, 4.8, z)
        skin((2, chest), (9+side, upper-chest),
             (10+side, 1.-upper-wrist), (11+side, wrist))
    elif leg:
        shoe = smooth(.97, .44, z)
        shin = smooth(3.64, 2.57, z)
        # Bind the coincident vertices at the crotch to the same pelvis.
        thigh = smooth(5.65, 4.07, z)*smooth(0., .51, abs(x))
        skin((0, (1.-shin)*(1.-thigh)), (12+side, (1.-shin)*thigh),
             (14+side, shin-shoe), (15+side, shoe))
    elif skirt:
        # Follow the advancing leg. Blend across the overlapping centre
        # panel, retaining secondary motion from the front/back hem tracks.
        left = smooth(-.5, .5, x)
        drape = smooth(5.67, 3.64, z)
        hem = np.where(y < 0, 51, 52)
        skin((0, 1.-drape), (12, .87*drape*left),
             (29, .87*drape*(1.-left)), (hem, .13*drape))
    elif 483 <= i <= 489:
        neck = .28*smooth(7.98, 8.83, z)
        fold = .42*smooth(.59, 1.43, y)*smooth(8.35, 7.42, z)
        skin((2, 1.-neck-fold), (3, neck), (57, fold))
    elif 531 <= i <= 574:
        skin((0, 1.))
    else:
        waist = smooth(4.98, 5.7, z)
        chest = smooth(6.39, 7.76, z)
        skin((0, 1.-waist), (1, waist-chest), (2, chest))

    return pos.astype('f'), normal.astype('f'), joints, weights


def curl(p, n):
    # The 42 finger joints close the knuckles. Curve the two distal
    # phalanges around the shaft as well, moving skin and scales together.
    # This additional bind-space target has zero weight during release.
    radius = .033
    arc = np.maximum(0., .469-p[:, 2])/radius
    c, s = np.cos(arc), np.sin(arc)
    reach = radius-(p[:, 0]+.215)
    dp = np.zeros_like(p)
    dp[:, 0] = reach*(1.-c)
    dp[:, 2] = radius*arc-reach*s
    # Inverse transpose of the local bend, with unit normals at both ends.
    x, _, z = n.T
    z = np.where(arc > 0., z*radius/np.maximum(reach, .005), z)
    normal = np.column_stack((c*x-s*z, n[:, 1], s*x+c*z))
    normal /= np.maximum(1e-10, np.linalg.norm(normal, axis=1, keepdims=True))
    return dp, normal-n
