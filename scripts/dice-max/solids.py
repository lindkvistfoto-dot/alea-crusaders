"""Regular polyhedra for ARCANE MAX, in Pixi coordinates."""
from itertools import permutations, product
from math import cos, sin, sqrt, pi

import numpy as np
from scipy.spatial import ConvexHull

# T4 numbers belong to vertices, in the order returned by vertices(4).
T4_TIPS = (4, 2, 1, 3)


def unit(v):
    return v / np.linalg.norm(v)


def vertices(sides):
    if sides == 8:
        return np.vstack([np.eye(3), -np.eye(3)])
    points = list(product((-1, 1), repeat=3))
    if sides == 4:
        points = [v for v in points if np.prod(v) > 0]
    elif sides == 12:
        phi = (1 + sqrt(5)) / 2
        points.extend(np.roll((0, a/phi, b*phi), k) for a, b in product((-1, 1), repeat=2)
                      for k in range(3))
    elif sides not in (3, 6):
        raise ValueError(f"No regular die for T{sides}")
    return np.array(points) / sqrt(3)


def numbers(sides, normals, incidence):
    # Each T4 result is keyed by the face resting on the table. The apex
    # is the only vertex missing from that face.
    if sides == 4:
        return [T4_TIPS[mask.argmin()] for mask in incidence.T]
    pairs = []
    for i, n in enumerate(normals):
        j = int(np.argmin(normals @ n))
        if j > i:
            pairs.append((i, j))
    if sides == 3:
        nums = [3, 2, 1]
    else:
        nums = [sides, *range(2, sides // 2 + 1)]
    # Keep the largest value facing the camera. Among all layouts with
    # complementary opposite faces, balance adjacent values at the corners.
    candidates = []
    for order in permutations(nums[1:]):
        for reverse in product((False, True), repeat=len(order)):
            layout = [0] * len(normals)
            for (a, b), value, flip in zip(pairs, (sides, *order), (False, *reverse)):
                if flip:
                    a, b = b, a
                layout[a] = value
                layout[b] = sides + 1 - value
            candidates.append(layout)
    deviations = (np.array(candidates) * 2 - (sides + 1)) @ incidence.T
    best = np.lexsort(((deviations**2).sum(axis=1), abs(deviations).max(axis=1)))[0]
    return candidates[best]


def solids(sides):
    verts = vertices(sides)
    equations = ConvexHull(verts).equations
    dist = float(-equations[0, 3])
    bevel = {3: .078, 4: .068, 6: .078, 8: .058, 12: .049}[sides]
    depth = round(dist*(1 - bevel) + bevel - .006, 8)
    normals = np.unique(equations[:, :3].round(12), axis=0)
    assert len(normals) == (6 if sides == 3 else sides)
    n = normals[np.argmax(normals[:, 2])]
    v = np.array([0., 1., 0.]) if sides in (3, 6) else unit(
        verts[np.where(verts @ n > dist - 1e-8)[0][0]] - n*dist)
    basis = np.array([np.cross(v, n), v, n])
    verts, normals = verts @ basis.T, normals @ basis.T
    normals = np.array(sorted(normals, key=lambda a: tuple(-a[::-1].round(9))))
    incidence = verts @ normals.T > dist - 1e-8
    nums = numbers(sides, normals, incidence)
    rows = []
    for i, (n, num) in enumerate(zip(normals, nums)):
        face = verts[incidence[:, i]]
        if sides in (3, 6):
            v = np.array([0., 0., -n[1]]) if abs(n[1]) > .99 else np.array([0., 1., 0.])
        else:
            top = max(face, key=lambda p: tuple(p[[1, 0]].round(9)))
            v = unit(top - dist*n)
        plate = face @ np.array([np.cross(v, n), v]).T * (1 - bevel)
        plate = plate[np.argsort(np.arctan2(plate[:, 1], plate[:, 0]))]
        if i == 0:
            template = plate
        assert np.allclose(plate, template)
        rows.append(dict(normal=n.round(10).tolist(), up=v.round(10).tolist(),
                         value=num, goldDepth=depth))
    return verts, rows, template, dist, bevel


def percentile(tens):
    """Reuse the T10 MAX pentagonal trapezohedron. Opposites sum to 90 or 9."""
    height, radius, bevel = 1.078, .941, .043
    half_ring = height * np.tan(pi/10)**2
    angle = np.arctan(radius / (height + half_ring))
    dist = float(height * sin(angle))
    depth = round(dist*(1 - bevel) + bevel - .006, 8)
    verts = np.array([[radius*cos(j*pi/5), radius*sin(j*pi/5), -(-1)**j*half_ring]
                      for j in range(10)] + [[0., 0., height], [0., 0., -height]])
    normals = np.array([[cos(j*pi/5)*cos(angle), sin(j*pi/5)*cos(angle), (-1)**j*sin(angle)]
                        for j in range(10)])
    v = unit(verts[10] - dist*normals[0])
    basis = np.array([np.cross(v, normals[0]), v, normals[0]])
    verts, normals = verts @ basis.T, normals @ basis.T
    nums = [i*(10 if tens else 1) for i in [0, 3, 8, 5, 2, 9, 6, 1, 4, 7]]
    rows = []
    for j, n in enumerate(normals):
        face = verts[[10 + j%2, (j-1)%10, j, (j+1)%10]]
        v = unit(face[0] - dist*n)
        plate = face @ np.array([np.cross(v, n), v]).T * (1 - bevel)
        if j % 2:
            plate = plate[[0, 3, 2, 1]]
        if not j:
            template = plate
        assert np.allclose(plate, template)
        assert np.allclose(face @ n, dist)
        assert nums[(j+5)%10] + nums[j] == (90 if tens else 9)
        rows.append(dict(normal=n.round(10).tolist(), up=v.round(10).tolist(),
                         value=nums[j], goldDepth=depth))
    return verts, rows, template, dist, bevel


def lettering(text):
    """Centered outlines for the same lining figures on every die."""
    from inlay import Pen, font

    loops = []
    x = 0
    for ch in text:
        pen = Pen()
        font.getGlyphSet()[font.getBestCmap()[ord(ch)]+'.lf'].draw(pen)
        contours = np.concatenate(pen.loops)
        lo, hi = contours.min(axis=0), contours.max(axis=0)
        loops.extend(loop+[x-lo[0], -lo[1]] for loop in pen.loops)
        x += hi[0]-lo[0]+53
    size = np.concatenate(loops).max(axis=0)
    return [loop-size/2 for loop in loops], size


def numeral(loops, scale, offset, up=None):
    from inlay import read, xor, buf, poly

    base = read(b'POLYGON EMPTY')
    for loop in loops:
        contour = loop*scale
        if up is not None:
            contour = contour @ np.array([[up[1], -up[0]], up])
        base = xor(base, buf(poly(contour+offset), 0, 2))
    return base


def compass(long, diagonal, short, width=1.):
    star = []
    for j in range(16):
        r = long if j % 4 == 0 else diagonal if j % 2 == 0 else short
        star.append([width*r*cos(j*pi/8), r*sin(j*pi/8)])
    return star


def tip_glyphs(face, verts):
    """Every incident face carries the same number upright towards its tip."""
    from inlay import buf, union, poly, simp

    v = np.array(face['up'])
    axes = np.stack([np.cross(v, face['normal']), v])
    stamp = simp(buf(poly(compass(.074, .039, .020)), .0014, 2), .00045)
    marks = []
    for value, vertex in zip(T4_TIPS, verts):
        if value == face['value']:
            continue  # the opposite vertex lies off this plate
        up = unit(axes @ vertex)
        marks.append(dict(value=value, up=unit(up @ axes).round(10).tolist()))
        loops, (_, h) = lettering(str(value))
        # This radius keeps the bevel on the 2 clear of the satin shader's
        # flat-gold depth band after the renderer packs its normals.
        digit = numeral(loops, np.array([1.055, 1])*(.311/h), .408*up, up)
        stamp = union(stamp, simp(buf(digit, .00225, 3), .00054))
    return marks, stamp


def glyphs(i, sides):
    """Reuse the T10's recesses, sizing the engraving for each flat area."""
    from inlay import buf, union, poly, simp

    percent = sides in ('t100-tens', 't100-ones')
    critical = i == (0 if percent else sides)
    loops, (w, h) = lettering(f"{i:02}" if sides == 't100-tens' else str(i))
    # Height, baseline offset, compass height, ornament scale.
    height, offset, emblem, scale = {
        3: (.55, -.092, .352, 1.10),
        6: (.55, -.092, .352, 1.10),
        8: (.46, -.080, .325, 1.00),
        12: (.49 if i < 10 else .433, -.078, .320, 1.00),
        't100-ones': (.484, -.129, .306 if critical else .278, 1.0),
        't100-tens': (.420, -.129, .306 if critical else .278, 1.0),
    }[sides]
    sy = height / h
    sx = min((.52 if percent else .555)/w, sy*1.04)
    if i in (6, 9):
        offset += .025 if percent else .016
    base = numeral(loops, [sx, sy], [0, offset])

    # Each 6 or 9 carries a separate gold bar. The maximum retains its
    # compass rose even on the T6 where both marks must fit on one face.
    if i in (6, 9):
        line_y = offset - height/2 - (.065 if percent else .056)
        base = union(base, poly(np.array([[-.114, 0], [0, .012], [.114, 0], [0, -.012]])
                                * scale + [0, line_y]))

    def jewel(xy):
        return poly(np.array(xy)*scale + [0, emblem])
    if critical:
        base = union(base, jewel(compass(.106, .047, .024, .81)))
        for sign in (-1, 1):
            x = sign*.118
            base = union(base, jewel([[x-.009, -.041], [x, -.017],
                                     [x+.009, -.041], [x, -.065]]))
    else:
        base = union(base, jewel([[0, .070], [.026, 0], [0, -.066], [-.026, 0]]))
    return simp(buf(base, .0017, 3), .00065)
