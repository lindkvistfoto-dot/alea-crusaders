// Run from the repository root with its locked Vite + Three versions.
import {build} from 'vite';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const root=dirname(fileURLToPath(import.meta.url));
const {output}=await build({
  configFile:false,root,base:'./',publicDir:false,
  build:{write:false,assetsInlineLimit:1000000,chunkSizeWarningLimit:1800,
    rolldownOptions:{output:{codeSplitting:false}}}
});
const get=ext=>output.find(file=>file.fileName.endsWith(ext));
const js=get('.js').code;
const css=get('.css').source;
const body=get('index.html').source;
if(!js.includes('data:image/webp')||!css.includes('data:font/woff'))throw Error('Missing inline assets');
const licenses=await Promise.all([resolve('node_modules/three/LICENSE'),resolve(root,'OFL.txt')].map(path=>readFile(path,'utf8')));
const html=body.replace(/<script type="module"[^>]+><\/script>/,()=>'<script type="module">'+js.replaceAll('</script>','<\\/script>')+'</script>')
  .replace(/<link rel="stylesheet"[^>]+>/,()=>'<style>'+css+'</style>')
  .replace('</html>',()=>'<!-- '+licenses.join('\n').replaceAll('--','—')+' -->\n</html>');
await writeFile(process.argv[2]||'Dodsbringaren.html',html);
