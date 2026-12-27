import {expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {Container3D} from '@pixi/3d'
import {battleModels,battleProfile} from '../features/map/prometheus/pixi-scene.js'
import {actorTier} from '../features/map/prometheus/actor-quality.js'
import {presets} from '../features/map/prometheus/quality.js'
import manifest from '../features/map/prometheus/lyra-max/manifest.json'

it('resolves tiers per registered actor and per view without altering the map profile',()=>{
 const map=Object.freeze({...presets.film3d.pixi})
 const lens=Object.freeze({...presets.max3d.pixi,camera2:true})
 expect(actorTier('lyra',map)).toBe('pixi')
 expect(actorTier('lyra',lens)).toBe('maxi')
 expect(actorTier('lyra',{...lens,lyraTier:'unknown'})).toBe('maxi')
 expect(actorTier('lyra',{...lens,lyraMax:false,lyraTier:'maxi'})).toBeUndefined()
 for(const model of ['astrid','evalin','fire','guard','constructor']){
  expect(actorTier(model,{...lens,lyraTier:'maxi'})).toBeUndefined()
 }
 expect(actorTier('lyra',map)).toBe('pixi')
})

it('keeps light presets and selects the 131 tiers consistently even if a preview resolves the profile twice',()=>{
 for(const [mode,tier] of Object.entries({base3d:undefined,high3d:undefined,real3d:'pixi',film3d:'pixi',max3d:'maxi'})){
  const p=presets[mode].pixi
  const resolved=battleProfile(p)
  expect(resolved).toEqual({...p,evalin136:true,lyraMax:!!tier,...(tier?{lyraTier:tier}:{})})
  expect(battleProfile(resolved)).toEqual(resolved)
 }
 for(const mode of ['real3d','film3d','max3d']){
  const p=presets[mode].pixi
  for(const lyraTier of ['legacy','pixi','maxi']){
   expect(battleProfile({...p,lyraTier})).toMatchObject({lyraTier,lyraMax:true})
  }
  expect(battleProfile({...p,lyraMax:false}).lyraMax).toBe(false)
 }
 expect(battleProfile({...presets.real3d.pixi,shadows:false})).toMatchObject({lyraMax:true,lyraTier:'pixi'})
})

it('preserves the complete 127 reference on the board and camera 2 with the legacy override',async()=>{
 vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)))
 const controller=new AbortController(),shared={}
 const roots=[new Container3D(),new Container3D()]
 const views=roots.map((root,i)=>battleModels({root},controller.signal,
  {...presets.real3d.pixi,lyraTier:'legacy',camera2:i===1},undefined,shared))
 try{
  const draw=()=>views.map(view=>view.update([{id:'lyra',model:'lyra',x:0,y:0,angle:0,
   life:{time:.84},data:{clip:'idle',t:.84,mirror:false}}],{cx:0,cy:0,r:1}).length)
  await vi.waitFor(()=>expect(draw()).toEqual([1,1]),{timeout:30000})
  for(const root of roots){
   const meshes=root.children[0].children.filter(m=>m.skeleton)
   expect(meshes.reduce((n,m)=>n+m.geometry.indices.length/3,0)).toBe(manifest.total)
  }
 }finally{
  controller.abort()
  views.forEach(view=>view.destroy())
  vi.unstubAllGlobals()
 }
},60000)
