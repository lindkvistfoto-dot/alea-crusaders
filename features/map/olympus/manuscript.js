// legacy/app.js renders escaped paragraphs with <br> for newlines. Keep
// those breaks even if the exploration panel is hidden by the combat UI.
function paragraph(node){
  return Array.from(node.childNodes,child=>
    child.nodeName==='BR'?'\n':child.nodeType===3?child.textContent:'').join('').trim();
}

function events(section){
  return Array.from(section.querySelectorAll('.map-event-row'),row=>{
    const name=row.querySelector('b')?.textContent.trim();
    const status=row.querySelector('.map-event-status')?.textContent.trim();
    return name&&[name,status].filter(Boolean).join(' · ');
  }).filter(Boolean).join('\n');
}

export function readManuscript(){
  const page=document.getElementById('mapPage');
  if(!page||page.classList.contains('hidden')||!adventureCanManage()||!mapSelectedAreaId)return null;
  const user=activeUser()?.id,map=activeCampaignMap;
  if(!user||!centralCampaignId||!map?.id||map.campaign_id!==centralCampaignId)return null;
  const area=campaignMapAreas.find(a=>a.id===mapSelectedAreaId);
  if(!area||(area.map_id&&area.map_id!==map.id))return null;

  // openMapLocationInfoByArea calls renderMapPanel before replacing the
  // previous room. Require its exact scope key and a committed showLocation
  // result before reading any text. Never copy HTML, links or editor controls.
  const panel=document.getElementById('mapLocationPanel');
  const key=JSON.stringify([centralCampaignId,map.id,user,true,area.id,area.location_id]);
  if(panel?.locationView?.key!==key||!panel.locationView.html||panel.classList.contains('empty')||
    panel.querySelector(':scope > .map-location-empty, :scope > .map-location-loading'))return null;
  const title=panel.querySelector(':scope > .map-location-head h3')?.textContent.trim();
  if(!title)return null;
  const sections=[];
  for(const section of panel.querySelectorAll(':scope > .map-location-section')){
    const heading=section.querySelector(':scope > h4')?.textContent.trim();
    if(!heading)continue;
    const node=section.querySelector(':scope > .map-location-text');
    const text=node?paragraph(node):section.classList.contains('map-location-events')?events(section):'';
    if(text)sections.push({title:heading,text});
  }
  return {title,sections};
}
