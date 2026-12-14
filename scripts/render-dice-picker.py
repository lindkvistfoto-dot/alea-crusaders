"""Render static picker art from the bowl's DiceBox meshes and numeral atlas.

Run at the repo root: blender -b --factory-startup --threads 4 -P scripts/render-dice-picker.py
The game does not need Blender, an extra renderer or a physics scene.
"""
import json
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
THEME = ROOT / "alea-dicebox-assets-v1.1.4/assets/dice-box/themes/default"
DEST = ROOT / "assets/dice-picker"
DICE = ("d4", "d6", "d8", "d10", "d20", "d100")
# DiceBox's bowl themeColor (#d8bd82), in linear RGB for Blender's shader.
def linear(channel):
    channel /= 255
    return ((channel + .055) / 1.055) ** 2.4

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 64
scene.cycles.use_denoising = False
scene.render.resolution_x = scene.render.resolution_y = 128
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 90
scene.view_settings.view_transform = "Standard"
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.31, .31, .31, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = .7

bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = "ORTHO"
scene.camera = camera

def light(location, power, size):
    bpy.ops.object.light_add(type="AREA", location=location)
    obj = bpy.context.object
    obj.data.energy = power
    obj.data.shape = "DISK"
    obj.data.size = size
    obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj

key = light((0, 0, 3), 250, 2.6)
fill = light((0, 0, 3), 80, 2.2)
material = bpy.data.materials.new("Bowl gold and DiceBox numerals")
material.use_nodes = True
nodes = material.node_tree.nodes
link = material.node_tree.links.new
shader = nodes["Principled BSDF"]
shader.inputs["Roughness"].default_value = .31
numbers = nodes.new("ShaderNodeTexImage")
numbers.image = bpy.data.images.load(str(THEME / "diffuse-dark.png"))
mix = nodes.new("ShaderNodeMixRGB")
mix.inputs[1].default_value = tuple(map(linear, (216, 189, 130))) + (1,)
mix.inputs[2].default_value = (.017, .014, .009, 1)
link(numbers.outputs["Alpha"], mix.inputs[0])
link(mix.outputs[0], shader.inputs["Base Color"])

def triplets(values):
    return [values[i:i+3] for i in range(0, len(values), 3)]

def axis(x, y, z):
    return Vector((x, z, y))

DEST.mkdir(parents=True, exist_ok=True)
for info in json.loads((THEME / "default.json").read_text())["meshes"]:
    name = info["name"]
    if name not in DICE:
        continue
    verts = [axis(*xyz) for xyz in triplets(info["positions"])]
    normals = [axis(*xyz).normalized() for xyz in triplets(info["normals"])]
    faces = []
    for a, b, c in triplets(info["indices"]):
        winding = (verts[b] - verts[a]).cross(verts[c] - verts[a]).dot(normals[a] + normals[b] + normals[c])
        faces.append((a, b, c) if winding >= 0 else (a, c, b))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.normals_split_custom_set_from_vertices(normals)
    uv = mesh.uv_layers.new()
    for poly in mesh.polygons:
        poly.use_smooth = True
        for slot in poly.loop_indices:
            vertex = mesh.loops[slot].vertex_index
            u, v = info["uvs"][vertex * 2:vertex * 2 + 2]
            uv.data[slot].uv = (u, v)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(material)

    direction = Vector((.45, -.88, .68)).normalized()
    camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    rotation = camera.rotation_euler.to_quaternion()
    view = [rotation.inverted() @ vertex for vertex in verts]
    mins = Vector(tuple(min(v[i] for v in view) for i in range(3)))
    maxs = Vector(tuple(max(v[i] for v in view) for i in range(3)))
    center = rotation @ ((maxs + mins) / 2)
    camera.location = center + direction * 5
    camera.data.ortho_scale = max(maxs.x - mins.x, maxs.y - mins.y) * 1.14
    for lamp, relative in [(key, (-2, 2.8, 3.2)), (fill, (2.5, .4, 2.3))]:
        lamp.location = center + rotation @ Vector(relative)
        lamp.rotation_euler = (center - lamp.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(DEST / f"{name}.webp")
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(obj, do_unlink=True)
