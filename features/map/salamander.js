// Preview radii in hex widths. Visual scale is independent of occupied cells.
const grades = [
  {scale:.78, breadth:1, radius:2, intensity:.31},
  {scale:1.16, breadth:1, radius:3, intensity:.46},
  {scale:1.57, breadth:1.16, radius:4, intensity:.62},
  {scale:1.94, breadth:1.22, radius:5, intensity:.78}
];
export function fireGrade(template, grade) {
  if(template!=='eldsalamander_frammanad')return null;
  return grades[Math.min(4,Math.max(1,Math.trunc(Number(grade)||1)))-1];
}
export function firePose(render,path,width,grade) {
  if(!grade)return render?.(path,width);
  const image=render?.(path,width*grade.scale);
  if(!image)return '';
  // Keep the flame over its base and let the existing token receive clicks.
  return '<g data-fire-size="'+(width*grade.scale)+'" pointer-events="none" transform="translate(0 '+width*grade.scale*.29+') scale('+grade.breadth+' 1)" style="filter:drop-shadow(0 0 '+width*.067+'px #ff831bcc)">'+image+'</g>';
}
export function fireLight(id,position,width,grade) {
  return {id:'summon:'+id,position,radiusPixels:width*grade.radius,type:'eldande',
    on:true,color:'#ffad56',intensity:grade.intensity,direction:0,aperture:360,motion:0};
}
export function encounterLights(rows,width,poses,gm,round){
  return rows.flatMap(({c,cell})=>{
    const s=c.state||{},grade=fireGrade(s.summon_template_key,s.effect_grade);
    // The pose projection also enforces discovery for the current viewer.
    if(!grade||!poses.has(c.id)||(!gm&&!c.visible_to_players)||s.in_reserve||
       s.summon_dismissed||s.summon_expired||(s.summon_last_round&&round>s.summon_last_round)||
       ['removed','dead'].includes(c.status)||!(c.current_kp>0))return [];
    return [fireLight(c.id,[cell.x,cell.y],width,grade)];
  });
}
