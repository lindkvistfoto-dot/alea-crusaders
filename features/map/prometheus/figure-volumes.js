// Centimetres in the original bind spaces, fitted to the dominant joint's
// vertices. Each row is [joint, radius, start XYZ, end XYZ, attachment?].
// Z is up for the companion rigs. Their palettes include the basis change.
const bodies={
  astrid:[
    [67,15,0,152,4,0,161,5],[71,19,0,111,1,0,134,2],[55,21,0,85,0,0,98,0],
    [8,10,19,138,0,29,113,0],[10,9,29,113,0,39,89,-2],
    [28,10,-19,138,0,-29,113,0],[30,9,-29,113,0,-39,89,-2],
    [75,10,-42,135,14,-42,135,36],
    [70,4,-38,136,45,-42,234,26,'blade'],
    [72,20,35,108,3,41,88,13,'shield'],[72,16,30,98,17,48,98,-4,'shield'],
    [47,12,12,86,0,14,48,1],[49,10,14,49,1,18,8,0],[50,8,19,6,0,20,6,16],
    [51,12,-11,86,0,-13,48,1],[53,10,-13,49,1,-17,8,0],[54,8,-18,6,0,-19,6,16]
  ],
  guard:[
    [6,14,0,171,2,0,176,2],[5,6,0,148,0,0,165,0],
    [4,20,0,132,0,0,139,0],[0,13,0,95,0,0,124,0],[0,21,0,73,0,0,95,0],
    [21,14,-20,146,0,-27,146,0],[13,6,21,149,0,21,111,0],[14,7,21,111,0,21,76,1],
    [22,6,-21,149,0,-21,111,0],[23,7,-21,111,0,-21,77,1],
    [14,21,31,100,3,32,90,3,'shield'],[25,4,-21,78,-15,-21,78,69,'weapon'],
    [8,6,11,99,0,11,49,0],[9,6,11,50,0,11,6,0],[11,7,11,5,0,11,5,16],
    [17,6,-11,99,0,-11,49,0],[18,6,-11,50,0,-11,6,0],[20,7,-11,5,0,-11,5,16]
  ],
  lyra:[
    [8,17,0,2,146,0,2,159],[31,20,0,0,121,0,0,131],[28,17,0,0,80,0,0,113],
    [32,10,-17,0,133,-28,0,108],[34,10,-28,0,108,-34,-10,79],
    [52,10,16,0,133,23,0,108],[54,10,23,0,108,26,-29,101],
    [139,13,9,0,82,10,0,45],[140,13,-9,0,82,-10,0,45],
    [2,14,-11,-4,45,-11,-4,14],[5,14,11,-4,45,11,-4,14],
    [0,8,-11,-13,6,-11,3,6],[3,8,11,-13,6,11,3,6],
    [159,4,23,-16,46,27,-54,208,'staff'],[159,7,27,-53,194,27,-54,207,'staff']
  ],
  evalin:[
    [5,14,0,0,105,0,0,116],[41,11,0,0,119,0,-17,122],[62,6,0,8,107,0,21,107],
    [2,16,0,0,77,0,0,87],[0,21,0,0,46,0,0,65],
    [9,9,14,0,88,21,0,71],[10,8,21,0,71,22,0,55],
    [26,9,-14,0,88,-21,0,71],[27,8,-21,0,71,-22,0,55],
    [12,9,10,0,52,11,0,32],[14,8,11,0,32,14,0,7],[15,9,14,0,5,14,11,5],
    [29,9,-10,0,52,-11,0,32],[31,8,-11,0,32,-14,0,7],[32,9,-14,0,5,-14,11,5],
    [60,3,-21,9,-11,-21,9,127,'spear']
  ],
  grave:[
    [4,25,0,36,195,0,44,204],[2,39,0,-6,144,0,-6,178],
    [92,32,0,-16,80,0,-12,136],[93,26,0,-30,29,0,-18,90],
    [104,16,-7,26,219,-36,-48,211],[133,17,9,28,219,43,-67,186],
    [113,16,-15,23,204,-31,-74,161],[140,15,16,24,201,40,-55,166],
    [98,15,-32,-11,185,-37,-83,57],[119,16,36,0,185,53,-61,80],
    [120,15,19,-12,185,25,-84,124],[102,13,-20,-7,186,-26,-75,29],
    [6,21,-34,3,182,-71,9,151],[7,15,-75,8,145,-85,74,128],[8,19,-86,74,128,-86,105,109],
    [49,21,34,3,182,71,9,151],[50,15,75,8,145,85,74,128],[51,19,86,74,128,86,105,109]
  ],
  fire:[
    [13,17,0,0,172,0,0,181],[10,20,0,0,132,0,0,148],
    [7,17,0,0,98,0,0,123],[5,18,0,0,71,0,0,95],
    [3,16,0,0,36,0,0,65],[1,29,0,0,6,0,0,18],
    [18,7,18,0,96,17,0,81],[39,7,-18,0,96,-17,0,81],
    [58,10,12,0,188,23,-7,189],[86,10,-12,0,188,-23,-7,189],
    [62,8,14,0,181,30,-7,181],[90,8,-14,0,181,-30,-7,181],
    [73,11,8,-10,187,9,-24,172],[101,11,-8,-10,187,-9,-24,172],
    [16,9,17,0,153,20,0,122],[17,8,20,0,122,20,0,94],
    [37,9,-17,0,153,-20,0,122],[38,8,-20,0,122,-20,0,94]
  ]
};

function equipped(name,actor,p){
  if(name==='shield'&&p.model==='astrid')return actor.shield.visible;
  // Air-path stows the blade by shrinking its matrix to near zero.
  if(name==='blade')return Math.hypot(actor.palette[1120],actor.palette[1121],actor.palette[1122])>.01;
  if(name==='spear')return actor.spearVisible;
  if(name==='staff')return actor.staffVisible!==false;
  return p.kit?.endsWith('dual')||p.kit?.endsWith(name);
}

// Keep only projected capsules. No mesh traversal, GPU readback or change
// to the actual hit location roll. Reuse storage between pointer samples.
export function projectBody(out,cam,p,actor){
  out.count=0;
  out.camera=cam;
  const rows=bodies[p.model];
  if(!actor?.node?.visible||!rows)return out;
  const node=actor.node,m=actor.palette??actor.skeleton?.inverseBindMatrices??
    node.children[0]?.skeleton?.inverseBindMatrices;
  if(!m)return out;
  const {cw,ch,tx,tz,c,s,D,mid,k,F,ortho}=cam;
  const {position,scale}=node,ca=Math.cos(node.rotation.y),sa=Math.sin(node.rotation.y);
  for(const row of rows){
    const j=row[0]*16;
    if(j+15>=m.length||row[8]&&!equipped(row[8],actor,p))continue;
    const size=row[1]*.01*Math.abs(scale.x)*Math.hypot(m[j],m[j+1],m[j+2]);
    const start=out.count;
    for(let i=2;i<=5;i+=3){
      const a=row[i]*.01,b=row[i+1]*.01,d=row[i+2]*.01;
      const X=scale.x*(a*m[j]+b*m[j+4]+d*m[j+8]+m[j+12]);
      const Y=scale.y*(a*m[j+1]+b*m[j+5]+d*m[j+9]+m[j+13]);
      const Z=scale.z*(a*m[j+2]+b*m[j+6]+d*m[j+10]+m[j+14]);
      const x=position.x+ca*X+sa*Z,y=position.y+Y,z=position.z+ca*Z-sa*X;
      const v=x*tx+z*tz,depth=D+(mid-y)*s-v*c;
      if(!(depth>(cam.clipNear??.12)&&size>0)){out.count=start;break;}
      const unit=ortho?k:F/depth;
      out[out.count++]=cw/2+unit*(x*tz-z*tx);
      out[out.count++]=ch/2+unit*((mid-y)*c+v*s);
      out[out.count++]=depth;
      out[out.count++]=unit*size;
    }
  }
  return out;
}

const capacity=8*Math.max(...Object.values(bodies).map(rows=>rows.length));
export const volumes=()=>new Float64Array(capacity);

// Rank actual hits by front surface. A forgiving near miss can never
// displace a direct hit, even on a nearer actor.
export function bodyDistance(shape,x,y,margin){
  let best=Infinity;
  for(let i=0;i<shape.count;i+=8){
    const dx=x-shape[i],dy=y-shape[i+1],u=shape[i+4]-shape[i],v=shape[i+5]-shape[i+1];
    const t=Math.max(0,Math.min(1,(dx*u+dy*v)/(u*u+v*v||1)));
    const radius=shape[i+3]+t*(shape[i+7]-shape[i+3]);
    const dist=(dx-u*t)**2+(dy-v*t)**2;
    if(dist>(radius+margin)**2)continue;
    const depth=shape[i+2]+t*(shape[i+6]-shape[i+2]);
    if(dist>radius*radius){
      best=Math.min(best,1000+Math.sqrt(dist)-radius);
    }else{
      const cam=shape.camera;
      const unit=cam?(cam.ortho?cam.k:cam.F/depth):Infinity;
      best=Math.min(best,depth-Math.sqrt(radius*radius-dist)/unit);
    }
  }
  return best;
}
