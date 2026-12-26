# Lyra MAX 126A and 127A–C

The two numbering sequences refer to different things. Lyra 08 is a studio
model. Lyra 40 is the combat rig and the low-cost bind mesh. This pass uses
the 08 portrait (face, neck, eyes, brows, lashes, selected hair guides and
hood) and restores the 33.5 costume and hands before vertex welding. The
hood lining is added in the exporter. Staff dimensions and the casting
palm match the existing 160-joint animation palette in lyra-40.bin.

## Portrait 127A–C

The 126A export was reproduced byte for byte before adjustment. Lyra 08
has 399,488 head and neck triangles. The eyelids are part of the skin.
Like Astrid MAX, both eyes together have 92,160 triangles and separate
transparent corneas add 21,504. The rest of the two models differs,
including Astrid’s 6,258,340 strand triangles. Total counts alone are
not a measure of portrait detail.

The studio iris, sclera and pupil are now sampled in linear colour before
lighting. The colour multipliers in pack.py compensate for the scene lighting.
The transparent layer uses the same eye joints but casts no shadow and is
excluded from hit pulses. The reflection depends on the light and view.
There is no resting eye emission or spell-driven eye effect.

The reference image projected by 03 • Ansiktsfärg contains fixed shading.
Bake the skin a second time without that projection and jaw compensation.
Blend locally under the cheekbones and on the lips, keeping the original
vertex positions, weights and index buffers. The lip shader uses the same
studio-to-bind transform as the exporter.

## Rebuild

Use the original Lyra_08.blend (SHA-256
67840531b3eefe63fa999928ed3dc339a486d9c0a7ad879edb768a9ff8a593ac)
and PROMETHEUS_33_5_Projekt/Kallkod/a33 from the project archive.
The body exporter checks source digests before running the original model
generator. Use Blender 4.3.2, Node, Python with NumPy and SciPy. Run from
the repository root with a fresh work directory outside the repository.

```sh
blender -b --factory-startup --disable-autoexec "$STUDIO/Lyra_08.blend" --python-exit-code 1 -P scripts/prometheus/126/extract.py -- "$WORK"
node scripts/prometheus/126/body.cjs "$A33" "$WORK/body"
OPENBLAS_NUM_THREADS=1 python scripts/prometheus/126/pack.py "$WORK" "$WORK/lyra-max"
```

Replace the complete features/map/prometheus/lyra-max directory with the
generated directory, including its manifest. Each array in batches must
be joined in order before gzip decompression. Different bake and compressor
versions can change the hashes. Run tests/max-lyra.test.js and the full
eight-actor trial in tests/max-astrid.test.js together.

## Review

Compare MAX and Film at the same camera angle in Bystrid. Check head turns,
walking, the contact of the hood with the shawl, staff strikes, handheld
spell light and camera-only injury highlighting. The cloak, boots and belt
use the animated costume from 33.5. The face is bound to the rig but does
not include new expression clips. Film and lower settings retain Lyra 40.
