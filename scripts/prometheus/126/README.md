# Lyra MAX 126A

The two numbering sequences refer to different things. Lyra 08 is a studio
model. Lyra 40 is the combat rig and the low-cost bind mesh. This pass uses
the 08 portrait (face, neck, eyes, brows, lashes, selected hair guides and
hood) and restores the 33.5 costume and hands before vertex welding. The
hood lining is added in the exporter. Staff dimensions and the casting
palm match the existing 160-joint animation palette in lyra-40.bin.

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
