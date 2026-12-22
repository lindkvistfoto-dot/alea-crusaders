// Display state shared by the 3D lights and the visible raster. The campaign
// owns the clock. A missing phase leaves the image neutral and fully lit.
const phases={
  dawn:     {sky:0xf2d0c0,ground:0x9d6450,fill:.50,sun:0xffcbc0,strength:4.15,dir:[1,.64,-.42],rgb:[1.03,.86,.81],chroma:.76},
  morning:  {sky:0xb8d4ff,ground:0x96705a,fill:.54,sun:0xffdfae,strength:4.14,dir:[.65,1.27,-.63],rgb:[1.03,1.01,.98],chroma:1.04},
  afternoon:{sky:0xc2dcff,ground:0xad7c5e,fill:.58,sun:0xffedc4,strength:4.48,dir:[-.64,1.32,-.54],rgb:[1.04,1.02,.96],chroma:1.06},
  evening:  {sky:0x9bbfea,ground:0x79564b,fill:.42,sun:0xffbe88,strength:3.74,dir:[-1,.57,-.46],rgb:[.78,.83,.98],chroma:.59},
  night:    {sky:0x9bbfea,ground:0x6a5246,fill:.38,sun:0xb2d9ff,strength:5.75,dir:[.62,1.3,-1],rgb:[.52,.76,1.03],chroma:.38}
};
const neutral={...phases.morning,rgb:[1,1,1],chroma:1};
export const environment=phase=>Object.hasOwn(phases,phase)?phases[phase]:neutral;

// Tint relative to the source luminance, preserving alpha and exact black.
// Unlike the lab's painted windows, this grade works on any released map.
export function gradeMatrix(phase){
  const {rgb,chroma}=environment(phase),luma=[.2126,.7152,.0722];
  return [...rgb.flatMap((gain,i)=>[
    ...luma.map((k,j)=>(gain-chroma)*k+(i===j?chroma:0)),0,0
  ]),0,0,0,1,0];
}

let sequence=0;
const noop=()=>{};
export function filmGround(map,phase){
  const image=map.querySelector?.('image.combat-map-background');
  const doc=image?.ownerDocument;
  if(!doc?.createElementNS||map.querySelector('[data-kartakademin-mount]'))return noop;
  const make=name=>doc.createElementNS('http://www.w3.org/2000/svg',name);
  const defs=make('defs'),filter=make('filter'),grade=make('feColorMatrix');
  filter.id='prometheus-film-ground-'+(++sequence);
  filter.setAttribute('color-interpolation-filters','sRGB');
  grade.setAttribute('values',gradeMatrix(phase).join(' '));
  // Sharpen only within the released raster, never across masks or token art.
  const detail=make('feConvolveMatrix');
  detail.setAttribute('order','3');
  detail.setAttribute('kernelMatrix','0 -.08 0 -.08 1.32 -.08 0 -.08 0');
  detail.setAttribute('preserveAlpha','true');
  filter.append(detail,grade);
  defs.append(filter);
  map.append(defs);
  const prior=image.getAttribute('filter'),value='url(#'+filter.id+')';
  image.setAttribute('filter',value);
  return ()=>{
    defs.remove();
    if(image.getAttribute('filter')!==value)return;
    if(prior===null)image.removeAttribute('filter');
    else image.setAttribute('filter',prior);
  };
}
