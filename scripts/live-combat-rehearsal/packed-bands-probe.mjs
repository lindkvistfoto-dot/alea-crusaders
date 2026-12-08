import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const req=createRequire(import.meta.url);
const {zipSync}=req('fflate');
const {PNG}=req('pngjs');
const sourceDir='supabase/functions/adventure-player-map/';

const original=await readFile(sourceDir+'bands.js','utf8');
const source=original.replace('npm:fflate@0.8.2',pathToFileURL(req.resolve('fflate')).href)
 .replace('npm:pngjs@7.0.0/lib/packer.js',pathToFileURL(req.resolve('pngjs/lib/packer.js')).href)
 .replace('npm:@cwasm/webp@0.1.5',pathToFileURL(req.resolve('@cwasm/webp')).href)
 .replace('./mask.js',pathToFileURL(resolve(sourceDir+'mask.js')).href);
const {projectBands}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const inputs={'size.json':new TextEncoder().encode('[320,320]')};
// Solid lossless WebP fixtures. The last strip has only 64 rows.
inputs['0.image']=Buffer.from('UklGRigAAABXRUJQVlA4TBsAAAAvP8EfAAfQo1oUr/8BBWkbMPVvvzsR/U/uv/8A','base64');
inputs['128.image']=Buffer.from('UklGRigAAABXRUJQVlA4TBsAAAAvP8EfAAfQo9oUr/8BBWkbMPVvvzsR/U/uv/8A','base64');
inputs['256.image']=Buffer.from('UklGRiQAAABXRUJQVlA4TBcAAAAvP8EPAAfQo1oVr/8BAEX6/18i+p/6BwA=','base64');
const zip=zipSync(inputs);
const shape=(status,x,y,width,height)=>({status,shape_type:'rect',shape_data:{x,y,width,height}});
const pixel=(png,x,y)=>[...png.data.subarray((y*png.width+x)*4,(y*png.width+x)*4+4)];
test('packed map uses actual native WebP strips and the production PNG stream',async()=>{
 const plan={width:320,height:320,areas:[shape('explored',0,0,320,320)]};
 const decoded=PNG.sync.read(await projectBands(zip,plan));
 assert.deepEqual([decoded.width,decoded.height],[320,320]);
 for(const [y,red] of [[0,22],[127,22],[128,54],[255,54],[256,86],[319,86]]) assert.deepEqual(pixel(decoded,319,y),[red,71,120,255]);
 const restricted=PNG.sync.read(await projectBands(zip,{...plan,areas:[shape('explored',0,0,130,320),shape('unknown',25,125,100,10)]}));
 assert.deepEqual(pixel(restricted,21,128),[54,71,120,255]);
 assert.deepEqual(pixel(restricted,26,128),[0,0,0,255]);
 assert.deepEqual(pixel(restricted,250,319),[0,0,0,255]);
 await assert.rejects(projectBands(zip,{...plan,width:400}),/Invalid map extent/);
 const short={...inputs,'256.image':inputs['0.image']};
 await assert.rejects(projectBands(zipSync(short),plan),/Invalid map strip/);
});
