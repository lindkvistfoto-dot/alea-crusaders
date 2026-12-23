# PROMETHEUS 94 · Astrid MAX

Select **3D · Astrid MAX** in the DEV map or open
`/dev-tests/prometheus-89/index.html?mode=max3d` for the isolated eight-actor trial.
Compare with Film at the same camera, output dimensions and refresh policy.
Always report cold load separately from steady rendering. Software rendering
can verify a pose but cannot qualify a hardware performance run.

The full evaluated character has 3,531,858 triangles. The existing equipped
shield adds 2,064. All 48,484 authored curves, including brows and lashes,
are drawn as camera-facing ribbons with 3,177,654 samples, adding 6,258,340
triangles. The sum for a shielded character is 9,792,262. The source .blend
is private and is never deployed. Real-time shading approximates Cycles with
baked vertex colours, real-time lights and strand shaders. Skinning uses the
existing four-influence rig. Motion and expression tracks use all 193 frames.
The export keeps mesh topology regardless of camera distance. Compressed
transfer size is much smaller than decoded geometry and GPU buffers.

## Rebuild

From the repository root with Blender 4.3.2, Python, NumPy, SciPy and
fast-simplification 0.2.0 (imported by the shared 87 module, unused for MAX
mesh reduction), set ASTRID to the path of the original Astrid_86.blend.
Run each extraction in a fresh Blender process. No scene is saved.

```bash
set -eu
export OPENBLAS_NUM_THREADS=1
work=$(mktemp -d)
scripts=scripts/prometheus/94
extract_astrid() {
  script=$1
  shift
  blender -b --disable-autoexec "$ASTRID" --python-exit-code 1 --python "$scripts/$script.py" -- "$@"
}
extract_astrid extract-max "$work/full.npz"
extract_astrid bake-max "$work/color.npz"
extract_astrid extract-shapes "$work/full.npz" "$work/shapes.npz" "$work/curves.json"
extract_astrid pack-hair "$work/raw.npz"
extract_astrid extract-hair-motion "$work/sway.npz"
python3 "$scripts/pack-max.py" "$work/full.npz" "$work/color.npz" "$work/shapes.npz" "$work/body"
python3 "$scripts/pack-hair.py" "$work/full.npz" "$work/raw.npz" "$work/hair"
python3 "$scripts/pack-hair-motion.py" "$work/sway.npz" "$work/hair"
python3 "$scripts/publish-assets.py" "$work/body" "$work/hair" features/map/prometheus/astrid-max
npx vitest run tests/max-*.test.js
```

Review the generated curves in max-expression.js and content-addressed
files against the manifest. Remove obsolete unreferenced chunks from the
change only after confirming the new manifest and model pass the tests.
