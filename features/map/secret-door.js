// Only the GM receives secret_door. All three controls send the same visibility edit.
const ns='http://www.w3.org/2000/svg';
function shape(tag,attrs){
  const n=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);
  return n;
}
export function secretEye(row,onToggle,map=false){
  const visible=row.player_visible;
  const label=visible?'Dölj lönndörr för spelarna':'Avslöja lönndörr för spelarna';
  const icon=shape('g',{'pointer-events':'none'});
  icon.append(shape('circle',{r:11,fill:'#201b16',stroke:visible?'#c5ad84':'#ffce7e','stroke-width':1.4}));
  icon.append(shape('path',{d:'M -8 0 Q 0 -10 8 0 Q 0 10 -8 0 Z',stroke:'#ffe4b1',fill:'none','stroke-width':1.5}));
  icon.append(shape('circle',{r:2.7,fill:'#ffe4b1'}));
  if(!visible)for(const [stroke,width] of [['#201b16',4.4],['#ffcd79',2]])
    icon.append(shape('path',{d:'M -6.5 -6.5 L 6.5 6.5',stroke,'stroke-width':width,'stroke-linecap':'round'}));
  let control;
  if(map){
    control=shape('g',{role:'button',tabindex:0,'pointer-events':'all'});
    const title=shape('title',{});title.textContent=label;
    control.append(title,shape('circle',{r:16,fill:'transparent'}),icon);
    for(const type of ['pointerdown','pointerup','dblclick'])
      control.addEventListener(type,e=>e.stopPropagation());
    control.onkeydown=e=>{
      if(!['Enter',' '].includes(e.key))return;
      e.stopPropagation();e.preventDefault();
      if(!e.repeat)onToggle();
    };
  }else{
    control=document.createElement('button');control.type='button';control.title=label;
    const svg=shape('svg',{viewBox:'-12 -12 24 24',width:24,height:24,'aria-hidden':'true'});
    svg.append(icon);control.append(svg);
  }
  control.setAttribute('aria-label',label);
  control.dataset.secretEye=row.id;
  control.onclick=e=>{e.preventDefault();e.stopPropagation();onToggle();};
  return control;
}
