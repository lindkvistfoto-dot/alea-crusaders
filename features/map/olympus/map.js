import {createWorkspace} from './workspace.js';
import {createSelection} from './selection.js';
import {createCameraSlots} from './camera.js';
import {createPlacement} from './placement.js';
import {readManuscript} from './manuscript.js';

// Adapt the existing GM map. The original owner still resolves coordinates,
// validates footprints, handles drafts and performs every authoritative write.
export function bindOlympus({v,user,reuse,anchor,viewport,menu,battle,authorized,ready,sourceField,
  idle,begin,move,release,clear,mutateFigure,command,startReason,portrait}){
  let workspace,closed=false;
  const allowed=()=>!closed&&authorized();
  const free=()=>!v.objects?.active&&!v.placingCompanion&&!window.aleaDetailMaps?.picking();
  const sync=()=>workspace?.sync();
  const selection=createSelection({host:viewport,surface:v.layer,tokenSelector:'[data-figure-id]',
    active:()=>allowed()&&v.ready&&!v.encounter&&!v.busy&&free()&&idle(),onChange:sync});
  const separate=()=>!!(v.encounter&&v.separateBoard);
  const scope=()=>allowed()?{user,campaign:v.campaign,map:separate()?v.separateBoard.map.id:v.map.id,separate:separate()}:null;
  const camera=createCameraSlots({scope,menu,
    read:()=>separate()?battle()?.slotCamera?.read():mapView,
    apply:state=>{
      if(separate())return battle()?.slotCamera?.apply(state)??false;
      Object.assign(mapView,state);applyMapTransform();
    }
  });
  const blocked=()=>v.encounter||v.pausedEncounter?'Placering är låst under pågående eller pausad strid.':
    !v.session?'Starta ett spelmöte för att placera figurer.':
    v.sourceError?'Figurregistret kunde inte läsas.':
    !free()?'Avsluta den andra kartåtgärden först.':
    v.busy?'Sparar…':
    !ready()||!v.hexLoaded||!v.sourceRoster?'Väntar på en färdig karta och figurregister.':'';
  const choices=category=>v.sourceRoster?.[category]||[];
  const key=row=>sourceField(row)+':'+row[sourceField(row)];
  const placement=createPlacement({viewport,begin,move,release,clear,changed:sync,
    resolve(spec){
      if(!allowed()||blocked()||spec.owner!==v||spec.session!==v.session||spec.draft!==v.draftMode)return;
      if(spec.instance){
        const row=v.rows.find(r=>r.id===spec.instance);
        return row&&!row.unavailable?{revision:v.version,row}:undefined;
      }
      const row=choices(spec.category).find(r=>key(r)===spec.id);
      if(!row||row.unavailable)return;
      return {revision:v.version,row:{...row,player_visible:spec.category==='character'||!spec.hidden}};
    }
  });
  function read(category){
    const fight=battle(),t=placement.current;
    const rows=v.encounter?fight?.rows||[]:v.rows.map(r=>({id:r.id,name:r.name,active:r.id===v.selected,
      detail:'Hex '+r.q+', '+r.r+' · '+(r.player_visible?'Synlig':'Dold')}));
    const turn=v.encounter?fight?.turn||'Strid':v.pausedEncounter?'Pausad strid':v.draftMode?'Uppställning':'Utforskning';
    const map=scope().map;
    return {map,context:(separate()?v.separateBoard.map:v.map).name+' · '+turn,
      blocked:blocked(),choices:choices(category).map(row=>({id:key(row),name:row.name})),
      armed:t?(t.saving?'Sparar…':t.source.row.name+' · '+(t.source.row.player_visible?'Synlig':'Dold')+' · Esc avbryter'):'',
      dragging:!!t?.nonce,rows,turn,selected:v.encounter?fight?.selected||[]:selection.ids(),
      room:separate()?null:readManuscript(),slots:camera.list()};
  }
  function destroy(){
    if(closed)return;
    closed=true;v.olympusSync=null;
    workspace?.destroy();placement.destroy();selection.destroy();
  }
  const actions={
    stop:placement.stop,
    arm:(spec,event)=>placement.arm({...spec,owner:v,session:v.session,draft:v.draftMode},event),
    clear(){if(v.encounter)battle()?.clear();else selection.clear();},
    focus(id){
      if(v.encounter)return battle()?.focus(id);
      if(v.ready&&v.rows.some(r=>r.id===id)){v.selectFigure(id);v.focusCamera('KeyC');}
    },
    camera(method,slot,name){
      if(!v.ready||v.busy||v.encounter&&!battle())return false;
      return camera[method](slot,name);
    }
  };
  const control={v,battle,blocked,placement,mutateFigure,command,startReason,portrait};
  const binding={authorized:allowed,read,actions,onExit:destroy,control};
  workspace=reuse?reuse(binding):createWorkspace({anchor,user,...binding});
  v.olympusSync=sync;
  let session=v.session;
  return {placement,destroy,
    handoff(nextUser){
      if(closed||nextUser!==user)return;
      const resume=workspace.suspend();
      workspace=null;
      destroy();
      return resume;
    },
    update(){
      if(!allowed()){destroy();return;}
      if(v.encounter||v.session!==session||!v.ready)selection.clear();
      if(v.session!==session||v.encounter||v.pausedEncounter)placement.stop();
      session=v.session;
      placement.validate();sync();
    }
  };
}
