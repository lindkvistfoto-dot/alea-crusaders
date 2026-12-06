// SVG-only presentation for the embedded combat map. Its parent discovery mask
// and the existing hit targets still own visibility and interaction.
const blocked='adventure-combat-terrain-blocked';
const difficult='adventure-combat-terrain-difficult';
const colors={heroes:'#8cdda0',enemies:'#ff795f',neutral:'#7ec9ff'};

export function adventureTacticalReadability({gm=false,isPlayerFigure=()=>false}={}){
 const visible=actor=>actor && actor.status!=='removed' && (gm||actor.visible_to_players!==false);
 return {
  definitions(size){
   if(!Number.isFinite(size)||size<=0)return '';
   const unit=size*.18;
   return '<defs>'+
    '<pattern id="'+blocked+'" patternUnits="userSpaceOnUse" width="'+unit+'" height="'+unit+'" patternTransform="rotate(42)">'+
     '<rect width="'+unit+'" height="'+unit+'" fill="#17181a" fill-opacity=".29"/>'+
     '<path d="M 0 0 V '+unit+'" stroke="#b6b9b8" stroke-opacity=".5" stroke-width="'+(unit*.38)+'"/>'+
    '</pattern>'+
    '<pattern id="'+difficult+'" patternUnits="userSpaceOnUse" width="'+unit+'" height="'+unit+'">'+
     '<circle cx="'+(unit*.5)+'" cy="'+(unit*.5)+'" r="'+(unit*.12)+'" fill="#f3bf62" fill-opacity=".73"/>'+
    '</pattern></defs>';
  },
  terrain(cell,wall,points){
   const key=wall||cell.movement_mode==='blocked'?blocked:cell.movement_mode==='difficult'?difficult:null;
   return key?'<polygon class="adventure-combat-terrain-pattern" points="'+points+'" fill="url(#'+key+')" pointer-events="none" aria-hidden="true"/>':'';
  },
  outline(actor,points,turn){
   if(!visible(actor)||actor.status==='dead'||turn||!points.length)return '';
   const color=Object.hasOwn(colors,actor.side)?colors[actor.side]:colors.neutral;
   return '<g class="adventure-combat-allegiance" pointer-events="none" aria-hidden="true">'+points.map(vertices=>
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
