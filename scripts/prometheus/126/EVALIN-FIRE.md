# PROMETHEUS 126B and 126C

The existing max3d setting selects the MAX variants on the board and
second camera. Keep Film and lighter presets independent of these assets.

## Evalin

Use the locked Evalin_07_Last.blend, SHA-256
518276c3a3e19137fbe74fce1d3788a6b76030a3e122c595d371d260fbbf5aa2.
The script checks the file because the bind and material tables refer
to its original Blender object indices. Use Blender 4.3.2 and Python
with NumPy and SciPy. Start with empty work and output directories.

```sh
blender -b --factory-startup --disable-autoexec "$STUDIO/Evalin_07_Last.blend" --python-exit-code 1 -P scripts/prometheus/126/extract_evalin.py -- "$WORK"
OPENBLAS_NUM_THREADS=1 python3 scripts/prometheus/126/pack_evalin.py "$WORK" "$OUT"
```

The exporter reads 449 evaluated meshes and bevelled costume curves,
including the feather vanes, stitching and hardware. It excludes the
studio floor, hidden training clothes, lights and cameras. Feather
pigment and amber irises come from the original point attributes.
Fine fibres use a bind-space shader in place of Blender's separate
hair curves. The beak, lids, skin, hands, feet and major cloth panels
use sampled studio pigmentation. Trim uses the mid-tones of the
original colour ramps. Lighting and reflections come from Pixi.

The 07 figure has no combat armature. evalin_body.py fits it to the
68-joint Evalin 42 bind frame in metres. pack_evalin.py fits the skull,
jaw, eyes, brows, throat and crests. The existing 42 sampler supplies
the palette, including mirrored poses, gait, reaction and throws.
A distal finger target follows the existing grip weight on both skin
and scales. The spear is still the separate 2,580-triangle Film attachment.

The output directory replaces features/map/prometheus/evalin-max as
a complete set. There are 9,702,996 body triangles in 16 surface groups.
The A94M decoder checks 68 joint slots for Evalin, 160 for Lyra and 76
for Astrid. Each compressed stream is cut into content-addressed blocks
for transport. Only the completed CPU data is cached. When camera loads
overlap, the first reader owns the stream. If it is cancelled the other
view can retry. Each camera keeps its own GPU resources and pose.

## Fire elemental

The 41 rig retains its 112 joints, eight clips and ten facial morphs.
The MAX pass uses its authored zones, colours and skinning weights.
Currents and heat variations are calculated in bind space. One additional
mesh carries 126 animated flame tongues with depth testing and additive
blending. They follow the summon and dissolve envelope. Lamp strength,
radius, token scale and marker coordinates use the original pose.
There are 155,048 triangles including the 42,336 new ones.

## Verification

```sh
npx vitest run tests/max-evalin.test.js tests/max-fire.test.js tests/max-lyra.test.js tests/max-astrid.test.js
```

The eight-actor trial counts visible geometry separately from draw passes.
For hardware measurements, record cold loading and steady frame times
separately. Check the second camera during a mirrored throw, a hit and
a summon on a physical client.
