import {objectAt} from './prometheus/arcane-objects.js';
import {defaultPassageDepth,thresholdDepth,wallPassages} from './wall-passages.js';
import {secretEye} from './secret-door.js';
import './object-library.css';
import {objectCategories} from './object-categories.js';
import {createObjectPicker} from './object-picker.js';
import {fitDoor,doorEnds,doorAngle,bearing,doorStyle,concealedTemplate,doorPanels,doubleDoor} from './door-geometry.js';
import {mountDoor,swingDoor} from './door-view.js';
import {lockControl,lockPatch,openingKind,roomInstances,renderRoomObjects,containsObjectPoint,intersectsObjectStep} from './room-objects.js';
import {adventureCell, adventureGrid} from './adventure-hex.js';
import {mapPointer} from './polygon-edit-geometry.js';
import {objectImageUrls} from './object-images.js';

const svgNS = 'http://www.w3.org/2000/svg';
const editors = new Set();
const cropCache = new Map();
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format = value => Number(value).toLocaleString('sv-SE',{maximumFractionDigits:3});
const rpc = (name,args) => dbJson('rpc/'+name,{method:'POST',body:JSON.stringify(args)});
const geometry = () => window.aleaMapObjectGeometry;
function svg(tag,attributes={}) {
  const node=document.createElementNS(svgNS,tag);
  for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value));
  return node;
}

async function imageBounds(url,key) {
  if(!cropCache.has(key)) {
    const pending=(async()=>{
      const img=new Image();img.crossOrigin='anonymous';img.src=url;await img.decode();
      const canvas=document.createElement('canvas');
      const w=canvas.width=img.naturalWidth,h=canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      const rgba=ctx.getImageData(0,0,w,h).data;
      let x0=w,y0=h,x1=-1,y1=-1;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(rgba[(y*w+x)*4+3]>0) {
        x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      }
      return x1<0?null:{x:x0,y:y0,width:x1-x0+1,height:y1-y0+1,canvasWidth:w,canvasHeight:h};
    })();
    cropCache.set(key,pending);pending.catch(()=>cropCache.delete(key));
  }
  return cropCache.get(key);
}
async function loadArt(d,url) {
  const crop=d.image_crop;
  // V1 stored pixel crops on a 1254-square master. Its full-canvas default
  // represented an unmeasured image, so resolve alpha bounds in that case.
  const measured=crop?.width && crop?.height && (crop.canvasWidth || crop.x || crop.y || crop.width!==1254 || crop.height!==1254);
  const bounds=measured?{canvasWidth:1254,canvasHeight:1254,...crop}:url?await imageBounds(url,url.split('?')[0]+'|'+(d.image_revision??'')).catch(()=>null):null;
  return {...d,url,bounds,artTime:Date.now()};
}
function objectArt(d,row,ppm,previousAngle) {
  const size=geometry().pixelSize(d,ppm*Number(row.scale_factor ?? 1));
  if(!size||!d)return null;
  const w=size.width,h=size.depth;
  const group=svg('g',{transform:'translate('+row.x+' '+row.y+') rotate('+row.rotation+')'});
  const door=row.door_swing!=null||row.opening?.kind==='door'||row.opening_kind==='door'||openingKind(d)==='door';
  let art=null;
  if(!doorStyle(d)){
    const crop=d.bounds;
    if(!d.url||!crop?.canvasWidth||!crop?.canvasHeight)return null;
    art=svg('svg',{x:-w/2,y:-h/2,width:w,height:h,viewBox:[crop.x,crop.y,crop.width,crop.height].join(' '),preserveAspectRatio:'none',overflow:'hidden'});
    art.append(svg('image',{href:d.url,width:crop.canvasWidth,height:crop.canvasHeight,preserveAspectRatio:'none'}));
  }
  if(door){
    const place=mountDoor(group,d,w,h,art,thresholdDepth(row)*ppm);
    swingDoor(group,place,previousAngle,doorAngle(row));
  }else if(art)group.append(art);
  return {group,w,h,door};
}

export function createObjectEditor({map,parent,before,live,manager,getScale,onPassages=()=>{},areas=()=>[],onEnter=()=>{},onPick=()=>parent.closest('#mapViewport,#mapAreaCanvas')?.scrollIntoView({block:'nearest'})}) {
  const layer=svg('g',{'data-map-objects':'','pointer-events':'none'});
  parent.insertBefore(layer,before);
  const surface=svg('rect',{width:map.width,height:map.height,fill:'transparent','pointer-events':'all'});
  const pieces=svg('g');
  const mask=svg('mask',{id:'object-fog-'+crypto.randomUUID(),maskUnits:'userSpaceOnUse',x:0,y:0,width:map.width,height:map.height});
  const preview=svg('g',{opacity:.74,'pointer-events':'none'});
  const inputLayer=svg('g',{'pointer-events':'none',class:'living-editing'});
  const hitTargets=svg('g');
  inputLayer.append(surface,hitTargets,preview);
  layer.append(mask,pieces);
  const eyes=svg('g',{'pointer-events':'none'});
  parent.append(inputLayer,eyes);
  const panel=document.createElement('section');panel.className='living-objects';
  const categoryOptions=objectCategories.map(name=>'<option>'+name+'</option>').join('');
  panel.innerHTML='<button type="button" class="btn" data-open-library disabled>Öppna objektbiblioteket</button><button type="button" class="btn" data-place-door disabled>Placera dörr</button><label class="living-snap"><input type="checkbox" data-snap> Fäst vid hexcentrum</label><label data-instances hidden>På kartan<select data-instance-picker></select></label><div data-inspector></div><p role="status" aria-live="polite"></p>';
  const inspector=panel.querySelector('[data-inspector]'),instancePicker=panel.querySelector('[data-instance-picker]'),status=panel.querySelector('[role=status]');
  let definitions=new Map(),rows=[],selected=null,armed=null,moving=null,gesture=null,active=false,shown=true;
  let jamb=null,placingSecret=false,doorState,passageState='[]';
  const previousAngles=new Map();
  let draggedDefinition=null,request=0,pending=false,disposed=false,loaded=false,templateId=null,lastScale;
  let roomHost=null,roomArea=null,roomError='',readError='';
  const events=new AbortController();
  // The SL desk and the original editor share one copy of the object list,
  // one placement gesture and the same serialized writes.
  const observers=new Set();
  const invalidate=()=>{for(const observer of observers)queueMicrotask(observer);};
  let deskPlacement=null;
  const forDesk=()=>manager&&live&&!disposed&&adventureCanManage();
  const on=(node,type,fn,options={})=>node.addEventListener(type,fn,{...options,signal:events.signal});
  const notify=message=>{status.textContent=message;};
  const rowById=id=>rows.find(row=>row.id===id);
  const valid=p=>p && p[0]>=0 && p[1]>=0 && p[0]<=map.width && p[1]<=map.height;
  const stop=e=>{e.preventDefault();e.stopPropagation();};
  const pos=e=>mapPointer(e,layer);
  const snap=panel.querySelector('[data-snap]');
  function destination(p){
    if(!valid(p))return null;
    if(!snap.checked)return p;
    const grid=adventureGrid(map,{pixelsPerMeter:getScale()});
    const cell=adventureCell(map,grid,p,[]);
    return cell?[cell.x,cell.y]:null;
  }
  function entry(id) { return definitions.get(id); }
  function available(d) {return (doorStyle(d)||d?.url&&d.bounds) && [d.width_m,d.depth_m,d.height_m].every(n=>Number(n)>0) && getScale()>0;}
  function fittingDoor(){
    return armed&&(rowById(moving)?.door_swing!=null||openingKind(entry(armed))==='door');
  }
  function cancel() {
    if(deskPlacement){
      deskPlacement=null;
      queueMicrotask(()=>{if(!disposed&&active&&!armed&&!selected&&!templateId)editing(false);});
      invalidate();
    }
    jamb=null;placingSecret=false;gesture=null;armed=null;moving=null;preview.replaceChildren();
    notify('');
  }
  // The icon stays upright with a fixed screen size as the camera zooms.
  function syncEyes(){
    if(!eyes.childElementCount)return;
    const m=parent.getScreenCTM();
    const scale=Math.hypot(m?.a||0,m?.b||0)||1;
    for(const icon of eyes.children){
      const o=rowById(icon.dataset.secretEye);
      if(!o)continue;
      const a=Number(o.rotation)*Math.PI/180;
      let dx=Math.sin(a)*22,dy=-Math.cos(a)*22;
      if(dy>0){dx=-dx;dy=-dy;}
      if(o.y*scale+dy<15||o.x*scale+dx<15||o.x*scale+dx>map.width*scale-15){dx=-dx;dy=-dy;}
      icon.setAttribute('transform','translate('+o.x+' '+o.y+') scale('+(1/scale)+') translate('+dx+' '+dy+')');
    }
  }
  function toggleEye(id){
    const row=rowById(id);
    if(armed||gesture||pending||!manager||!row?.secret_door)return;
    void save('edit',row.id,{player_visible:!row.player_visible},'eye');
  }
  function draw() {
    layer.style.display=shown?'':'none';
    inputLayer.style.display=active&&shown?'':'none';
    eyes.replaceChildren();
    hitTargets.replaceChildren();
    pieces.replaceChildren();
    if(previousAngles.size){
      const ids=new Set(rows.map(o=>o.prepared_id||o.id));
      for(const id of previousAngles.keys())if(!ids.has(id))previousAngles.delete(id);
    }
    if(!manager){
      mask.innerHTML=areas().filter(a=>a.status==='explored').map(a=>mapShapeTag(a,'fill="white"')).join('')+
        areas().filter(a=>a.status!=='explored').map(a=>mapShapeTag(a,'fill="black"')).join('');
      pieces.setAttribute('mask','url(#'+mask.id+')');
    }
    let selectionOverlay=null;
    for(const saved of rows) {
      const row=gesture?.id===saved.id?{...saved,...gesture.patch}:saved;
      const key=row.prepared_id||row.id;
      const art=objectArt(entry(row.object_definition_id),row,getScale(),gesture?undefined:previousAngles.get(key));
      if(!art)continue;
      const {group,w,h,door}=art;
      if(door)previousAngles.set(key,doorAngle(row));
      group.dataset.objectId=row.id;
      const kind=door?'door':row.opening?.kind||row.opening_kind;
      if(kind){
        group.dataset.opening=kind;
        if(!door&&(row.opened||row.opening?.grade===-1)){
            const lid=group.firstElementChild;
            lid.setAttribute('transform','translate(0 '+(-h*.73)+') scale(1 .5)');
            group.append(svg('rect',{x:-w/2,y:-h/2,width:w,height:h,fill:'#29150f',stroke:'#c89b5c','stroke-width':h*.08}));
        }
      }
      if(manager && !row.player_visible)group.setAttribute('opacity','.55');
      if(manager&&row.secret_door&&shown&&(active||live)&&!armed&&!gesture)
        eyes.append(secretEye(row,()=>toggleEye(row.id),true));
      if(active){
        const target=svg('g',{transform:group.getAttribute('transform'),'data-object-hit':row.id});
        hitTargets.append(target);
        const panels=doorPanels(w,door&&doubleDoor(entry(row.object_definition_id)));
        const hitHeight=door?Math.max(h,panels[0].width*.19):h;
        const box=svg('rect',{x:-w/2,y:-hitHeight/2,width:w,height:hitHeight,fill:'transparent','pointer-events':'all'});
        target.append(box);
        if(door&&doorAngle(row)){
          for(const {hinge,sign,width,center} of panels){
            const swung=box.cloneNode();
            swung.setAttribute('width',width);swung.setAttribute('x',center-width/2);
            swung.setAttribute('transform','rotate('+(sign*doorAngle(row))+' '+hinge+' 0)');
            target.append(swung);
          }
        }
        if(row.id===selected){
          selectionOverlay=svg('g',{transform:group.getAttribute('transform'),'data-object-hit':row.id});
          if(row.secret_door){
            const depth=getScale()*(row.passage_depth_m??defaultPassageDepth);
            selectionOverlay.append(svg('rect',{x:-w/2,y:-depth/2,width:w,height:depth,class:'living-outline',
              'stroke-dasharray':'4 4','pointer-events':'none','data-passage-outline':''}));
          }
          selectionOverlay.append(svg('rect',{x:-w/2,y:-h/2,width:w,height:h,class:'living-outline','pointer-events':'none'}));
          if(!row.locked){
            const screen=layer.getScreenCTM();
            const r=(matchMedia('(pointer:coarse)').matches?10:7)/(Math.hypot(screen?.a||1,screen?.b||0)||1);
            if(door){
              const side=Math.sign(row.door_swing??90);
              for(const {hinge,sign,width} of panels){
                const arc='M '+(hinge+sign*width)+' 0 A '+width+' '+width+' 0 0 '+(side*sign>0?1:0)+' '+hinge+' '+side*width;
                selectionOverlay.append(svg('path',{d:arc,class:'living-outline','stroke-dasharray':'5 5','pointer-events':'none'}));
              }
              for(const [action,x] of [['hinge',-w/2],['jamb',w/2]])
                selectionOverlay.append(svg('circle',{cx:x,cy:0,r,'data-handle':action,class:'living-handle','pointer-events':'all'}));
            }else{
              selectionOverlay.append(svg('line',{x1:0,x2:0,y1:-h/2,y2:-h/2-2*r,class:'living-outline'}));
              for(const [action,x,y] of [['rotate',0,-h/2-2*r],['scale',w/2,h/2]])
                selectionOverlay.append(svg('circle',{cx:x,cy:y,r,'data-handle':action,class:'living-handle','pointer-events':'all'}));
            }
          }
        }
      }
      pieces.append(group);
    }
    if(selectionOverlay)hitTargets.append(selectionOverlay);
    syncEyes();
  }
  function showJamb(p){
    const screen=layer.getScreenCTM(),r=7/(Math.hypot(screen?.a||1,screen?.b||0)||1);
    preview.append(svg('circle',{cx:p[0],cy:p[1],r,class:'living-handle'}));
  }
  function ghost(p) {
    preview.replaceChildren();
    p=destination(p);
    if(jamb)showJamb(jamb);
    if(!armed||!p)return;
    const d=entry(armed),row=rowById(moving);
    if(fittingDoor()){
      const fit=fitDoor(jamb,p,d,getScale());
      if(fit){
        const art=objectArt(d,{...row,...fit},getScale());
        if(art)preview.prepend(art.group);
      }
      showJamb(p);return;
    }
    const art=objectArt(d,{x:p[0],y:p[1],rotation:row?.rotation??d.default_rotation??0,scale_factor:row?.scale_factor??1},getScale());
    if(art)preview.append(art.group);
  }
  const button=(action,label)=>'<button type="button" class="btn" data-command="'+action+'">'+label+'</button>';
  const input=(key,label,value,options='')=>'<label>'+label+'<input type="number" data-value="'+key+'" value="'+escape(value)+'" '+options+'></label>';
  function list(){
    picker?.setArmed(armed);
    instancePicker.parentElement.hidden=!rows.length;
    instancePicker.replaceChildren(new Option('Välj placerat objekt',''),...rows.slice().reverse().map(row=>{
      const d=entry(row.object_definition_id);
      return new Option((d?.name||'Objekt')+' · '+format(row.x)+', '+format(row.y)+(row.secret_door?(row.player_visible?' · avslöjad lönndörr':' · dold lönndörr'):row.player_visible?'':' · dold'),row.id);
    }));
    instancePicker.value=selected||'';
  }
  function updateRoom(){
    if(roomArea&&roomHost?.isConnected)renderRoomObjects(roomHost,roomInstances(roomArea,rows,areas()),entry,
      (id,key,value)=>save('edit',id,key==='opening_grade'?lockPatch(rowById(id),value):{[key]:value},'room'),{loaded,pending,error:roomError||readError});
  }
  function inspect(){
    instancePicker.value=selected||'';
    const obj=rowById(selected),d=entry(templateId);
    if(d){
      const battle=!!d.battle_object_key;
      inspector.innerHTML='<fieldset><legend>'+escape(d.name)+' · objektmall</legend>'+
        '<label>Kategori<select data-template-category>'+categoryOptions+'</select></label><div class="living-fields">'+
        input('width_m','Längd (m)',d.width_m,'min=".001" step=".001"')+input('depth_m','Bredd (m)',d.depth_m,'min=".001" step=".001"')+
        input('height_m','Höjd (m)',d.height_m,'min=".001" step=".001"')+input('max_bep','Max BEP',d.max_bep,'min="0" step="1" '+(battle?'disabled':''))+
        '</div><label>Beskrivning<textarea data-description '+(battle?'disabled':'')+'>'+escape(d.description)+'</textarea></label>'+
        (battle?'<small>Beskrivning och Max BEP hämtas från Battle Library.</small>':'')+button('template','Spara mall')+
        (!d.campaign_id?'<details><summary>Skapa kampanjmall</summary><label>Namn på kampanjmallen<input type="text" data-copy-name></label>'+button('campaign-copy','Skapa i aktuell kampanj')+'</details>':'')+'</fieldset>';
      inspector.querySelector('[data-template-category]').value=d.library_category;
      return;
    }
    if(armed||!obj){inspector.innerHTML=armed?button('cancel','Avbryt placering'):'';return;}
    const def=entry(obj.object_definition_id),scale=Number(obj.scale_factor),lock=obj.locked?' disabled':'';
    inspector.innerHTML='<fieldset><legend>'+escape(def?.name)+'</legend><p>'+[def.width_m,def.depth_m,def.height_m].map(n=>format(n*scale)).join(' × ')+' m</p><div class="living-fields">'+
      input('rotation','Rotation (°)',obj.rotation,'step="any"'+lock)+input('scale_factor','Skala (%)',Number((scale*100).toFixed(3)),'min=".001" step="any"'+lock)+
      input('max_bep','Max BEP',obj.max_bep,'min="0" step="1"')+input('current_bep','Aktuell BEP',obj.current_bep,'min="0" step="1"')+
      '</div>'+button('values','Spara värden')+'<div class="living-actions">'+
      (obj.locked?'':button('move','Flytta'))+[['back','Längst bak'],['backward','Bakåt'],['forward','Framåt'],['front','Längst fram'],['duplicate','Duplicera'],['lock',obj.locked?'Lås upp position':'Lås position'],
       ...(obj.secret_door?[]:[['visibility',obj.player_visible?'Dölj för spelare':'Visa för spelare']]),['remove','Ta bort från kartan']].map(([k,v])=>button(k,v)).join('')+'</div>'+
      '<details><summary>Objektegenskaper</summary>'+[['movement_blocking','Blockerar rörelse'],['earth_blocked','Stoppar Jordväg (järn, bly eller magi)'],['light_blocking','Blockerar ljus'],['shadow_casting','Kastar skugga']].map(([k,v])=>'<label><input type="checkbox" data-flag="'+k+'" '+(obj[k]?'checked':'')+'> '+v+'</label>').join('')+'</details></fieldset>';
    const box=inspector.querySelector('fieldset');
    lockControl(box,obj,def,n=>save('edit',obj.id,lockPatch(obj,n)));
    if(obj.door_swing!=null||obj.opening?.kind==='door'||openingKind(def)==='door'){
      const controls=document.createElement('div');
      controls.className='living-door-controls';
      const angle=Math.abs(doorAngle(obj)),sealed=obj.opening?.grade>=0;
      const paired=doubleDoor(def);
      controls.innerHTML='<label class="living-secret"><input type="checkbox" data-flag="secret_door" '+(obj.secret_door?'checked':'')+'> Lönndörr'+
        '<small>'+(obj.secret_door?(obj.player_visible?'Avslöjad för spelarna.':'Dold för spelarna.'):'Döljs när du markerar rutan.')+'</small></label>'+
        (obj.secret_door?'<label>Väggdjup (m)<input type="number" min="0.01" step="any" required data-passage-depth value="'+
          escape(obj.passage_depth_m??defaultPassageDepth)+'" '+(obj.locked?'disabled':'')+'></label>'+
          '<small>Den streckade ramen ska nå genom hela muren. Avslöja och öppna för att släppa igenom ljus och figurer.</small>':'')+
        '<label>Öppningsvinkel <output>'+angle+'°</output><input type="range" min="0" max="90" value="'+angle+'" data-angle '+(sealed?'disabled':'')+'></label>'+
        (sealed?'<small>Välj Stängd (olåst) innan du ändrar vinkeln.</small>':'')+
        (obj.locked?'':'<div class="living-actions">'+(paired?'':button('hinge','Byt gångjärnssida'))+button('direction','Byt öppningshåll')+'</div>')+
        (paired?'<small>Bågarna visar hur båda dörrbladen öppnas.</small>':'<small>Den runda tappen visar gångjärnet. Den streckade bågen visar hur dörren öppnas.</small>');
      const line=document.createElement('div');line.className='living-secret-row';
      line.append(controls.querySelector('.living-secret'));
      if(obj.secret_door)line.append(secretEye(obj,()=>toggleEye(obj.id)));
      box.querySelector('legend').after(line);
      box.append(controls);
    }
  }
  const table='arcane_object_definitions';
  async function loadCatalog(){
    const all=[],pageSize=200;
    const fields='id,name,active,campaign_id,library_category,object_type,footprint,image_asset_key,image_revision,image_crop,width_m,depth_m,height_m,default_rotation';
    for(let offset=0;;offset+=pageSize){
      const batch=await dbJson(table+'?select='+fields+'&active=eq.true&or=(campaign_id.is.null,campaign_id.eq.'+encodeURIComponent(map.campaign_id)+')&order=name,id&limit='+pageSize+'&offset='+offset);
      all.push(...batch);
      if(disposed||batch.length<pageSize)return all;
    }
  }
  function freshArt(d){
    const old=entry(d.id);
    return old?.url&&old.bounds&&old.image_asset_key===d.image_asset_key&&old.image_revision===d.image_revision&&
      JSON.stringify(old.image_crop)===JSON.stringify(d.image_crop)&&Date.now()-old.artTime<1200000;
  }
  async function prepare(items,ready,current){
    const missing=items.filter(d=>!doorStyle(d)&&!freshArt(d));
    const urls=missing.length?await objectImageUrls(missing):new Map();
    // Bound full-resolution alpha scans, particularly on mobile.
    for(let i=0;i<items.length&&current();i+=3){
      await Promise.all(items.slice(i,i+3).map(async d=>{
        const old=entry(d.id);
        const art=doorStyle(d)?d:freshArt(d)?{...old,...d}:await loadArt(d,urls.get(d.image_asset_key)||'');
        if(current()){definitions.set(d.id,art);ready(art);}
      }));
    }
  }
  async function placedDefinitions(objects,reload){
    const ids=[...new Set(objects.map(o=>o.object_definition_id))],found=[];
    const needed=ids.filter(id=>reload||!entry(id));
    for(let i=0;i<needed.length;i+=60){
      found.push(...await dbJson(table+'?select=*&id=in.('+needed.slice(i,i+60).map(encodeURIComponent).join(',')+')'));
    }
    return [...found,...ids.filter(id=>!needed.includes(id)).map(entry)];
  }
  async function editTemplate(d){
    if(!d||!active||pending)return;
    cancel();selected=null;templateId=d.id;draw();inspector.replaceChildren();notify('Hämtar mall…');
    try{
      const [full]=await dbJson(table+'?select=*&id=eq.'+encodeURIComponent(d.id));
      if(disposed||!active||templateId!==d.id)return;
      if(!full)throw Error('Objektmallen saknas.');
      definitions.set(d.id,{...entry(d.id),...full});inspect();notify('');
    }catch(error){if(!disposed&&templateId===d.id){templateId=null;inspect();notify(error.message);}}
  }
  const picker=manager?createObjectPicker({map,opener:panel.querySelector('[data-open-library]'),canEdit:!live&&activeUser()?.admin,
    loadCatalog,prepare,available,pick,showMap:onPick,edit:editTemplate,
    drag(id,transfer,secret){if(!active||pending||!available(entry(id)))return;cancel();placingSecret=secret||concealedTemplate(entry(id));draggedDefinition=id;armed=id;templateId=null;selected=null;transfer.setData('application/x-alea-map-object',id);transfer.effectAllowed='copy';draw();},
    endDrag(){draggedDefinition=null;if(!jamb)cancel();else picker.hide();draw();list();inspect();}
  }):null;
  async function refresh(reloadCatalog=false) {
    const version=++request,current=()=>!disposed&&request===version;
    if(reloadCatalog)picker?.invalidate();
    try {
      const objects=manager?await rpc('read_living_map_objects',{p_map_id:map.id,p_live:live}):await rpc('read_adventure_player_objects',{p_map_id:map.id});
      if(!current())return;
      const fresh=manager?await placedDefinitions(objects,reloadCatalog):[...new Map(objects.map(o=>[o.definition.id,o.definition])).values()];
      if(!current())return;
      if(!manager){
        // Remove revoked instances before starting any image work.
        rows=objects;
        const permitted=new Set(fresh.map(d=>d.id));
        for(const id of definitions.keys())if(!permitted.has(id))definitions.delete(id);
        draw();
      }
      await prepare(fresh,()=>{},current);
      if(!current())return;
      if(manager){
        const passages=wallPassages(objects,o=>entry(o.object_definition_id)),key=JSON.stringify(passages);
        if(key!==passageState){passageState=key;onPassages(passages);}
      }
      if(live){
        // Keep the embedded combat view in sync without polling or sharing GM rows.
        const next=JSON.stringify(objects.filter(o=>o.door_swing!=null||o.opening_kind==='door'||o.opening?.kind==='door'||o.secret_door)
          .map(o=>[o.id,o.player_visible,o.x,o.y,o.rotation,o.scale_factor,o.door_swing,o.opened,o.opening?.grade,
            o.secret_door,o.passage_depth_m,o.movement_blocking,o.light_blocking]));
        if(doorState!==undefined&&doorState!==next)window.dispatchEvent(new CustomEvent('alea-map-doors-changed',{detail:map.id}));
        doorState=next;
      }
      rows=objects;loaded=true;readError='';
      // A first live edit snapshots every prepared object under a new ID.
      if(selected&&!rowById(selected))selected=rows.find(o=>o.prepared_id===selected)?.id??null;
      draw();if(manager){list();updateRoom();if(!inspector.contains(document.activeElement))inspect();}
    }catch(error){
      if(!disposed && version===request){
        if(!manager){rows=[];definitions.clear();draw();}
        readError='Objekten kunde inte läsas. '+error.message;notify(readError);updateRoom();
      }
    }finally{if(current())invalidate();}
  }
  async function save(action,id,values={},origin='editor') {
    if(!manager||pending||disposed)return;
    if(origin==='eye'){
      if(!rowById(id)?.secret_door||(!active&&!live)||(live&&!adventureCanManage()))return;
    }else if(origin==='wheel'){
      if(!live||!shown||active||!loaded||readError||!adventureCanManage()||!rowById(id))return;
    }else if(origin==='room'){
      if(!live||!adventureCanManage()||!roomHost?.isConnected||!roomInstances(roomArea,rows,areas()).some(o=>o.id===id))return;
    }else if(origin==='desk'){
      if(!forDesk()||active||!loaded||readError||!rowById(id))return;
    }else if(!active)return;
    roomError='';pending=true;panel.inert=true;updateRoom();notify('Sparar…');invalidate();
    try{
      const result=await rpc('edit_living_map_object',{p_map_id:map.id,p_live:live,p_action:action,p_id:id,p_values:values});
      if(disposed)return;
      if(origin==='editor')selected=action==='remove'?null:result;
      if(action==='place'||action==='place_door')picker?.remember(values.definition);
      await refresh();
      inspect();notify('Sparat.');
      for(const other of editors)if(other!==api&&other.map.id===map.id)void other.refresh();
      return result;
    }catch(error){roomError='Kunde inte spara. '+error.message;notify(roomError);await refresh();}
    finally{pending=false;panel.inert=false;if(!disposed){updateRoom();invalidate();}}
  }
  function pick(id,secret=false) {
    if(!active||pending||!available(entry(id)))return;
    cancel();placingSecret=secret||concealedTemplate(entry(id));selected=null;templateId=null;armed=id;list();inspect();draw();
    if(fittingDoor())picker.hide();
    notify(fittingDoor()?(placingSecret?'Lönndörr · ':'')+'Markera gångjärnet först och därefter motsatt karm.':'Placera '+entry(id).name+' på kartan.');onPick();
  }
  function place(p) {
    if(deskPlacement&&(!forDesk()||!deskPlacement.valid())){cancel();return;}
    const hidden=deskPlacement?.hidden?{player_visible:false}:{};
    p=destination(p);
    if(!armed||!p)return;
    const definition=armed,id=moving,secret=placingSecret;
    if(fittingDoor()){
      if(!jamb){
        jamb=p;ghost(null);inspect();list();notify('Markera motsatt karm. Första punkten är gångjärnet.');invalidate();return;
      }
      const fit=fitDoor(jamb,p,entry(definition),getScale());
      if(!fit){notify('Välj en annan punkt för den motsatta karmen.');return;}
      cancel();
      if(id)void save('edit',id,fit);
      else void save('place_door',crypto.randomUUID(),{definition,...fit,...hidden,...(secret?{secret_door:true,player_visible:false}:{})});
      return;
    }
    cancel();
    if(id)void save('edit',id,{x:p[0],y:p[1]});
    else void save('place',crypto.randomUUID(),{definition,x:p[0],y:p[1],...hidden});
  }
  on(panel.querySelector('[data-place-door]'),'click',()=>{if(active&&!pending)void picker.open({doors:true});});
  on(instancePicker,'change',()=>{
    cancel();selected=instancePicker.value||null;templateId=null;inspect();list();draw();notify('');
  });
  on(panel,'click',async e=>{
    const el=e.target.closest('button');if(!el||pending)return;
    const action=el.dataset.command;
    if(!action)return;
    if(action==='cancel'){cancel();inspect();list();notify('');return;}
    const fields=[...inspector.querySelectorAll('[data-value]:enabled')];
    if(['template','campaign-copy','values'].includes(action)&&!fields.every(f=>f.reportValidity()))return;
    const values=Object.fromEntries(fields.map(f=>[f.dataset.value,f.value===''?null:f.valueAsNumber]));
    if(action==='template'||action==='campaign-copy'){
      const d=entry(templateId),copy=action==='campaign-copy';
      values.library_category=inspector.querySelector('[data-template-category]').value;
      if(!d.battle_object_key)values.description=inspector.querySelector('textarea').value;
      if(copy){
        const nameInput=inspector.querySelector('[data-copy-name]');
        if(!nameInput.value.trim()){notify('Ange ett namn på kampanjmallen.');nameInput.focus();return;}
        for(const key of ['object_type','image_asset_key','image_crop','footprint','default_rotation','movement_blocking','light_blocking','shadow_casting'])
          values[key]=d[key];
        const id=crypto.randomUUID();
        Object.assign(values,{id,object_key:'campaign-'+id,campaign_id:map.campaign_id,name:nameInput.value.trim()});
        if(d.battle_object_key)Object.assign(values,{description:d.description,max_bep:d.max_bep});
      }
      try{
        pending=true;panel.inert=true;
        const saved=await dbJson('arcane_object_definitions'+(copy?'':'?id=eq.'+encodeURIComponent(d.id)),{
          method:copy?'POST':'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(values)});
        if(!saved?.length)throw new Error('Objektmallen kunde inte sparas.');
        if(disposed)return;
        definitions.set(saved[0].id,{...entry(d.id),...saved[0]});
        if(copy){picker.chooseCampaign();templateId=saved[0].id;}
        await refresh(true);inspect();notify(copy?'Kampanjmallen har skapats.':'Objektmallen har sparats.');
        for(const other of editors)if(other!==api)void other.refresh(true);
      }catch(error){notify(error.message);}finally{pending=false;panel.inert=false;}
      return;
    }
    const obj=rowById(selected);if(!obj)return;
    if((action==='hinge'||action==='direction')&&!obj.locked){
      const values={door_swing:-(obj.door_swing??90)};
      if(action==='hinge')values.rotation=bearing(Number(obj.rotation)+180);
      await save('edit',obj.id,values);return;
    }
    if(action==='move'&&!obj.locked){
      cancel();moving=obj.id;armed=obj.object_definition_id;inspect();
      notify(fittingDoor()?'Markera gångjärnet och därefter motsatt karm.':'Välj objektets nya position på kartan.');onPick();return;
    }
    if(action==='values'){
      if('scale_factor' in values)values.scale_factor/=100;
      const patch=Object.fromEntries(Object.entries(values).filter(([k,v])=>v!==(obj[k]===null?null:Number(obj[k]))));
      if(Object.keys(patch).length)await save('edit',selected,patch);
    } else if(action==='lock')await save('edit',selected,{locked:!obj.locked});
    else if(action==='visibility')await save('edit',selected,{player_visible:!obj.player_visible});
    else await save(action,selected,action==='duplicate'?{new_id:crypto.randomUUID()}:{});
  });
  function anglePatch(obj,angle){
    return {opening_grade:angle?-1:null,door_swing:Math.sign(obj.door_swing??90)*(angle||90)};
  }
  on(panel,'input',e=>{
    if(!e.target.matches('[data-angle]'))return;
    const obj=rowById(selected),angle=e.target.valueAsNumber;
    if(!obj||obj.opening?.grade>=0)return;
    e.target.parentNode.querySelector('output').value=angle+'°';
    const pivots=pieces.querySelectorAll('[data-object-id="'+CSS.escape(selected)+'"] [data-door-leaf]');
    const w=geometry().pixelSize(entry(obj.object_definition_id),getScale()*obj.scale_factor)?.width;
    if(pivots.length&&w){
      const value=angle*Math.sign(obj.door_swing??90);
      doorPanels(w,pivots.length===2).forEach(({sign,hinge},i)=>{
        pivots[i].setAttribute('transform','rotate('+(sign*value)+' '+hinge+' 0)');
      });
      previousAngles.set(obj.prepared_id||obj.id,value);
    }
  });
  on(panel,'change',e=>{
    if(e.target.matches('[data-passage-depth]')){
      if(e.target.reportValidity())void save('edit',selected,{passage_depth_m:e.target.valueAsNumber});
      else e.target.value=e.target.defaultValue;
      return;
    }
    if(e.target.matches('[data-angle]')){
      const obj=rowById(selected);
      if(obj&&!(obj.opening?.grade>=0))void save('edit',obj.id,anglePatch(obj,e.target.valueAsNumber));
    }
    if(e.target.dataset.flag)void save('edit',selected,{[e.target.dataset.flag]:e.target.checked});
  });
  function acceptDrag(e){
    if(!active||!draggedDefinition||!e.dataTransfer.types.includes('application/x-alea-map-object'))return;
    stop(e);e.dataTransfer.dropEffect='copy';armed=draggedDefinition;ghost(pos(e));
  }
  on(inputLayer,'dragenter',acceptDrag);
  on(inputLayer,'dragover',acceptDrag);
  on(inputLayer,'drop',e=>{
    if(!active||pending||!draggedDefinition||e.dataTransfer.getData('application/x-alea-map-object')!==draggedDefinition)return;
    stop(e);armed=draggedDefinition;place(pos(e));
  });
  on(inputLayer,'pointerdown',e=>{
    if(!active||e.button!==0)return;
    if(pending||!e.isPrimary){stop(e);cancel();draw();inspect();return;}
    stop(e);const p=pos(e);if(!valid(p))return;
    const id=e.target.closest('[data-object-hit]')?.dataset.objectHit;
    const obj=rowById(id);templateId=null;
    if(!armed)selected=id||null;
    const mode=armed?'place':e.target.dataset.handle||'move';
    gesture={mode,id,pointer:e.pointerId,start:p,screen:[e.clientX,e.clientY],patch:{},obj};
    inputLayer.setPointerCapture(e.pointerId);draw();inspect();
  });
  on(inputLayer,'pointermove',e=>{
    if(!active)return;
    const p=pos(e);if(armed)ghost(p);
    if(!gesture||e.pointerId!==gesture.pointer||!p)return;
    stop(e);
    const {mode,obj,start}=gesture;if(!obj||obj.locked||mode==='place')return;
    const dx=p[0]-obj.x,dy=p[1]-obj.y,ax=start[0]-obj.x,ay=start[1]-obj.y;
    if(mode==='hinge'||mode==='jamb'){
      const def=entry(obj.object_definition_id);
      const ends=doorEnds(obj,Number(def.width_m)*obj.scale_factor*getScale());
      ends[mode==='hinge'?0:1]=destination(p);
      gesture.patch=fitDoor(...ends,def,getScale())||{};
    }else if(mode==='rotate')gesture.patch={rotation:Number(obj.rotation)+(Math.atan2(dy,dx)-Math.atan2(ay,ax))*180/Math.PI};
    else if(mode==='scale')gesture.patch={scale_factor:Number(obj.scale_factor)*Math.max(.001,Math.hypot(dx,dy)/Math.max(.001,Math.hypot(ax,ay)))};
    else {
      const target=destination([Number(obj.x)+p[0]-start[0],Number(obj.y)+p[1]-start[1]]);
      gesture.patch=target?{x:target[0],y:target[1]}:{};
    }
    draw();
  });
  on(inputLayer,'pointerup',e=>{
    if(!gesture||e.pointerId!==gesture.pointer)return;
    stop(e);const g=gesture,p=pos(e);gesture=null;
    if(g.mode==='place'&&Math.hypot(e.clientX-g.screen[0],e.clientY-g.screen[1])<12)place(p);
    else if(g.obj&&!g.obj.locked&&valid(p)&&Object.keys(g.patch).length &&
      (!('x' in g.patch)||valid([g.patch.x,g.patch.y])))void save('edit',g.id,g.patch);
    draw();
  });
  on(inputLayer,'pointercancel',e=>{if(gesture?.pointer===e.pointerId){cancel();draw();inspect();list();}});
  on(inputLayer,'lostpointercapture',e=>{if(gesture?.pointer===e.pointerId){gesture=null;draw();}});
  on(inputLayer,'pointerleave',()=>ghost(null));
  on(inputLayer,'click',e=>{if(active)stop(e);});
  on(window,'keydown',e=>{if(active&&e.key==='Escape'){picker?.hide();cancel();selected=null;inspect();draw();list();notify('');}});
  function editing(value){
    value=Boolean(manager&&value);if(active===value)return;
    active=value;
    for(const btn of panel.querySelectorAll('[data-open-library],[data-place-door]'))btn.disabled=!active;
    cancel();selected=null;templateId=null;
    if(active){parent.append(inputLayer,eyes);onEnter();}else picker?.hide();
    draw();list();inspect();invalidate();
  }
  const api={map,live,panel,refresh,draw,syncEyes,editing,
    olympus:manager&&live?{
      subscribe(fn){observers.add(fn);return ()=>observers.delete(fn);},
      read(){
        if(!forDesk())return null;
        return {rows:readError?[]:rows,definition:entry,loaded,error:readError,saveError:roomError,pending,
          editing:active,placing:!!deskPlacement,notice:status.textContent};
      },
      async catalog(){return forDesk()?loadCatalog():[];},
      async arm(def,hidden,valid){
        const ok=()=>forDesk()&&!active&&!pending&&loaded&&!readError&&valid();
        if(!ok())return false;
        if(!available(entry(def.id)))await prepare([def],()=>{},ok);
        if(!ok()||!available(entry(def.id)))return false;
        editing(true);pick(def.id);
        deskPlacement={valid,hidden};invalidate();return true;
      },
      place(x,y){
        if(deskPlacement&&!pending&&Number.isFinite(x)&&Number.isFinite(y)){
          place([x,y]);invalidate();
        }
      },
      stop(){if(deskPlacement)editing(false);},
      change(id,values){return save(values?'edit':'remove',id,values||{},'desk');},
      highlight(id){
        if(!forDesk()||!rowById(id))return;
        pieces.querySelector('[data-object-id="'+CSS.escape(id)+'"]')?.animate?.(
          [{filter:'none'},{filter:'brightness(1.7) drop-shadow(0 0 4px #ffbf64)'},{filter:'none'}],
          {duration:1150,easing:'ease-in-out'});
      }
    }:null,
    menuObject(point){
      if(!live||!shown||active||disposed||!loaded||readError||pending||!valid(point))return;
      const hit=objectAt(point,{rows,definition:entry,manager,areas:manager?[]:areas(),mapId:map.id,
        size:(row,def)=>geometry().pixelSize(def,getScale()*Number(row.scale_factor??1))});
      if(!hit)return;
      const {id,title,subtitle,change}=hit;
      const items=[];
      if(change!==undefined&&adventureCanManage()){
        items.push({id:change===-1?'open':'close',label:change===-1?'Öppna':'Stäng',
          run:()=>save('edit',id,lockPatch(rowById(id),change),'wheel')});
      }
      return {id,title,subtitle,items};
    },
    roomObjects(){
      return live&&shown&&!active&&!disposed&&!readError&&loaded?{rows,definition:entry,player:!manager}:null;
    },
    get active(){return active;},updateScale(){const scale=getScale();if(scale===lastScale){syncEyes();return;}lastScale=scale;draw();if(manager){list();picker?.update();}},show(value){if(value!==shown){shown=value;draw();}},
    openLibrary(){if(active)void picker?.open();},
    closeLibrary(){picker?.hide();},
    room(host,area){if(live&&manager){roomHost=host;roomArea=area;updateRoom();}},
    blocks(point,end){
      if(!manager)return false;
      if(!loaded||readError)return true;
      return rows.some(row=>{
        if(!row.movement_blocking)return false;
        const size=geometry().pixelSize(entry(row.object_definition_id),getScale()*Number(row.scale_factor));
        return end?intersectsObjectStep(row,size,point,end):containsObjectPoint(row,size,point);
      });
    },
    runtime(id){
      const o=rowById(id),d=o&&entry(o.object_definition_id);if(!d)return null;
      const scale=Number(o.scale_factor??1),w=d.width_m*scale,h=d.depth_m*scale;
      return {id,definitionId:d.id,position:{x:+o.x,y:+o.y},width_m:w,depth_m:h,height_m:d.height_m*scale,rotation_degrees:+o.rotation,
        footprint:geometry().footprint(w,h,o.rotation),movement_blocking:o.movement_blocking,light_blocking:o.light_blocking,shadow_casting:o.shadow_casting};
    },destroy(){disposed=true;picker?.destroy();roomHost=null;events.abort();editors.delete(api);layer.remove();inputLayer.remove();eyes.remove();panel.remove();}};
  on(window,'alea-object-library-changed',()=>{if(manager)void refresh(true);});
  editors.add(api);draw();void refresh();return api;
}

window.openArcaneObjectLibrary=async id=>{
  await openMapAreaEditor(id);
  await window.aleaKartakademin?.openObjects(id);
};
window.syncArcaneMapObjects=(id,force)=>{if(force)return Promise.all([...editors].filter(e=>e.live&&e.map.id===id).map(e=>e.refresh()));};
window.renderArcaneMapObjects=()=>{for(const editor of editors)if(editor.live)editor.draw();};
window.getArcaneMapObjectRuntimeData=id=>[...editors].map(e=>e.runtime(id)).find(Boolean)??null;
