// Classic script shared by the VM regression tests and the Chromium benchmark.
// Render the real cards, attack panel, hexes and tokens without asset requests.
(()=>{
  const actors=['Astrid Eldhjärta','Skelettvakt 1','Lyra Gråväv','Evalin Hugger',
    'Skelettvakt 2','Skelettvakt 3','Skelettvakt 4'].map((name,i)=>{
    const hero=!name.startsWith('Skelett');
    return {id:'p'+i,source_type:hero?'character':'monster',name_snapshot:name,
      side:hero?'heroes':'enemies',q:i,r:6,current_kp:9,status:'active',visible_to_players:true,state:{}};
  });
  const fight={id:'f',campaign_id:'c',status:'active',phase:'movement',active_actor_id:'p0',
    round_number:1,settings:{rows:30}};
  const action={id:'a',slot_key:'primary',combatant_id:'p0',combat_id:'f',round_number:1,
    action_type:'attack',status:'planned',source_data:{weapon_key:'unarmed'}};
  Object.assign(window,{$:id=>document.getElementById(id),combatants:actors,activeCombat:fight,combatActions:[action],
    combatHexes:[],combatLogRows:[],combatSelectedTargetId:'p1',activeUser:()=>({admin:true}),escAttr:String,
    centralCampaignId:'c',campaignCombatScenes:[],requestAnimationFrame:()=>{},
    combatBindSpellCarousel:()=>{},combatSyncActiveSpellArtwork:()=>{}});
  combatRuntimeMapMeta={width:1535,height:1024};
  combatBattlefieldArtLoadState='ready';
  const cells=combatRuntimeHexCells,targets=combatPossibleAttackTargets;
  let counts={grids:0,cells:0,targetLists:0};
  combatRuntimeHexCells=()=>{
    const grid=cells();
    counts.grids++;counts.cells=grid.length;
    return grid;
  };
  combatPossibleAttackTargets=(...args)=>{counts.targetLists++;return targets(...args);};
  window.renderMeasuredCombat=()=>{
    counts={grids:0,cells:0,targetLists:0};
    renderCombat();
    return {...counts};
  };
})();
