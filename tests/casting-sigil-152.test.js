import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {createSigil,sigilFrame} from '../features/map/casting-sigil.js';

afterEach(()=>vi.unstubAllGlobals());

it('clears only the center over a submitted 3D caster on paved terrain, leaving the ring and sparks',()=>{
  const css=readFileSync('features/map/adventure-figures.css','utf8');
  expect(css).toMatch(/\.combat-map-svg\[data-gaia-paved\] \[data-prometheus-painted="1"\] \[data-casting-center\]\s*\{display:none\}/);
  expect(css).toContain('[data-icarus][data-preparing="1"][data-prometheus-painted="1"] :is(.combat-miniature,.combat-token,.combat-token-label) {opacity:0}');
  const make=(_,parent,attrs={})=>{
    const node={attrs,children:[],style:{},
      getAttribute:k=>attrs[k],setAttribute:(k,v)=>{attrs[k]=v;},
      prepend(){},remove(){parent.children=parent.children.filter(n=>n!==node);}};
    parent?.children.push(node);
    return node;
  };
  vi.stubGlobal('Path2D',class {});
  vi.stubGlobal('document',{createElement(){
    let glow=false;
    const context=new Proxy({
      createRadialGradient:()=>({addColorStop:(_,color)=>{if(color==='#075fa9')glow=true;}})
    },{get:(o,k)=>o[k]??(()=>{})});
    return {getContext:()=>context,toDataURL:()=>glow?'center-glow':'clear'};
  }});
  const art=make('g'),fx=make('g'),paint=createSigil(art,fx,'translate(5 4)',make);
  paint(sigilFrame(2,1,false));
  const disk=art.children[0].children[0];
  const center=disk.children.filter(n=>n.attrs['data-casting-center']!=null);
  expect(center.map(n=>n.attrs.href)).toEqual(['center-glow']);
  const ring=disk.children.filter(n=>!center.includes(n));
  expect(ring).toHaveLength(4);
  expect(ring.every(n=>n.attrs.href==='clear'&&n.attrs.transform.startsWith('rotate'))).toBe(true);
  expect(fx.children).toHaveLength(2);
  expect(fx.children.every(n=>n.style.opacity>0)).toBe(true);
  paint(null);
  expect(art.children).toHaveLength(0);
  expect(fx.children).toHaveLength(0);
});
