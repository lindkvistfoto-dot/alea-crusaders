"""Blender part of the MAX dice generator, called by build.py."""
import json
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector


def convert(p):
    # Pixi (glTF, Y up) to Blender (Z up).
    x, y, z = p
    return Vector((x, -z, y))


def material(name, rgb, metallic, roughness):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = roughness
    return m


def carve(data, tag):
    faces = data['faces']
    verts = list(map(convert, data['vertices']))
    radius, depth = data['bevel'], data['inradius']
    pts, ids, polygons, materials, smooth = [], {}, [], [], []

    def vertex_id(v):
        key = tuple(round(x, 6) for x in v)
        if key not in ids:
            ids[key] = len(pts)
            pts.append(v)
        return ids[key]

    def face(vs, mat=0, soft=False):
        row = [vertex_id(v) for v in vs]
        if len(set(row)) != len(row):
            return
        if soft and (vs[1]-vs[0]).cross(vs[2]-vs[0]).dot(vs[0]) < 0:
            row.reverse()
        polygons.append(row)
        materials.append(mat)
        smooth.append(soft)

    normals = [convert(o['normal']) for o in faces]
    for i, o in enumerate(faces):
        n = normals[i]
        v = convert(o['up'])
        u = v.cross(n)
        center = n*(depth*(1-radius)+radius)
        for col, group in data['plate'][str(o['value'])]:
            face([center+x*u+y*v+z*n for x, y, z in group], col)

    # Offset a smaller polyhedron, sweeping the face normals around the
    # edges and rounding the corner fans onto the same spherical bevel.
    core = [(1-radius)*x for x in verts]

    def pos(j, n):
        return core[j] + n*radius

    steps = 12
    for i, n in enumerate(normals):
        for b in normals[:i]:
            edge = [j for j, v in enumerate(verts) if abs(v.dot(n)-depth) < .00001
                    and abs(v.dot(b)-depth) < .00001]
            if len(edge) != 2:
                continue
            a, z = edge
            for k in range(steps):
                e = n.lerp(b, k/steps).normalized()
                f = n.lerp(b, (k+1)/steps).normalized()
                face([pos(a, e), pos(z, e), pos(z, f), pos(a, f)], 0, True)
                for j in (a, z):
                    pole = verts[j].normalized()
                    for ring in range(4):
                        row = [pos(j, e.lerp(pole, ring/4).normalized()),
                               pos(j, f.lerp(pole, ring/4).normalized()),
                               pos(j, f.lerp(pole, (ring+1)/4).normalized())]
                        if ring < 3:
                            row.append(pos(j, e.lerp(pole, (ring+1)/4).normalized()))
                        face(row, 0, True)
    label = 'T100 · 10 graverade fasetter' if tag.startswith('t100') else 'Graverade fasetter'
    mesh = bpy.data.meshes.new(label)
    mesh.from_pydata(pts, [], polygons)
    mesh.materials.append(material('Emerald', (.01, .22, .102), .05, .17))
    mesh.materials.append(material('Gold', (.94, .56, .14), .88, .21))
    mesh.materials.append(material('Groove', (.002, .026, .012), .03, .22))
    for i, f in enumerate(mesh.polygons):
        f.material_index = materials[i]
        f.use_smooth = smooth[i]
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.000002)
    if not all(e.is_manifold and e.is_contiguous for e in bm.edges):
        raise ValueError(f'{tag}: open edge or inconsistent face orientation')
    if len(bm.verts)-len(bm.edges)+len(bm.faces) != 2 or bm.calc_volume(signed=True) <= 0:
        raise ValueError(f'{tag}: unexpected mesh topology')
    print(tag, len(bm.verts), 'vertices,', len(bm.faces), 'faces, manifold')
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return bpy.data.objects.new(tag, mesh)


def export(source, output, keep):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obj = carve(json.loads(source.read_text()), source.stem)
    bpy.context.scene.collection.objects.link(obj)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if keep:
        bpy.ops.wm.save_as_mainfile(filepath=str(output / (source.stem+'.blend')))
    bpy.ops.export_scene.gltf(filepath=str(output / (source.stem+'.glb')),
                              export_format='GLB', use_selection=True,
                              export_yup=True, export_cameras=False, export_lights=False)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:]
    for filename in args[2:]:
        export(Path(filename), Path(args[0]), args[1] == 'yes')
