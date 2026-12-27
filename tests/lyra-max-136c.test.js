import {expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {Container3D} from '@pixi/3d'
import {battleModels,battleProfile} from '../features/map/prometheus/pixi-scene.js'
import {presets} from '../features/map/prometheus/quality.js'
import manifest from '../features/map/prometheus/lyra-max/manifest.json'

it('selects combat Lyra MAX for Realism, Film and MAX while respecting overrides',()=>{
 for(const mode of ['base3d','high3d','real3d','film3d','max3d']){
  const p=presets[mode].pixi
  expect(battleProfile(p)).toEqual({...p,evalin136:true,lyraMax:['real3d','film3d','max3d'].includes(mode)})
 }
 expect(battleProfile({...presets.real3d.pixi,lyraMax:false}).lyraMax).toBe(false)
 expect(battleProfile({...presets.real3d.pixi,shadows:false}).lyraMax).toBe(true)
})

it('draws the complete MAX model on the board and camera 2 at Realism',async()=>{
 vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)))
 const controller=new AbortController(),shared={}
 const roots=[new Container3D(),new Container3D()]
 const views=roots.map((root,i)=>battleModels({root},controller.signal,
  {...presets.real3d.pixi,camera2:i===1},undefined,shared))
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
