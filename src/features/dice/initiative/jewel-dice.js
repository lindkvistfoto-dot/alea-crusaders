import {Application} from 'pixi.js';
import {Container3D,DirectionalLight,Geometry3D,Mesh3D,Quaternion,Vector3,View3D} from '@pixi/3d';
import {readStone,facePose} from './stone.js';
import {diceWindow} from './quality.js';
import {jewelMaterial} from './material.js';
import url from './t10.glb?url';
import faces from './t10-faces.json' with {type:'json'};
import motion from './motion.json' with {type:'json'};

const stones={player:'emerald',foe:'ruby',npc:'sapphire'};
const poses=new Map(faces.map(face=>[face.value,facePose(face)]));
let source;
// The packed mesh is identical for every actor and every round.
export function preloadStone(){
  return source??=fetch(url).then(response=>{
    if(!response.ok)throw Error('T10 · HTTP '+response.status);
    return response.arrayBuffer();
  }).then(readStone).catch(error=>{source=null;throw error});
}

// Keep the die close to its native scale. Both the labels and the motion
// clips use a virtual 1080-unit square, independent of pixel density.
const units=80;
export async function makeJewelDice(){
  const model=await preloadStone();
  const app=new Application();
  const parts=[],dice=[];
  let closed=false;
  function dispose(){
    if(closed)return;
    closed=true;
    for(const die of dice)die.destroy();
    for(const {geometry,materials} of parts){
      for(const material of materials.values())material.destroy();
      geometry.destroy(true);
    }
    if(app.renderer)app.destroy({removeView:true,releaseGlobalResources:false},{children:true});
  }
  try{
    await app.init({preference:['webgl'],width:16,height:16,resolution:1,
      backgroundAlpha:0,antialias:true,autoStart:false,powerPreference:'low-power'});
    const {canvas,renderer}=app;
    const gl=renderer.gl;
    if(!gl?.getParameter(gl.VERSION)?.includes('WebGL 2'))throw Error('WebGL 2 krävs för T10');
    canvas.className='arcane-initiative-dice';
    canvas.setAttribute('aria-hidden','true');
    const view=new View3D({autoResize:true,cull:'off',toneMapping:'aces',
      environment:{skyColor:0xe9f9ff,groundColor:0x9b7758,intensity:.49}});
    app.stage.addChild(view);
    const origin=new Vector3();
    view.camera.position.set(0,0,48);
    view.camera.lookAt(origin);
    view.camera.useOrthographic(540/units,44,52);
    for(const [color,intensity,x,y,z] of [
      [0xffedd5,3.35,-4,6,6],[0xbbf6ff,1.58,5,1,2],[0xffecbc,3.85,-3,5,-4]
    ]){
      const light=new DirectionalLight({color,intensity});
      view.root.addChild(light);
      light.position.set(x,y,z);
      light.lookAt(origin);
    }
    for(const {name,geometry} of model){
      parts.push({name,geometry:new Geometry3D(geometry),materials:new Map()});
    }

    function createDie(stone){
      const node=new Container3D();
      view.root.addChild(node);
      const surfaces=parts.map(({name,geometry,materials})=>{
        const key=name==='Gold'?'gold':stone;
        if(!materials.has(key)){
          const base=jewelMaterial(name,faces[0].goldDepth,stone);
          // One shader for the entire throw, including fades. Write the
          // nearest surface to this transparent layer and composite it once
          // over the board, without blending the back of the die through it.
          base.alphaMode='blend';
          base.state.blend=false;
          base.state.depthMask=true;
          materials.set(key,base);
        }
        const material=materials.get(key);
        const mesh=new Mesh3D({geometry,material,castShadow:false,receiveShadow:false});
        node.addChild(mesh);
        // Only the staggered entrance and list transition need individual alpha.
        const fade=material.clone();
        return {mesh,material,fade};
      });
      return {node,stone,surfaces,destroy(){
        node.destroy({children:true});
        for(const {fade} of surfaces)fade.destroy();
      }};
    }

    // The projected dice still occupy the same board positions when the
    // drawing buffer covers only the landing row or the rank column.
    const edge=Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE),
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    let currentSide,cropped;
    function project(side,hold){
      if(!hold&&!cropped&&currentSide===side)return;
      const frame=diceWindow(hold?dice:null,side,edge);
      const {x,y,w,h,width,height}=frame;
      if(canvas.width!==width||canvas.height!==height){
        renderer.resize(width,height);
        // A driver can clamp the drawing buffer below its advertised limit.
        if(gl.drawingBufferWidth<width||gl.drawingBufferHeight<height)
          throw Error('T10 · Otillräcklig storlek på bildytan');
      }
      view.camera.orthographicSize=w/(2*units);
      view.camera.viewOffset.set(-x/w,-y/h);
      // The HUD and the 3D layer share the same centered CSS square.
      const css=n=>'calc(var(--t10-side) * '+n/1080+')';
      Object.assign(canvas.style,hold?{
        width:css(w),height:css(h),margin:'0',
        inset:'calc(50% + '+css(y-h/2)+') auto auto calc(50% + '+css(x-w/2)+')'
      }:{width:'',height:'',margin:'',inset:''});
      currentSide=side;
      cropped=hold;
    }
    function attach(host,entries,side){
      if(closed||!side)throw Error('Inactive dice layer');
      project(side,false);
      while(dice.length>entries.length)dice.pop().destroy();
      entries.forEach(({role,die},i)=>{
        const rest=poses.get(die);
        if(!rest||!Object.hasOwn(stones,role))throw RangeError('Ogiltigt initiativslag');
        const stone=stones[role];
        if(dice[i]?.stone!==stone){
          dice[i]?.destroy();
          dice[i]=createDie(stone);
        }
        dice[i].rest=rest;
        dice[i].node.visible=false;
      });
      canvas.dataset.stones=dice.map(d=>d.stone).join(',');
      // The layer can have an old frame from a previous round. Only show it
      // after the new, viewer-filtered group has actually been rendered.
      canvas.hidden=true;
      host.append(canvas);
    }
    function detach(keepSize=false){
      canvas.remove();
      delete canvas.dataset.stones;
      // Do not retain a magnified MSAA buffer for the rest of the fight.
      if(!keepSize&&(cropped||currentSide>1080)&&!gl.isContextLost())project(96,false);
      for(const die of dice){
        die.node.visible=false;
        die.rest=null;
      }
    }

    const turn=new Quaternion(),rotation=new Quaternion();
    function pose(i,value,t,x,y,size,opacity){
      const {rest,node,surfaces}=dice[i];
      if(poses.get(value)!==rest)throw RangeError('Ändrat initiativslag');
      // These six recorded throws end at the identity after 780 ms. Compose
      // with the saved face so a slow frame can never change the outcome.
      const clip=motion[i%motion.length];
      const frame=Math.min(1,Math.max(0,t/.78))*(clip.length-1);
      const a=clip[Math.floor(frame)],b=clip[Math.ceil(frame)],u=frame%1;
      rotation.fromArray(a,3).normalize().slerp(turn.fromArray(b,3).normalize(),u).multiply(rest);
      if(t<0)rotation.premultiply(turn.setFromEuler({x:t*1.52,y:t*(i%2?.84:-1.32),z:t*(.82+.24*(i%6))}));
      node.quaternion=rotation;
      const at=j=>a[j]+(b[j]-a[j])*u;
      const lift=Math.max(0,at(2)-33.2),k=Math.min(1,Math.max(0,t/.13));
      x+=(at(0)*(.12+.78*k)-lift*.11)*size/67;
      y+=(-at(1)*(.11+.69*k)-lift*.18)*size/67;
      const radius=size*1.15*(1+lift/820)/units;
      dice[i].x=x;
      dice[i].y=y;
      dice[i].radius=radius*units;
      node.position.set((x-540)/units,(540-y)/units,0);
      node.scale.set(radius,radius,radius);
      for(const {mesh,material,fade} of surfaces){
        if(opacity<1)fade.alpha=opacity;
        mesh.material=opacity<1?fade:material;
      }
      node.visible=opacity>.001;
      return {x,y};
    }
    function warm(roles=Object.keys(stones),side=96){
      // Start tiny, then reuse the visible party's instances and motion
      // buffer for Play. Never resize a live throw or redraw an unchanged lobby.
      if(canvas.parentElement||closed||!roles.length||roles.length>20||side>1536)return;
      if(currentSide===side&&!cropped&&dice.length===roles.length&&
        roles.every((role,i)=>stones[role]===dice[i].stone))return;
      const sample=roles.map(role=>({role,die:10}));
      const cols=Math.ceil(Math.sqrt(sample.length)),step=1080/cols;
      let drawn=false;
      try{
        attach(document.createElement('div'),sample,side);
        for(let i=0;i<sample.length;i++)
          pose(i,10,.78,(i%cols+.5)*step,(Math.floor(i/cols)+.5)*step,Math.min(95,step/3),1);
        app.render();
        drawn=true;
      }finally{detach(drawn);}
    }
    return {canvas,attach,detach,warm,pose,dispose,lost:()=>closed||gl.isContextLost(),
      render(side=currentSide,hold=false){
        try{
          project(side,hold);
          app.render();
        }catch(error){
          // Prefer the same 3D roll at native size to a flat replacement.
          if(!hold||gl.isContextLost())throw error;
          currentSide=null;
          project(1080,false);
          app.render();
        }
        if(canvas.hidden)canvas.hidden=false;
      }};
  }catch(error){dispose();throw error}
}
