"""Generate the seven new T10 MAX companion meshes and their glTF face metadata.

Requirements: Python 3, numpy, scipy, fonttools, GEOS C (3.13), Blender 4.3.
Use the full Cormorant Garamond 700 Bold TTF with lining figures (.lf).
Example:
DICE_FONT=/path/to/CormorantGaramond_700Bold.ttf python build.py --out ./models
"""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from solids import glyphs, percentile, solids, tip_glyphs

MODELS = ['t3', 't4', 't6', 't8', 't12', 't100-tens', 't100-ones']


def model(tag):
    from inlay import plate_mesh

    if tag.startswith('t100'):
        sides = tag
        vertices, rows, plate, distance, bevel = percentile(tag == 't100-tens')
    else:
        sides = int(tag[1:])
        vertices, rows, plate, distance, bevel = solids(sides)
    cuts = {}
    for row in rows:
        value = row['value']
        if value in cuts:
            continue
        if sides == 4:
            row['marks'], stamp = tip_glyphs(row, vertices)
        else:
            stamp = glyphs(value, sides)
        cuts[value] = plate_mesh(plate, stamp)
    return dict(vertices=vertices.tolist(), faces=rows, inradius=distance, bevel=bevel, plate=cuts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path.cwd())
    parser.add_argument('--model', action='append', choices=MODELS,
                        help='Generate only this die, repeat for more. Defaults to all.')
    parser.add_argument('--blend', action='store_true', help='Keep the source Blender files too.')
    args = parser.parse_args()
    output = args.out.resolve()
    output.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory() as work:
        sources = []
        metadata = {}
        for tag in args.model or MODELS:
            source = Path(work)/(tag+'.json')
            data = model(tag)
            source.write_text(json.dumps(data))
            sources.append(source)
            metadata[tag] = data['faces']
        subprocess.run(['blender', '--factory-startup', '-b', '-t', '2', '--python-exit-code', '1',
                        '-P', Path(__file__).with_name('craft.py'), '--', output,
                        'yes' if args.blend else 'no', *sources], check=True)
        for tag, rows in metadata.items():
            (output/(tag+'.json')).write_text(json.dumps(rows, separators=(',', ':')))


if __name__ == '__main__':
    main()
