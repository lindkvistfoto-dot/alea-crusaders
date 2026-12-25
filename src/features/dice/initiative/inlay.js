// One linear mask atlas per solid. Red holds the grain of the polished stone,
// green the brass fittings and blue the recessed numerals. No colour-specific
// canvas or image upload is needed when the same die changes hands.
import {CanvasSource,Texture} from 'pixi.js';
import {Material3D} from '@pixi/3d';

const brass='#00e000';
function stone(c){
  const gloss=c.createRadialGradient(.38,.32,.03,.45,.48,.65);
  gloss.addColorStop(0,'#ef0000');
  gloss.addColorStop(.55,'#ac0000');
  gloss.addColorStop(1,'#440000');
  c.fillStyle=gloss;
  c.fillRect(0,0,1,1);
  c.save();
  c.translate(.5,.5);
  c.rotate(-.63);
  // Fine striations follow the same curved inclusions, with flecks of leaf.
  for(let i=0;i<36;i++){
    const y=.38*Math.sin(i*12.23);
    c.strokeStyle=i%4?'#ff000028':'#10000039';
    c.lineWidth=.004+.018*(i%3);
    c.beginPath();c.moveTo(-.8,y);
    c.bezierCurveTo(-.3,y-.39,.12,y+.24,.8,y-.05);
    c.stroke();
  }
  for(let i=1;i<=38;i++){
    const x=Math.sin(i*79.52)*.44,y=Math.sin(i*2.85)*.45;
    c.fillStyle=i%5?'#ff000066':'#568000b0';
    c.fillRect(x,y,.005+i%4*.002,.005);
  }
  c.restore();
}

function inset(c,points,x,y,k){
  c.beginPath();
  points.forEach(([u,v],i)=>{
    const a=x+(u-x)*k,b=y+(v-y)*k;
    if(i)c.lineTo(a,b);else c.moveTo(a,b);
  });
  c.closePath();
}

function enamel(c,face,kite){
  const {polygon:p,label}=face;
  const triangle=p.length===3;
  const cy=kite?.638:triangle?.633:p.length===5?.54:.5;
  c.save();
  c.lineJoin='round';
  for(const [k,width,color] of [[.978,.052,'#210000'],[.93,.014,brass],[.886,.007,'#407800']]){
    inset(c,p,.5,cy,k);
    c.lineWidth=width;c.strokeStyle=color;c.stroke();
  }
  for(const [x,y] of p){
    const u=x-.5,v=y-cy,r=Math.hypot(u,v);
    c.save();
    c.translate(.5+.79*u,cy+.79*v);
    c.rotate(Math.atan2(v,u));
    c.beginPath();
    c.moveTo(.126*r,0);c.lineTo(0,.018);c.lineTo(-.082*r,0);c.lineTo(0,-.018);c.closePath();
    c.fillStyle=brass;c.fill();
    c.restore();
  }
  // Fit actual ink bounds, including the full two digits on a percentile.
  const h=kite?.321:triangle?.308:p.length===5?.403:.471;
  const w=kite?.383:triangle?.364:p.length===5?.488:.596;
  c.font='bold 160px Georgia, "Times New Roman", serif';
  const m=c.measureText(label);
  const height=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
  const width=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
  const sy=h/height,sx=Math.min(sy*1.08,w/width);
  c.translate(.5,cy);
  c.scale(sx,sy);
  const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)*.5;
  const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)*.5;
  c.lineWidth=11;c.strokeStyle='#200000';c.strokeText(label,x,y);
  c.lineWidth=5;c.strokeStyle='#005200';c.strokeText(label,x,y+1);
  c.fillStyle='#00008c';c.fillText(label,x,y-2);
  c.fillStyle='#0000ff';c.fillText(label,x,y);
  if(label==='6'||label==='9'){
    c.fillRect(-width*.31,height*.57,width*.62,6);
  }
  c.restore();
}

export function inlay(type,faces){
  const atlas=document.createElement('canvas');
  const n=Math.ceil(Math.sqrt(faces.length)),tile=192;
  atlas.width=atlas.height=n*tile;
  const c=atlas.getContext('2d',{alpha:false});
  const kite=['d0','d10','d100'].includes(type);
  for(const [i,face] of faces.entries()){
    c.save();
    c.translate(i%n*tile,Math.floor(i/n)*tile);c.scale(tile,tile);
    c.beginPath();c.rect(0,0,1,1);c.clip();
    stone(c);enamel(c,face,kite);
    c.restore();
  }
  // Cylinders and spherical corner caps sample the same gold swatch.
  c.fillStyle=brass;c.fillRect(0,0,7,7);
  const source=new CanvasSource({resource:atlas,resolution:1,autoGenerateMipmaps:true});
  source.mipmapFilter='linear';
  return new Texture({source});
}

// Decode the three masks after Pixi has sampled the atlas. The gold gets
// a harder reflection than the stone. The numerals stay legible in shadow.
function finish(f,v){
  return `
    ${f} edge117 = baseTex.g;
    ${f} number117 = baseTex.b;
    ${f} grain117 = baseTex.r;
    ${f} light117 = step(0.42, material.baseColor.r);
    ${v} ink117 = mix(${v}(1.0,0.84,0.55), ${v}(0.022,0.010,0.006),light117);
    ${v} brass117 = ${v}(0.86,0.46,0.125);
    ${v} dye117 = material.baseColor.rgb;
    ${f} gain117 = mix(0.28 + 1.50*grain117,0.54 + 0.69*grain117,light117);
    albedo = dye117 * gain117 * (1.0-edge117-number117) + edge117*brass117 + number117*ink117;
    metallic = edge117*0.68;
    roughness = clamp(roughness + 0.09*(1.0-grain117) - 0.16*edge117 + 0.22*number117,0.24,0.86);
    fresnelF0 = mix(${v}(0.038),albedo,metallic);
    emissive += brass117*edge117*0.14 + ink117*number117*0.34;
  `;
}
const enamelBit={
  name:'arcaneEnamel117',
  gl:{fragment:{material:finish('float','vec3')}},
  gpu:{fragment:{material:finish('let','vec3f')}}
};

// PBR uses linear albedo. Keep the table's family of deep colours, with
// a brighter centre that catches the key light even at initiative size.
const hues=new Map([
  ['#0b3522',0x116c49],['#641b1d',0x982334],['#102e52',0x1d518d],['#d8bd82',0xe8c996]
]);
export const stoneTint=base=>hues.get(base)??0xe8c996;
export function polished(texture,base){
  return new Material3D({
    baseColor:stoneTint(base),baseColorTexture:texture,
    roughness:.39,metallic:0,alphaMode:'blend',extraBits:[enamelBit]
  });
}
