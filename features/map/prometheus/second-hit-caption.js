import {CanvasSource,Sprite,Texture} from 'pixi.js';

// The 91 C lower third, sized for the widest Camera 2 texture. Only the
// confirmed text is rasterised. Entrance and exit are ordinary sprite draws.
const width=768,height=178;
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

function die(g,roll){
  g.beginPath();
  g.moveTo(81,62);g.lineTo(122,85);g.lineTo(116,131);
  g.lineTo(81,151);g.lineTo(46,131);g.lineTo(40,85);g.closePath();
  g.fillStyle='#19131a';g.fill();
  g.strokeStyle='#edc67e';g.lineWidth=2.5;g.stroke();
  g.beginPath();
  g.moveTo(40,85);g.lineTo(81,74);g.lineTo(122,85);
  g.lineTo(110,125);g.lineTo(81,151);g.lineTo(52,125);g.closePath();
  g.moveTo(81,62);g.lineTo(81,74);g.lineTo(110,125);g.lineTo(52,125);
  g.lineTo(81,74);g.moveTo(46,131);g.lineTo(52,125);g.moveTo(110,125);g.lineTo(116,131);
  g.strokeStyle='#b38d58';g.lineWidth=1.6;g.stroke();
  g.fillStyle='#fff4d2';g.textAlign='center';
  g.font='bold 34px Georgia, serif';g.fillText(String(roll),81,120,40);
}

function draw(g,{label,roll,damage}){
  g.clearRect(0,0,width,height);
  const fade=g.createLinearGradient(0,0,0,height);
  fade.addColorStop(0,'#09081100');fade.addColorStop(.3,'#090811bc');
  fade.addColorStop(.62,'#090811ee');fade.addColorStop(1,'#08050afc');
  g.fillStyle=fade;g.fillRect(0,0,width,height);
  const edge=g.createLinearGradient(0,0,width,0);
  edge.addColorStop(0,'#bd8b3700');edge.addColorStop(.5,'#efc378');
  edge.addColorStop(1,'#bd8b3700');
  g.fillStyle=edge;g.fillRect(0,40,width,2);
  g.beginPath();
  g.moveTo(384,27);g.lineTo(387,38);g.lineTo(404,41);g.lineTo(387,44);
  g.lineTo(384,55);g.lineTo(381,44);g.lineTo(364,41);g.lineTo(381,38);g.closePath();
  g.fillStyle='#ffda91';g.fill();
  const rolled=Number.isInteger(roll)&&roll>0;
  if(rolled)die(g,roll);
  const x=rolled?144:40;
  g.textAlign='left';g.fillStyle='#e7c393';g.font='bold 21px system-ui, sans-serif';
  g.letterSpacing='2px';g.fillText('TRÄFFOMRÅDE',x,92,245);g.letterSpacing='0px';
  g.fillStyle='#fff1d2';g.font='bold 42px Georgia, serif';g.fillText(label,x,140,318);
  g.textAlign='right';
  const {gross_damage:gross,armor_absorption:armor,effect_protection:ward,net_damage:net}=damage;
  // Do not infer absorption from a missing field or present a partial sum.
  if(Number.isFinite(gross)&&Number.isFinite(armor)&&armor>=0&&
      (ward==null||Number.isFinite(ward)&&ward>=0)&&gross-armor-(ward??0)===net){
    g.fillStyle='#ead6bd';g.font='23px system-ui, sans-serif';
    g.fillText(gross+' skada − '+armor+' ABS'+(ward?' − '+ward+' skydd':''),728,92,320);
  }
  g.fillStyle='#ff8659';g.font='bold 43px system-ui, sans-serif';
  g.fillText('−'+net+' KP',728,140,240);
}

export function hitCaption(stage){
  let sprite,last;
  return ({w,h,wound})=>{
    if(!wound){
      if(sprite)sprite.visible=false;
      last=null;
      return;
    }
    if(!sprite){
      const source=new CanvasSource({width,height,resolution:1,transparent:true});
      const texture=new Texture({source});
      sprite=stage.addChild(new Sprite(texture));
      sprite.once('destroyed',()=>queueMicrotask(()=>{
        texture.destroy(false);
        source.unload();
        source.resource=null;
      }));
    }
    // The same action can arrive again with a revised or narrower payload.
    const d=wound.damage;
    if(!last||last.id!==wound.id||last.label!==wound.label||last.roll!==wound.roll||
       last.damage.net_damage!==d.net_damage||last.damage.gross_damage!==d.gross_damage||
       last.damage.armor_absorption!==d.armor_absorption||last.damage.effect_protection!==d.effect_protection){
      const source=sprite.texture.source;
      draw(source.context2D,wound);
      source.update();
      last={id:wound.id,label:wound.label,roll:wound.roll,damage:{...d}};
    }
    const alpha=ease(wound.progress/.12)*ease((1-wound.progress)/.09);
    sprite.visible=true;
    sprite.alpha=alpha;
    sprite.width=w;sprite.height=h*height/576;
    sprite.y=h-sprite.height*(.91+.09*alpha);
  };
}
