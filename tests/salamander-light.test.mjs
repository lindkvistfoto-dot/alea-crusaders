import {it,expect} from 'vitest';
import {encounterLights,fireGrade} from '../features/map/salamander.js';
const template='eldsalamander_frammanad';
it('separates scale, grade and visibility and expires each light independently',()=>{
 const rows=[1,2,3,4].map(n=>({cell:{x:n*50,y:50},c:{id:n,current_kp:1,visible_to_players:true,state:{
  summon_template_key:template,effect_grade:n,summon_last_round:n}}}));
 const poses=new Map(rows.map(({c})=>[c.id,true]));
 const lights=(gm=false,round=1)=>encounterLights(rows,50,poses,gm,round);
 expect(lights().map(l=>l.radiusPixels)).toEqual([100,150,200,250]);
 expect(fireGrade(template,2).scale).toBeGreaterThan(fireGrade(template,1).scale);
 expect(fireGrade('sylf_frammanad',2)).toBeNull();
 rows[0].c.visible_to_players=false;
 rows[1].c.state.in_reserve=true;
 poses.delete(3);
 rows[3].cell.x=12;
 expect(lights().map(l=>l.position)).toEqual([[12,50]]);
 expect(lights(true)).toHaveLength(2);
 rows[3].c.state.summon_dismissed=true;
 expect(lights(true,2)).toEqual([]);
});
