import './adventure-battle-setup.css';
const fields={character:'character_id',npc_character:'npc_character_id',npc:'npc_id',monster:'monster_id'};
const kinds=Object.fromEntries(Object.entries(fields).map(([kind,field])=>[field,kind]));

// Draft saves contain positions and visibility only. Recover the shape from
// the GM's map-scoped scene on every load. Never infer identity from a name,
// a starting coordinate (figures can move), or the order of repeated actors.
export function withSceneFootprints(draft,scenes,selected){
  if(!draft?.figures)return draft;
  const scene=selected?scenes?.find(s=>s.id===selected):scenes?.length===1?scenes[0]:null;
  if(!scene?.slots?.length)return draft;
  const figures=draft.figures.map(row=>{
    const kind=row.kind==='npc_character'?'character':row.kind;
    const matches=scene.slots.filter(s=>s.source_type===kind&&s.source_id===row.source_id);
    const footprint=matches.length===1?matches[0].footprint:null;
    return footprint?{...row,footprint:{shape:footprint.shape,facing:footprint.facing}}:row;
  });
  return {...draft,figures};
}

export function battleDraftRows(draft,roster){
  const known=new Map(Object.values(roster||{}).flat().map(row=>{
    const field=Object.keys(kinds).find(key=>row[key]);
    return [kinds[field]+':'+row[field],row];
  }));
  return (draft?.figures||[]).map((row,i)=>{
    const source=known.get(row.kind+':'+row.source_id);
    return {...source,[fields[row.kind]]:row.source_id,id:row.id,q:row.q,r:row.r,footprint:row.footprint,
      player_visible:row.player_visible,unavailable:!!roster&&!source,
      name:source?.name||'Figur '+(i+1)};
  });
}

export function toBattleDraft(rows){
  return rows.map(({id,q,r,player_visible,...row})=>{
    const field=Object.keys(kinds).find(key=>row[key]);
    return {id,kind:kinds[field],source_id:row[field],q,r,player_visible};
  });
}

// Both DEV boards use prepared enemy slots, independent of Kandra checkpoints.
const bystridPlaytestMap='c1c82cce-073d-4c3f-8f0c-b7244c759521';
const generalprovCampaign='8cc37c85-5b1a-4fea-805f-9b9862e698dc';
const generalprovMap='96cc5310-4bfe-4fb8-b68e-24f057644d3a';
const developmentProject='https://wkiuyklzzroavclnsxna.supabase.co';
export function isGeneralprov110(campaign,mapId){
  return campaign===generalprovCampaign&&mapId===generalprovMap;
}
export function bystridFoundation(map,campaign,project){
  if(project===developmentProject&&(map?.id===bystridPlaytestMap||isGeneralprov110(campaign,map?.id)))
    return {width:map.width,height:map.height};
}
export function canResetBystridTest(v,project){
  const testBoard=v?.map?.id===bystridPlaytestMap||isGeneralprov110(v?.campaign,v?.map?.id);
  return project===developmentProject && testBoard &&
    v.gm && v.ready && v.session && v.grid && v.draftMode && v.draft?.revision>0 &&
    !v.draftError && !v.encounter && !v.pausedEncounter && !v.busy &&
    v.rows.some(row=>row.monster_id && !row.unavailable) &&
    !v.rows.some(row=>row.unavailable);
}
export function freshTestEnemies(rows,makeId=()=>crypto.randomUUID()){
  // Figure vitals follow the slot ID. New monster slots keep start hexes and
  // visibility but do not inherit KP or status from a completed attempt.
  return rows.map(row=>row.monster_id?{...row,id:makeId()}:row);
}

export function battleStartBlock({current,separate,rows,rosterLoaded,draftError,revealed}){
  if(draftError)return 'Uppställningen kunde inte läsas. Läs om kartan före start.';
  if(!current)return 'Gör kartan aktuell före Play.';
  if(separate&&revealed===false)return 'Lås upp hela stridskartan från SL Control Board före Play.';
  if(separate&&!rosterLoaded)return 'Figurregistret måste vara inläst före Play.';
  if(separate&&rows.some(r=>r.unavailable))return 'Kontrollera de markerade figurerna under Figurer före Play.';
  if(separate&&!rows.some(r=>r.character_id&&r.player_visible))return 'Placera minst en synlig rollperson före Play.';
  return '';
}

export function createBattleMapPicker({onOpen}){
  const dialog=document.createElement('dialog');
  dialog.className='adventure-battle-setup';
  dialog.setAttribute('aria-labelledby','battleMapPickerHeading');
  dialog.innerHTML='<form method="dialog"><h2 id="battleMapPickerHeading">Öppna stridskarta</h2>'+
    '<p>Bara SL byter vy. Spelarna stannar kvar tills du gör kartan aktuell.</p>'+
    '<label>Stridskarta <select required></select></label> '+
    '<button class="btn primary" value="open">Öppna</button> '+
    '<button class="btn" formnovalidate value="cancel">Avbryt</button></form>';
  document.body.append(dialog);
  const picker=dialog.querySelector('select');
  const submit=dialog.querySelector('[value=open]');
  let scope;
  dialog.addEventListener('close',()=>{
    if(dialog.returnValue==='open'&&picker.value)void onOpen(picker.value,scope);
  });
  return {
    open(maps,campaign){
      if(dialog.open)return;
      scope=campaign;dialog.returnValue='';
      picker.replaceChildren(...maps.map(map=>new Option(map.name,map.id)));
      picker.disabled=submit.disabled=!maps.length;
      if(!maps.length)picker.append(new Option('Inga andra kartor',''));
      dialog.showModal();
    },
    closeIfOutOfScope(campaign){if(dialog.open&&scope!==campaign)dialog.close('cancel');},
    close(){if(dialog.open)dialog.close('cancel');},
  };
}
