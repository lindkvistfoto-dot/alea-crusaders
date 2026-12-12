// The academy, the adventure map and ÖPPNA use the same local coordinates.
// The map's SVG owns the transform, z order and fog. Only the leaf moves.
const ns='http://www.w3.org/2000/svg';
function item(parent,type,attrs){
  const node=document.createElementNS(ns,type);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  parent.append(node);return node;
}
function plate(parent,x,y,w,h,fill,stroke,sw=1){
  return item(parent,'rect',{x,y,width:w,height:h,fill,stroke,'stroke-width':sw,rx:1.5});
}
function stud(parent,x,y,r){
  item(parent,'circle',{cx:x,cy:y,r,fill:'#513424',stroke:'#e1b06a','stroke-width':1.5});
  item(parent,'circle',{cx:x-.7,cy:y-.9,r:r*.45,fill:'#ffdf9a'});
}
// Cache two local procedural textures, never any campaign images.
const surfaces=new Map();
function oak(reinforced){
  if(surfaces.has(reinforced))return surfaces.get(reinforced);
  const el=document.createElement('canvas');el.width=960;el.height=192;
  const c=el.getContext('2d');c.scale(3,3);
  const noise=i=>Math.abs(Math.sin(i*12.98)*43758.54)%1;
  for(let j=0;j<4;j++){
    const y=j*16,g=c.createLinearGradient(0,y,0,y+16);
    for(const [offset,color] of [[0,'#e1a568'],[.11,'#8e4d27'],[.76,'#53250f'],[1,'#29140a']])g.addColorStop(offset,color);
    c.fillStyle=g;c.fillRect(0,y,320,16);
  }
  for(let i=0;i<330;i++){
    const x=noise(i)*320,y=noise(i+60)*64;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+31,y-3,x+noise(i+500)*105,y+.6);
    c.strokeStyle=i%3?'#1e060770':'#ffb56a60';c.lineWidth=.68;c.stroke();
  }
  const metal=c.createLinearGradient(0,0,0,64);
  for(const [offset,color] of [[0,'#ebd1a2'],[.06,'#79787c'],[.42,'#312c29'],[.8,'#565557'],[1,'#15141c']])metal.addColorStop(offset,color);
  for(const x of reinforced?[0,34,142,232,298]:[0,298]){
    c.fillStyle='#160f08';c.fillRect(x-2,0,26,64);
    c.fillStyle=metal;c.fillRect(x,0,22,64);
    for(const dx of [2,19]){c.fillStyle='#c09966';c.fillRect(x+dx,1,1,62)}
    for(const y of [10,54]){
      c.fillStyle='#16151a';c.beginPath();c.arc(x+11,y,5,0,Math.PI*2);c.fill();
      c.fillStyle='#f6d198';c.beginPath();c.arc(x+10.5,y-1,3.3,0,Math.PI*2);c.fill();
    }
  }
  if(reinforced)for(const x of [98,196]){
    c.beginPath();c.moveTo(x-25,32);c.lineTo(x,18);c.lineTo(x+25,32);c.lineTo(x,46);c.closePath();
    c.fillStyle='#2e1811';c.fill();c.strokeStyle='#dca660';c.lineWidth=2;c.stroke();
  }
  const url=el.toDataURL();surfaces.set(reinforced,url);return url;
}

export function mountDoor(node,name,width,depth,custom){
  const w=Number(width),h=Math.max(Number(depth),w*.19);
  const frame=item(node,'g',{'data-door-frame':'',transform:'scale('+w/320+')'});
  plate(frame,-160,-25,320,50,'#26191291','#c6a57999',2);
  for(let x=-110;x<=110;x+=55)stud(frame,x,0,4);
  for(const sign of [-1,1]){
    const x=sign*178;
    plate(frame,x-19,-48,38,96,'#352922','#19120c',4);
    plate(frame,x-15,-43,30,80,'#69533f','#dcb979',3);
    plate(frame,x-11,-38,22,70,'#453a30','#271b13',2);
    for(const y of [-27,22])stud(frame,x,y,4.7);
  }
  const pivot=item(node,'g',{'data-door-leaf':''});
  if(custom)pivot.append(custom);
  else{
    const panel=item(pivot,'g',{transform:'scale('+w/320+' '+h/64+')'});
    plate(panel,-159,-25,318,68,'#170e0ce6','#120907',5);
    plate(panel,-159,-35,318,69,'#573620','#d29957',2);
    item(panel,'image',{href:oak(/förstärkt/i.test(name)),x:-160,y:-32,width:320,height:64,preserveAspectRatio:'none'});
    item(panel,'circle',{cx:114,cy:0,r:16,fill:'#281810',stroke:'#daaa63','stroke-width':3});
    stud(panel,114,0,9);
  }
  item(node,'circle',{cx:-w/2,cy:0,r:w*.057,stroke:'#1c1007','stroke-width':w*.013,fill:'#d5a666'});
  item(node,'circle',{cx:-w/2,cy:0,r:w*.034,fill:'#342216'});
  return angle=>pivot.setAttribute('transform','rotate('+angle+' '+(-w/2)+' 0)');
}

export function swingDoor(node,place,from,to){
  if(from==null||from===to||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches){
    place(to);return;
  }
  const start=performance.now(),duration=190+Math.abs(to-from)*4;
  function step(now){
    if(!node.isConnected)return;
    const t=Math.min(1,Math.max(0,(now-start)/duration));
    place(from+(to-from)*t*t*(3-2*t));
    if(t<1)requestAnimationFrame(step);
  }
  place(from);requestAnimationFrame(step);
}
