import {test,expect} from 'vitest';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('Pages asset versioning uses content hashes separately for DEV and LIVE',()=>{
 const dir=mkdtempSync(join(tmpdir(),'alea-pages-version-'));
 try{
  for(const [prefix,css] of [['','red'],['dev','blue']]){
   const root=join(dir,prefix);
   mkdirSync(join(root,'features'),{recursive:true});
   writeFileSync(join(root,'features','map.css'),css);
   writeFileSync(join(root,'app.js'),'console.log(1)');
   writeFileSync(join(root,'index.html'),'<link rel="stylesheet" href="./features/map.css?v=old"><script src="./app.js?v=old&env=dev"></script><a href="https://example.org/a.js?v=old">external</a>');
  }
  const run=spawnSync('python3',['scripts/version-pages-assets.py',dir],{encoding:'utf8'});
  expect(run.status,run.stderr).toBe(0);
  const live=readFileSync(join(dir,'index.html'),'utf8');
  const dev=readFileSync(join(dir,'dev','index.html'),'utf8');
  expect(live).toMatch(/features\/map\.css\?v=[a-f0-9]{16}/);
  expect(dev).toMatch(/features\/map\.css\?v=[a-f0-9]{16}/);
  expect(live.match(/map\.css\?v=([a-f0-9]+)/)?.[1]).not.toBe(dev.match(/map\.css\?v=([a-f0-9]+)/)?.[1]);
  expect(live).toContain('env=dev');
  expect(live).toContain('https://example.org/a.js?v=old');
  expect(live).not.toContain('map.css?v=old');
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('Pages preserves the Vite module URL used by lazy map imports and rejects a second identity',()=>{
 const dir=mkdtempSync(join(tmpdir(),'alea-pages-module-'));
 try{
  const entry='index-BPmWNr7Z.js';
  const lazy='map-CWceKLIl.js';
  const html='<script type="module" src="./assets/'+entry+'"></script>'+
   '<link rel="modulepreload" href="./assets/'+lazy+'">'+
   '<link rel="stylesheet" href="./assets/app.css">'+
   '<script src="./features/journal.js?v=old"></script>';
  const build=join(dir,'build'),site=join(dir,'site');
  for(const root of [build,site]){
   mkdirSync(join(root,'assets'),{recursive:true});
   mkdirSync(join(root,'features'));
   writeFileSync(join(root,'index.html'),html);
   writeFileSync(join(root,'assets',entry),'export const ready=true;');
   writeFileSync(join(root,'assets',lazy),'import "./'+entry+'";');
   writeFileSync(join(root,'assets','app.css'),'body{}');
   writeFileSync(join(root,'features','journal.js'),'export {};');
  }
  const run=spawnSync('python3',['scripts/version-pages-assets.py',site],{encoding:'utf8'});
  expect(run.status,run.stderr).toBe(0);
  const page=join(site,'index.html');
  const published=readFileSync(page,'utf8');
  expect(published).toContain('src="./assets/'+entry+'"');
  expect(published).toContain('href="./assets/'+lazy+'"');
  expect(published).toMatch(/features\/journal\.js\?v=[a-f0-9]{16}/);
  const verify=()=>spawnSync('python3',['scripts/verify-pages-bundle.py',build,site],{encoding:'utf8'});
  const valid=verify();
  expect(valid.status,valid.stderr).toBe(0);
  writeFileSync(page,published.replace(entry,entry+'?v=duplicate'));
  const invalid=verify();
  expect(invalid.status).not.toBe(0);
  expect(invalid.stderr).toContain('must keep its built URL');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
