import {it,expect} from 'vitest';
import {Container3D} from '@pixi/3d';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';
import {presets} from '../features/map/prometheus/quality.js';
import {village} from '../features/map/prometheus/gaia-layout.js';

const hex=Math.sqrt(3);
const camera={ortho:true,near:true,tx:0,tz:1,s:1,c:0};
const actor=(x,y=0)=>({x,y,shown:true});
function scene(room,objects,camera2=true,model={}){
  const root=new Container3D(),profile={...presets.max3d.pixi,camera2};
  const stage=roomGeometry({root},profile,model);
  const rect={cx:0,cy:0,r:1,room,cam:camera,scenery:{terrain:'base',objects}};
  const draw=(...subjects)=>{
    stage.update(rect,subjects);
    return root.children[0]?.children;
  };
  return {stage,root,rect,draw};
}
function triangles(node){
  if(!node.visible)return 0;
  return node.children.reduce((sum,c)=>sum+triangles(c),(node.geometry?.indices.length||0)/3);
}

const interior={walls:[{a:[-1,0],b:[1,0]}],
  doors:[{a:[-1,0],b:[1,0],open:true,swing:1.13,double:true}],
  props:[{kind:'table',x:0,y:0},{kind:'barrel',x:0,y:0}]};

function reference(tier){
  const {draw,stage}=scene(interior,tier,false);
  try{
    const near=draw(actor(1)).map(triangles);
    expect(draw(actor(9)).map(triangles)).toEqual(near);
    return near;
  }finally{stage.destroy();}
}

it.each([[undefined,'3d'],['3d','3d'],['auto','max'],['max','max'],['base','base']])(
  'uses the selected foreground for %s and a basic backdrop only on the second camera',(choice,expected)=>{
    const {draw,stage}=scene(interior,choice);
    try{
      const foreground=reference(expected),base=reference('base');
      expect(draw(actor(1)).map(triangles)).toEqual(foreground);
      expect(draw(actor(9)).map(triangles)).toEqual(base);
      expect(draw(actor(9),actor(1)).map(triangles)).toEqual(foreground);
      expect(draw(actor(9),{...actor(1),shown:false}).map(triangles)).toEqual(base);
    }finally{stage.destroy();}
  });

it('keeps both variants through tiny reversals, switches the whole doorway together and disposes revoked props',()=>{
  const {rect,draw,stage,root}=scene(interior,'3d');
  try{
    const nodes=draw(actor(2*hex)),before=nodes.map(n=>n.children.slice());
    const near=nodes.map(triangles),base=reference('base');
    for(const [d,expected] of [[3.1,near],[2.98,near],[3.1,near],[3.3,base],[2.96,base],[3.1,base],[2.6,near]]){
      const next=draw(actor(d*hex));
      expect(next.map(triangles)).toEqual(expected);
      next.forEach((n,i)=>expect(n.children.every((child,j)=>child===before[i][j])).toBe(true));
    }
    rect.room=null;
    draw();
    expect(root.children).toHaveLength(0);
    expect(before.flat().every(n=>n.destroyed)).toBe(true);
  }finally{stage.destroy();}
});

it('preserves foreground cutaways and doorway detail through opening, closing and turning the lens',()=>{
  const doorway=open=>({walls:[{a:[-1,1],b:[1,1]}],doors:[{a:[-1,0],b:[1,0],double:true,open}]});
  const {rect,draw,stage}=scene(doorway(false),'3d');
  rect.cam={...camera,s:.2,c:Math.sqrt(.96)};
  const render=d=>draw(actor(0,-d*hex));
  const backdrop=nodes=>nodes.map(node=>node.children.at(-1).visible);
  try{
    const [wall,frame,left,right]=render(2);
    for(const n of [wall,frame,left,right])expect(n.scale.y).toBeLessThan(.1);
    rect.room=doorway(true);
    const open=render(3.1);
    expect(open[0]).toBe(wall);
    expect(open[1]).toBe(frame);
    expect(backdrop(open.slice(1))).toEqual([false,false,false]);
    expect(left.destroyed&&right.destroyed).toBe(true);
    const panels=open.slice(2);
    for(const panel of panels)expect(panel.scale.y).toBe(1);
    expect(wall.scale.y).toBeLessThan(.1);
    expect(frame.scale.y).toBeLessThan(.1);
    expect(backdrop(render(4))).toEqual([true,true,true,true]);
    rect.room=doorway(false);
    const closed=render(2.9);
    expect(backdrop(closed.slice(1))).toEqual([true,true,true]);
    expect(panels.every(n=>n.destroyed)).toBe(true);
    for(const n of closed)expect(n.scale.y).toBeLessThan(.1);
    rect.cam={...rect.cam,tz:-1};
    for(const n of render(2.9))expect(n.scale.y).toBe(1);
    expect(backdrop(render(2))).toEqual([false,false,false,false]);
  }finally{stage.destroy();}
});

it('keeps the original GAIA floor, shadow relief, undergrowth and cutaway in both lenses while walking',()=>{
  const model={},room={village:{...village,floor:true}};
  const board=scene(room,'3d',false,model),lens=scene(room,'3d',true,model);
  board.rect.scenery.terrain=lens.rect.scenery.terrain='3d';
  try{
    const cell=village.cells.find(c=>c.kind==='ruin');
    const surface=board.stage.prepare(board.rect);
    expect(lens.stage.prepare(lens.rect)).toBe(surface);
    const near=actor(cell.x,cell.z),far=actor(cell.x+8,cell.z);
    const [ground,...sections]=lens.draw(near);
    const match=n=>n.position.x===cell.x&&n.position.z===cell.z;
    const bay=sections.find(match),top=board.draw(near).find(match);
    const plants=bay.children.find(c=>c.label==='GAIA MAX · undergrowth');
    const count=triangles(bay);
    expect(count).toBe(triangles(top));
    expect(bay.scale.y).toBe(top.scale.y);
    expect(bay.scale.y).toBeLessThan(1);
    expect(lens.draw(far)[0]).toBe(ground);
    expect(lens.stage.prepare(lens.rect)).toBe(surface);
    expect(triangles(bay)).toBeLessThan(count);
    expect(bay.scale.y).toBe(board.draw(far).find(match).scale.y);
    expect(triangles(top)).toBe(count);
    expect(plants.visible).toBe(true);
    const restored=lens.draw(near).find(match);
    expect(restored).toBe(bay);
    expect(triangles(restored)).toBe(count);
  }finally{board.stage.destroy();lens.stage.destroy();}
},30000);
