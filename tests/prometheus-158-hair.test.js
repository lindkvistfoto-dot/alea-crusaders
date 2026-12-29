import {readFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {Container3D} from '@pixi/3d';
import {afterEach,expect,it,vi} from 'vitest';
import {hairStats} from '../dev-tests/prometheus-158/hair.js';
import {createMax,maxAssets} from '../features/map/prometheus/astrid-max.js';
import {maxHair} from '../features/map/prometheus/max-hair.js';
import {curveLevels,hairLevel,windEnvelope} from '../features/map/prometheus/max-hair-curves.js';
import {framing} from '../features/map/prometheus/pixi-camera.js';
import {secondLens} from '../features/map/prometheus/second-lens.js';
import {presets} from '../features/map/prometheus/quality.js';

afterEach(()=>vi.unstubAllGlobals());

it('avoids preparing extra buffers for coarse pointers, standalone boards and the reference run',async()=>{
  let enabled,coarse;
  vi.stubGlobal('matchMedia',()=>({matches:coarse}));
  vi.stubGlobal('Worker',class{
    postMessage(data){
      enabled=data.curveLens;
      this.onmessage({data:{error:'stop after decoder selection'}});
    }
    terminate(){}
  });
  const motion=gzipSync(new Uint8Array(193*76*12*4));
  const starts=[maxAssets.motion[0],...maxAssets.batches.map(parts=>parts[0])];
  const read=async path=>new Response(starts.some(name=>path.endsWith(name))?motion:null);
  for(coarse of [true,false]){
    for(const [camera2,shared,reference158] of [[false,false,false],[false,true,false],[true,false,false],[true,true,true]]){
      enabled=undefined;
      const signal=new AbortController().signal;
      await expect(createMax({camera2,reference158},signal,read,undefined,shared?{}:undefined))
        .rejects.toThrow('stop after decoder selection');
      expect(enabled).toBe(!coarse&&!reference158&&(camera2||shared));
    }
  }
});

function shot(duel=false){
  const w=883,h=660;
  const map={clientWidth:w,clientHeight:h,viewBox:{baseVal:{x:0,y:0,width:w,height:h}}};
  const items=[{id:'a',model:'astrid',x:0,y:0,angle:0,r:1}];
  if(duel)items.push({id:'b',model:'guard',x:0,y:Math.sqrt(3),angle:Math.PI,r:1});
  const rect=framing(map,items,{...presets.max3d.pixi,camera2:true},
    duel?'duel':'portrait','a','b',0,{scale:1,dpr:1});
  secondLens().frame(rect,items,null,0,false,false);
  rect.principals=items.length;
  return rect;
}

it('uses actual lens projection, hysteresis and immediate inspection overrides',()=>{
  const pos={x:0,y:0,z:0},rect=shot();
  expect(hairLevel(rect,pos,'full')).toBe('portrait');
  expect(hairLevel(shot(true),pos,'full')).toBe('wide');
  for(const override of [{principals:0},{backdrop:{inspect:true}},{blade:true},{wound:{}},
    {w:1800},{h:1500},{cam:{}},{cam:{...rect.cam,ortho:true}}]){
    expect(hairLevel({...rect,...override},pos,'wide')).toBe('full');
  }
  const edge={...rect,cam:{...rect.cam,D:1.65,s:0,c:1,ch:2,cw:2,F:360},w:2,h:2};
  expect(hairLevel(edge,pos,'wide')).toBe('wide');
  expect(hairLevel(edge,pos,'portrait')).toBe('portrait');
});

it('preserves disjoint roots, tips, winding and late motion excursions',()=>{
  const positions=new Float32Array(10*8);
  for(let i=0;i<10;i++){
    positions[i*8]=positions[i*8+4]=i*.001;
    positions[i*8+7]=.0001;
    positions[i*8+3]=-.0001;
  }
  const strip={positions,kind:0,tracks:[],lengths:[5,5]};
  const base=[0,8,1,1,8,9,10,18,11,11,18,19];
  expect([...curveLevels(strip).portrait]).toEqual(base);
  const weights=new Uint16Array(80),tracks=new Float32Array(193*9);
  weights[16]=weights[20]=65535;
  tracks[192*9]=.0008;
  const wind=windEnvelope({groups:1,tracks,weights});
  structuredClone(weights,{transfer:[weights.buffer]});
  const levels=curveLevels(strip,wind);
  expect([...levels.wide]).toEqual(base);
  expect(levels.portrait).toContain(4);
  expect(curveLevels({...strip,kind:1})).toBeUndefined();
  expect(curveLevels({...strip,tracks:['blink']})).toBeUndefined();
});

it('shares only attributes across levels, restores the exact source and disposes additional buffers',async()=>{
  const nodes=[new Container3D(),new Container3D()];
  const positions=new Float32Array(8*8);
  positions[3*8+1]=.0008;
  const strip={positions,kind:0,tracks:[],morphTargets:[],lengths:[8],key:'8',
    normals:new Int8Array(64),colors:new Uint8Array(64),bounds:[0,0,0,1,1,1],
    indices:Uint16Array.from({length:42},(_,i)=>2*Math.floor(i/6)+[0,2,1,1,2,3][i%6])};
  strip.curveLevels=curveLevels(strip);
  const lens=maxHair(nodes[0],false,false,true),other=maxHair(nodes[1]);
  const mesh=lens.append(strip),reference=other.append(strip),full=mesh.geometry;
  const upload=vi.fn();
  await lens.warm(mesh,upload);
  expect(upload).toHaveBeenCalledTimes(2);
  const buffers=upload.mock.calls.map(([m])=>m.geometry.indexBuffer);
  for(const [i,rect] of [shot(),shot(true)].entries()){
    lens.detail(rect);
    other.detail(rect);
    expect(mesh.castShadow).toBe(true);
    expect(mesh.geometry.indexBuffer).toBe(buffers[i]);
    expect(mesh.geometry.attributes.aPosition.buffer).toBe(full.attributes.aPosition.buffer);
    expect(mesh.geometry.extraBits).toEqual(full.extraBits);
    expect(reference.geometry.indices).toBe(strip.indices);
  }
  lens.detail({...shot(),wound:true});
  expect(mesh.geometry).toBe(full);
  lens.detail(shot(true));
  lens.destroy();
  expect(mesh.geometry).toBe(full);
  expect(buffers.every(b=>b.destroyed)).toBe(true);
  expect(full.indexBuffer.destroyed).toBe(false);
  for(const node of nodes)node.destroy({children:true,geometry:true,material:true});
});

it('decodes all published MAX strips in worker order, including transferred sway and duplicated layouts',async()=>{
  let result;
  vi.stubGlobal('self',{postMessage:(data,transfer)=>{result=structuredClone(data,{transfer});}});
  await import('../features/map/prometheus/max-decode-worker.js');
  const totals=[0,0,0];
  let curves=0,unchanged=0,wind;
  for(const name of maxAssets.hair){
    const raw=gunzipSync(readFileSync(new URL('../features/map/prometheus/astrid-max/'+name,import.meta.url)));
    self.onmessage({data:{bytes:Uint8Array.from(raw).buffer,hair:true,curveLens:true}});
    expect(result.error).toBeUndefined();
    const strip=result.part;
    if(strip.motion){wind=strip;continue;}
    if(name.startsWith('hair-06-')){
      const node=new Container3D(),lens=maxHair(node,false,false,true);
      lens.append(wind);
      lens.append(strip);
      const palette=new Float32Array(16*76);
      for(let j=0;j<16;j+=5)palette[67*16+j]=1;
      lens.pose(palette,{},103);
      const rect=shot(true),original=hairStats({node},rect);
      expect(original.total).toBe(232716);
      expect(original.area1).toBe(original.total);
      expect(original.edge3).toBe(original.total);
      lens.detail(rect);
      const reduced=hairStats({node},rect);
      expect(reduced.total).toBe(strip.curveLevels.wide.length/3);
      expect(reduced.edge3).toBeLessThan(reduced.total);
      expect(reduced.area1).toBeLessThanOrEqual(reduced.area3);
      expect(reduced.edge1).toBeLessThanOrEqual(reduced.edge3);
      lens.destroy();
      node.destroy({children:true,geometry:true,material:true});
    }
    wind=null;
    const count=(strip.positions.length/8-strip.lengths.length)*2;
    totals[0]+=count;
    curves+=strip.lengths.length;
    if(!strip.curveLevels)unchanged+=count;
    for(const [i,key] of ['portrait','wide'].entries()){
      const ix=strip.curveLevels?.[key];
      totals[i+1]+=ix?ix.length/3:count;
      if(!ix)continue;
      let first=0,k=0;
      for(const length of strip.lengths){
        const last=first+(length-1)*2;
        while(first<last){
          const end=ix[k+1];
          if(ix[k]!==first||end<=first||end>last||end%2||
            ix[k+2]!==first+1||ix[k+3]!==first+1||ix[k+4]!==end||ix[k+5]!==end+1){
            throw Error('Broken ribbon at '+name+' '+key+' '+k);
          }
          first=end;k+=6;
        }
        first+=2;
      }
      expect(k).toBe(ix.length);
    }
  }
  expect(curves).toBe(maxAssets.hairCurves);
  expect(unchanged).toBe(18128);
  expect(totals).toEqual([6258340,3157244,1784752]);
},30000);
