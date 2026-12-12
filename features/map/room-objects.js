import {secretEye} from './secret-door.js';
import {areaPoints,hitPolygons} from './polygon-edit-geometry.js';

export function roomInstances(area,rows,areas=[area]){
  const parts=area.location_id?areas.filter(a=>a.location_id===area.location_id):[area];
  const shapes=parts.map(a=>({id:a.id,points:areaPoints(a)}));
  return rows.filter(row=>hitPolygons([Number(row.x),Number(row.y)],shapes).length);
}

// Transform the target hex center into the object's local map coordinates.
export function containsObjectPoint(row,size,[mapX,mapY]){
  if(!size)return false;
  const x=mapX-Number(row.x),y=mapY-Number(row.y);
  const angle=Number(row.rotation)*Math.PI/180;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  return Math.abs(x*cos+y*sin)<=size.width/2 && Math.abs(y*cos-x*sin)<=size.depth/2;
}

// Clip a center-to-center movement segment against the rotated physical rectangle.
export function intersectsObjectStep(row,size,from,to){
  if(!size)return false;
  const angle=Number(row.rotation)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const local=([x,y])=>[(x-row.x)*c+(y-row.y)*s,(y-row.y)*c-(x-row.x)*s];
  const a=local(from),b=local(to);
  let enter=0,leave=1;
  for(const [axis,half] of [[0,size.width/2],[1,size.depth/2]]){
    const d=b[axis]-a[axis];
    if(Math.abs(d)<1e-9){if(Math.abs(a[axis])>half)return false;continue;}
    const t1=(-half-a[axis])/d,t2=(half-a[axis])/d;
    enter=Math.max(enter,Math.min(t1,t2));leave=Math.min(leave,Math.max(t1,t2));
  }
  return enter<=leave;
}

// A position lock only protects editor transforms. Spell locks are opt-in.
export function openingKind(d){
  if(d?.object_type==='door'||/(dörr|port|lucka)(,| |$)/i.test(d?.name))return 'door';
  if(['chest','box'].includes(d?.object_type)||/(kista|låda|skrin)(,| |$)/i.test(d?.name))return 'chest';
  return null;
}
export function lockControl(host,row,d,save){
  const kind=row.door_swing!=null?'door':row.opening?.kind||openingKind(d);
  if(!kind)return;
  const label=document.createElement('label'),select=document.createElement('select');
  const grade=row.opening?.grade;
  const door=kind==='door';
  label.textContent=door?'Dörrens läge':'Lockets lås';
  const standard=door&&(row.opening?row.door_swing!=null:row.movement_blocking&&row.light_blocking);
  if(!standard)select.add(new Option(door?'Manuella egenskaper':'Inget spellås',''));
  if(door)select.add(new Option('Stängd (olåst)','closed'));
  for(const [name,value] of [['Låst','0'],['Förseglad','1'],['Öppen','-1']])
    select.add(new Option(name,value));
  select.value=grade>0?'1':String(grade??(standard?'closed':''));
  if(grade===-1&&Math.abs(row.door_swing??90)<90){
    const ajar=new Option('På glänt ('+Math.abs(row.door_swing)+'°)','ajar');
    ajar.disabled=true;select.add(ajar);select.value='ajar';
  }
  label.append(select);host.append(label);
  select.onchange=()=>save(select.value==='closed'?'closed':select.value===''?null:Number(select.value));
  if(grade>0){
    const value=document.createElement('input'),eg=document.createElement('label');
    value.type='number';value.min=1;value.max=99;value.value=grade;
    value.onchange=()=>{if(value.value&&value.reportValidity())save(Number(value.value));else value.value=grade;};
    eg.textContent='Försegla · EG';eg.append(value);host.append(eg);
  }
  if((row.door_swing!=null&&standard)||row.opening?.kind==='door'){
    for(const input of host.querySelectorAll('input[type="checkbox"]')){
      const field=input.dataset.flag||input.dataset.roomFlag;
      if(['movement_blocking','light_blocking','earth_blocked'].includes(field)){
        input.disabled=true;input.title='Dörrens läge styr passage och sikt.';
      }
    }
  }
}

// The room panel and map editor send identical changes. NULL without a swing
// still restores a legacy object's original blocking flags.
export function lockPatch(row,value){
  return value==='closed'?{opening_grade:null,door_swing:Math.sign(row.door_swing??90)*90}:{opening_grade:value};
}

export function renderRoomObjects(host,rows,definition,change,{loaded,pending,error}){
  if(!host?.isConnected)return;
  const heading=document.createElement('h4');heading.textContent='Objekt i rummet';
  const content=document.createDocumentFragment();content.append(heading);
  const counts=new Map();
  for(const row of rows){
    const name=definition(row.object_definition_id)?.name||'Objekt';
    counts.set(name,(counts.get(name)||0)+1);
  }
  const seen=new Map();
  for(const row of rows){
    const name=definition(row.object_definition_id)?.name||'Objekt';
    const n=(seen.get(name)||0)+1;seen.set(name,n);
    const group=document.createElement('fieldset'),legend=document.createElement('legend');
    group.dataset.roomObject=row.id;legend.textContent=name+(counts.get(name)>1?' · '+n:'');group.append(legend);
    if(row.secret_door){
      legend.textContent+=' · Lönndörr · '+(row.player_visible?'avslöjad':'dold');
      const reveal=secretEye(row,()=>change(row.id,'player_visible',!row.player_visible));
      reveal.disabled=pending;
      group.append(reveal);
    }
    for(const [field,label] of [['player_visible','Synlig för spelare'],['movement_blocking','Solid'],['earth_blocked','Stoppar Jordväg']]){
      if(row.secret_door&&field==='player_visible')continue;
      const control=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';input.checked=row[field]===true;input.dataset.roomFlag=field;input.disabled=pending;
      input.onchange=()=>change(row.id,field,input.checked);
      control.append(input,document.createTextNode(label));
      if(field==='earth_blocked')control.title='Markera bara solida hinder av järn, bly eller magi';
      if(field==='movement_blocking')control.title='Blockerar figurplacering på objektets yta';
      group.append(control);
    }
    lockControl(group,row,definition(row.object_definition_id),n=>change(row.id,'opening_grade',n));
    content.append(group);
  }
  if(error||!rows.length){
    const note=document.createElement('p');note.setAttribute('role','status');
    note.textContent=error||(loaded?'Inga placerade objekt i rummet.':'Hämtar objekt…');content.append(note);
  }
  const focused=host.contains(document.activeElement)?document.activeElement:null;
  host.replaceChildren(content);
  if(focused?.dataset.roomFlag){
    host.querySelector('[data-room-object="'+CSS.escape(focused.closest('fieldset').dataset.roomObject)+'"] [data-room-flag="'+focused.dataset.roomFlag+'"]')?.focus({preventScroll:true});
  }
}
