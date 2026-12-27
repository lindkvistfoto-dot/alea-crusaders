import {button,node} from './panels.js';
import {hexCenter,nearestHex} from '../adventure-hex.js';

// Pixel coordinates belong to the map, never to the opener's camera.
// A scaled and panned preview and the full map use the same axial origin.
export function intrinsicPoint(rect,width,height,event){
  if(!(rect.width>0&&rect.height>0&&width>0&&height>0))return null;
  const x=(event.clientX-rect.left)/rect.width*width,y=(event.clientY-rect.top)/rect.height*height;
  return x>=0&&y>=0&&x<=width&&y<=height?[x,y]:null;
}
export function location(grid,row){
  const [x,y]=hexCenter(grid,row.q,row.r);
  return [x+(grid.offsetX||0),y+(grid.offsetY||0)];
}

function mesh(doc,grid){
  const svg=(tag,attrs)=>{
    const el=doc.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    return el;
  };
  const w=grid.width,p=grid.pitch,s=p/1.5;
  const pattern=svg('pattern',{id:'oc-grid',patternUnits:'userSpaceOnUse',width:w,height:2*p,
    x:grid.offsetX||0,y:grid.offsetY||0});
  pattern.append(svg('path',{d:'M0 '+s+'L'+w/2+' '+s/2+'V0M'+w/2+' '+s/2+'L'+w+' '+s+
    'M0 '+s+'V'+(2*s)+'L'+w/2+' '+(2.5*s)+'V'+(3*s)+'M'+w/2+' '+(2.5*s)+'L'+w+' '+(2*s)+
    'M'+w+' '+s+'V'+(2*s),fill:'none',stroke:'#ffdf9a','stroke-opacity':'.48',
    'stroke-width':Math.max(.4,w/55)}));
  return [pattern,svg('rect',{width:'100%',height:'100%',fill:'url(#oc-grid)'})];
}
export function mountMap(root,{control,live},ui,selectFigure,selectObject,objectClick,cameraButton){
  const doc=root.ownerDocument,win=doc.defaultView;
  const {v,placement}=control;
  const el=(cls,tag='div',text)=>node(doc,tag,text,'oc-'+cls);
  const bar=el('bar'),title=el('mapname','span'),port=el('port'),sheet=el('sheet'),base=el('base','img');
  const actors=el('actors'),objects=el('markers'),foot=el('bar'),help=el('hint','span'),coord=el('coord','output');
  const lines=doc.createElementNS('http://www.w3.org/2000/svg','svg');
  lines.classList.add('oc-lines');lines.setAttribute('preserveAspectRatio','none');
  const cursor=el('cursor');cursor.hidden=true;
  base.alt='';base.draggable=false;
  base.onerror=()=>ui.notify('Kartbilden kunde inte läsas. Öppna kartan igen.');
  sheet.append(base,lines,objects,actors,cursor);port.append(sheet);
  let map,grid,scale=1,zoom=1,mapId,lastGrid,lastActors,lastObjects,pointers=[],pan,suppress=false;
  const point=e=>intrinsicPoint(sheet.getBoundingClientRect(),map.width,map.height,e);
  function resize(){
    if(!map||!live())return;
    scale=Math.min(port.clientWidth/map.width,port.clientHeight/map.height)*zoom;
    sheet.style.width=map.width*scale+'px';sheet.style.height=map.height*scale+'px';
    sheet.style.setProperty('--token',Math.min(54,Math.max(17,(grid?.width||1)*scale*.86))+'px');
    lines.style.display=hex.getAttribute('aria-pressed')==='true'&&grid?.width*scale>=9?'':'none';
  }
  function magnify(target,at){
    if(!live()||!map)return;
    const px=at||[port.clientWidth/2,port.clientHeight/2];
    const rect=port.getBoundingClientRect(),before=sheet.getBoundingClientRect();
    const u=(rect.left+px[0]-before.left)/before.width,vv=(rect.top+px[1]-before.top)/before.height;
    zoom=Math.max(1,Math.min(12,target));resize();
    port.scrollLeft=u*sheet.clientWidth-px[0];port.scrollTop=vv*sheet.clientHeight-px[1];
    reset.textContent=zoom===1?'Hela':Math.round(zoom*100)+' %';
  }
  const reset=button(doc,'Hela',()=>magnify(1),'Visa hela kartan');
  const hex=button(doc,'⬡ Hex',()=>{
    hex.setAttribute('aria-pressed',String(hex.getAttribute('aria-pressed')!=='true'));resize();
  },'Visa eller dölj hexnätet');hex.setAttribute('aria-pressed','true');
  bar.append(node(doc,'h2','SL-karta'),title,cameraButton,hex,button(doc,'−',()=>magnify(zoom/1.4),'Zooma ut'),reset,
    button(doc,'+',()=>magnify(zoom*1.4),'Zooma in'));
  port.onwheel=e=>{
    if(e.ctrlKey||!e.deltaY)return;
    e.preventDefault();
    const r=port.getBoundingClientRect();
    magnify(zoom*(e.deltaY<0?1.18:1/1.18),[e.clientX-r.left,e.clientY-r.top]);
  };
  const stop=button(doc,'Avbryt',()=>ui.stop());
  foot.append(help,stop,coord);root.append(bar,port,foot);
  const fit=new win.ResizeObserver(resize);fit.observe(port);
  function position(item,x,y){
    item.style.left=(100*x/map.width)+'%';item.style.top=(100*y/map.height)+'%';
  }
  function hover(e){
    const p=point(e);
    const cell=grid&&p&&nearestHex(grid,[p[0]-(grid.offsetX||0),p[1]-(grid.offsetY||0)]);
    coord.textContent=cell?'Hex '+cell.q+', '+cell.r:'';
    cursor.hidden=!cell||!placement.current||!!placement.current.saving;
    if(!cursor.hidden)position(cursor,...location(grid,cell));
  }
  sheet.onpointerdown=e=>{
    suppress=false;
    if(zoom<=1||e.button!==0||e.target.closest('button')||placement.current||ui.onObject())return;
    pan={x:e.clientX,y:e.clientY,left:port.scrollLeft,top:port.scrollTop};
    sheet.setPointerCapture(e.pointerId);
  };
  sheet.onpointermove=e=>{
    if(pan){
      const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
      if(Math.hypot(dx,dy)>4)suppress=true;
      port.scrollLeft=pan.left-dx;port.scrollTop=pan.top-dy;
    }else hover(e);
  };
  sheet.onlostpointercapture=sheet.onpointercancel=sheet.onpointerup=()=>{pan=null;};
  sheet.onpointerleave=()=>{cursor.hidden=true;coord.textContent='';};
  sheet.ondragover=sheet.ondrop=e=>{
    const p=point(e);
    if(!live()||!p||!placement.current)return;
    hover(e);placement.placeAt(...p,e);
    if(e.type==='drop')cursor.hidden=true;
  };
  sheet.onclick=e=>{
    if(!live()||suppress||e.target.closest('button'))return;
    const p=point(e);if(!p)return;
    if(ui.onObject())objectClick(...p);
    else if(placement.current)placement.placeAt(...p);
  };
  function drawObjects(){
    if(!map)return;
    const key=JSON.stringify([map.id,pointers]);
    if(key===lastObjects)return;
    lastObjects=key;objects.replaceChildren();
    for(const row of pointers){
      if(!Number.isFinite(row.x)||!Number.isFinite(row.y))continue;
      const icon=row.kind==='door'?(row.open?'◧':'▥'):row.kind==='chest'?'▣':
        row.category==='Ljuskällor'?'☼':row.category==='Skatter och föremål'?'◆':'◇';
      const item=button(doc,icon,()=>{if(live())selectObject(row.id);},
        row.name+' · '+row.category+(row.visible?'':' · Dold'));
      item.className='oc-marker';item.dataset.id=row.id;item.classList.toggle('oc-hidden',!row.visible);
      item.classList.toggle('oc-on',!!row.active);item.setAttribute('aria-label',item.title);
      position(item,row.x,row.y);objects.append(item);
    }
  }
  function update(data){
    const fight=v.encounter&&ui.battle();
    map=v.encounter&&v.separateBoard?.map||v.map;
    grid=fight?.grid||v.grid;
    if(!(map.width>0&&map.height>0))return;
    if(map.id!==mapId){mapId=map.id;zoom=1;reset.textContent='Hela';}
    if(base.getAttribute('src')!==map.image_url)base.src=map.image_url;
    title.textContent=map.name;
    const pattern=JSON.stringify([map.width,map.height,grid?.width,grid?.pitch,grid?.offsetX,grid?.offsetY]);
    if(lastGrid!==pattern){
      lastGrid=pattern;lines.setAttribute('viewBox','0 0 '+map.width+' '+map.height);
      lines.replaceChildren(...(grid?.width>0&&grid.pitch>0?mesh(doc,grid):[]));resize();
    }
    const rows=v.encounter?fight?.rows||[]:v.rows;
    const key=JSON.stringify([map.id,pattern,v.selected,data.selected,rows.map(r=>[r.id,r.name,r.q,r.r,r.player_visible,r.active])]);
    if(lastActors!==key){
      lastActors=key;actors.replaceChildren();
      if(grid)for(const row of rows){
        if(!Number.isFinite(row.q)||!Number.isFinite(row.r))continue;
        const item=button(doc,(row.name||'?').slice(0,2),()=>{if(live())selectFigure(row.id);},
          row.name+' · '+row.q+', '+row.r+(row.player_visible===false?' · Dold':''));
        item.className='oc-token';item.setAttribute('aria-label',item.title);
        item.classList.toggle('oc-hero',!!row.character_id||row.source_type==='character');
        item.classList.toggle('oc-hidden',row.player_visible===false);
        if(row.active||row.id===v.selected||data.selected.includes(row.id))item.classList.add('oc-chosen');
        const url=v.encounter?fight?.portrait?.(row.id):control.portrait?.(row);
        if(url){
          const img=node(doc,'img');img.alt='';img.draggable=false;img.onerror=()=>img.remove();img.src=url;item.append(img);
        }
        position(item,...location(grid,row));
        if(!v.encounter&&!row.unavailable){
          item.draggable=true;item.ondragstart=e=>{if(!ui.arm({instance:row.id},e))e.preventDefault();};
        }
        actors.append(item);
      }
    }
    drawObjects();
    sheet.classList.toggle('oc-placing',!!data.armed||ui.onObject());
    if(!data.armed)cursor.hidden=true;
    help.textContent=ui.onObject()?'Välj plats för objektet på kartan.':data.armed||data.blocked||'Dra en figur till en hex eller välj Flytta.';
    help.title=help.textContent;stop.hidden=!data.armed;stop.disabled=!!placement.current?.saving;
  }
  return {update,markers(rows){pointers=rows;drawObjects();},flash(id){
    const item=Array.from(objects.children).find(el=>el.dataset.id===id);
    item?.animate?.([{boxShadow:'0 0 0 0 #f6bc5e'},{boxShadow:'0 0 12px 25px transparent'}],{iterations:3,duration:620});
  },destroy(){fit.disconnect();base.onerror=null;}};
}
