// SVG-only presentation for the embedded combat map. Its parent discovery mask
// and the existing hit targets still own visibility and interaction.
import {actorTone,hexTone,markerAttrs} from './hex-presentation.js';
import {terrainKind,terrainOverlay} from './terrain-shimmer.js';


export function adventureTacticalReadability(context={}){
 const {gm=false,isPlayerFigure=()=>false}=context;
 let started;
 const visible=actor=>actor && actor.status!=='removed' && (gm||actor.visible_to_players!==false);
 return {
  get still(){return context.motion===0;},
  terrainKind,
  turnHalo:context.livingHex?(actor,points,size,polygon)=>{
   if(!visible(actor)||actor.status==='dead'||!points.length)return '';
   const cells=points.map(({x,y})=>
    '<polygon class="combat-active-turn-aura" points="'+polygon(x,y,size*.94)+'"/>'+
    '<polygon class="combat-active-turn-outline" points="'+polygon(x,y,size*.88)+'"/>'
   ).join('');
   return '<g'+markerAttrs('turn',context)+' pointer-events="none" aria-hidden="true">'+cells+'</g>';
  }:null,
  terrainOverlay(fields,g,planning){
   const now=performance.now();
   if(planning)started=undefined;
   else started??=now;
   return terrainOverlay(fields,g,{planning,motion:context.motion,glow:context.glow,now:now-(started??now)});
  },
  terrainKey(overfly){
   return '<div class="terrain-key"><span><b class="blocked">×</b> Blockerat</span>'+
    (overfly?'<span>↝ Endast passage</span>':'<span><b class="difficult">2</b> Svår terräng · två steg</span>')+'</div>';
  },
  outline(actor,points,turn){
   if(!visible(actor)||actor.status==='dead'||turn||!points.length)return '';
   // A summoned NPC inherits its summoner's side for rules, not its player color.
   if(context.livingHex&&context.actorHexes===false)return '';
   const tone=actorTone(actor),color=hexTone(tone);
   const attrs=context.livingHex?markerAttrs(tone,context):'';
   return '<g class="adventure-combat-allegiance"'+attrs+' pointer-events="none" aria-hidden="true">'+points.map(vertices=>
    '<polygon points="'+vertices+'" fill="none" stroke="#181411" stroke-opacity=".73" stroke-width="3.3" vector-effect="non-scaling-stroke"/>'+
    '<polygon points="'+vertices+'" fill="none" stroke="'+color+'" stroke-width="1.65" vector-effect="non-scaling-stroke"/>'
   ).join('')+'</g>';
  },
  health(actor,cell,size){
   if(!visible(actor)||actor.status==='dead'||actor.side!=='heroes'||actor.source_type!=='character'||
    !isPlayerFigure(actor.source_instance_key,actor.source_id))return '';
   const raw=[actor.current_kp,actor.max_kp,cell.x,cell.y,size];
   if(raw.some(value=>value==null||value===''||typeof value==='boolean'||!Number.isFinite(Number(value))))return '';
   const [current,max,x,y,radius]=raw.map(Number);
   if(max<=0||radius<=0)return '';
   const fraction=Math.max(0,Math.min(1,current/max));
   const width=radius*.82,height=radius*.125,inset=height*.19;
   const rounded=height/2,innerHeight=height-inset*2,left=-width/2;
   return '<g class="adventure-combat-health" transform="translate('+x+' '+(y+radius*.30)+')" pointer-events="none" aria-hidden="true">'+
    '<rect x="'+left+'" width="'+width+'" height="'+height+'" rx="'+rounded+'" fill="#16130d" stroke="#e9ddbd" stroke-opacity=".75" stroke-width=".75" vector-effect="non-scaling-stroke"/>'+
    (fraction>0?'<rect x="'+(left+inset)+'" y="'+inset+'" width="'+((width-2*inset)*fraction)+'" height="'+innerHeight+'" rx="'+(innerHeight/2)+'" fill="#9bdf89"/>':'')+
    '</g>';
  }
 };
}
