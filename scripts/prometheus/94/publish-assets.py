"""Install immutable model chunks under the existing static features tree."""
from pathlib import Path
import hashlib
import json
import sys
import shutil

body,hair,target=map(Path,sys.argv[1:])
meta=json.loads((body/'manifest.json').read_text())
guides=json.loads((hair/'manifest.json').read_text())
target.mkdir(exist_ok=True,parents=True)
size=0
def copy(folder,file):
    global size
    p=folder/file
    key=hashlib.sha256(p.read_bytes()).hexdigest()[:16]
    name=p.stem+'-'+key+'.bin'
    shutil.copyfile(p,target/name)
    size+=p.stat().st_size
    return name

meta['motion']=[copy(body,p) for p in meta['motion']]
meta['batches']=[[copy(body,p) for p in segments] for segments in meta['batches']]
meta['hair']=[copy(hair,p) for p in guides['files']]
meta.update(hairCurves=guides['curves'],hairSamples=guides['samples'],bytes=size)
meta['triangles']['strands']=guides['triangles']
meta['total']=sum(meta['triangles'].values())
(target/'manifest.json').write_text(json.dumps(meta,indent=2)+'\n')
print(size,meta['total'])
