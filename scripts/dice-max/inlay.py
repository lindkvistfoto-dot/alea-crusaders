"""Planar Cormorant Garamond inlays with bevels, before projection onto the die."""
import ctypes as ct
from ctypes.util import find_library
import json
import math
import os

from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
import numpy as np


class Pen(BasePen):
    """Subdivide curves at a constant error in font units."""
    def __init__(self):
        super().__init__(None)
        self.loops = []

    def _moveTo(self, p):
        self.pts = [np.array(p)]

    def _lineTo(self, p):
        self.pts.append(np.array(p))

    def _qCurveToOne(self, a, b):
        p = self.pts[-1]
        a, b = np.array(a), np.array(b)
        steps = max(2, int(math.sqrt(np.linalg.norm(p+b-2*a)/2.0))+1)
        for t in np.arange(1, steps+1)/steps:
            self.pts.append(p*(1-t)**2 + 2*a*t*(1-t) + b*t**2)

    def _closePath(self):
        self.loops.append(np.array(self.pts))


# Use the full font. The WOFF subset in the UI omits the lining figures.
font = TTFont(os.environ.get('DICE_FONT', 'CormorantGaramond_700Bold.ttf'))
geos = ct.CDLL(find_library('geos_c') or 'libgeos_c.so.1')
P, S, I, D = ct.c_void_p, ct.c_char_p, ct.c_int, ct.c_double
geometries = []


def function(name, result, *args):
    f = getattr(geos, name)
    f.restype = result
    f.argtypes = args
    return f


def geometry(name, *args):
    f = function(name, P, *args)

    def make(*values):
        value = f(*values)
        if not value:
            raise ValueError(f"{name} could not create geometry")
        geometries.append(value)
        return value

    return make


function('initGEOS', None, P, P)(None, None)
destroy = function('GEOSGeom_destroy', None, P)
free = function('GEOSFree', None, P)
read = geometry('GEOSGeomFromWKT', S)
geojson = function('GEOSGeoJSONWriter_writeGeometry', P, P, P, I)
writer = function('GEOSGeoJSONWriter_create', P)()
diff = geometry('GEOSDifference', P, P)
union = geometry('GEOSUnion', P, P)
xor = geometry('GEOSSymDifference', P, P)
simp = geometry('GEOSTopologyPreserveSimplify', P, D)
cdt = geometry('GEOSConstrainedDelaunayTriangulation', P)
buf = geometry('GEOSBuffer', P, D, I)


def get(shape):
    raw = geojson(writer, shape, 0)
    if not raw:
        raise ValueError("Invalid GEOS geometry")
    try:
        return json.loads(ct.string_at(raw))
    finally:
        free(raw)


def poly(points):
    ring = ','.join('%.9f %.9f' % tuple(p) for p in [*points, points[0]])
    return read(f'POLYGON(({ring}))'.encode())


def points(shape):
    data = get(shape)
    polygons = data['coordinates']
    if data['type'] == 'Polygon':
        polygons = [polygons]
    return {tuple(p) for polygon in polygons for loop in polygon for p in loop}


def plate_mesh(plate, glyph):
    """One closed face. Material indices 0,1,2 are the stone, gold and groove."""
    triangles = []

    def band(outer, inner, high, low, material):
        rim = points(outer)
        region = diff(outer, inner) if inner else outer
        for f in get(cdt(region))['geometries']:
            xyz = np.array([[x, y, high if (x, y) in rim else low]
                            for x, y in f['coordinates'][0][:3]])
            determinant = np.linalg.det(xyz[1:, :2] - xyz[0, :2])
            if abs(determinant) < 1e-12:
                continue
            if determinant < 0:
                xyz = xyz[::-1]
            triangles.append([material, xyz.round(8).tolist()])

    try:
        outer = simp(buf(glyph, .0106, 3), .00072)
        inner = simp(buf(glyph, .003, 2), .00061)
        center = simp(buf(glyph, -.004, 2), .00062)
        # All plates are convex and counterclockwise. Verify that even the
        # broadest character and the compass tips stay on the flat surface.
        pts = np.array(list(points(outer)))
        d = np.roll(plate, -1, axis=0) - plate
        clearance = ((pts[:, None, 1] - plate[:, 1])*d[:, 0]
                     - (pts[:, None, 0] - plate[:, 0])*d[:, 1]) / np.linalg.norm(d, axis=1)
        if clearance.min() <= 0:
            raise ValueError("Engraving extends into the edge bevel")
        band(poly(plate), outer, 0, 0, 0)
        band(outer, inner, 0, -.010, 2)
        band(inner, glyph, -.010, -.014, 2)
        band(glyph, center, -.014, -.006, 1)
        band(center, None, -.006, -.006, 1)
        return triangles
    finally:
        for allocated in geometries:
            destroy(allocated)
        geometries.clear()
