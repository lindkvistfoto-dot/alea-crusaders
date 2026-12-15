// Offline authoring only. The first prototype embeds geometry constructors.
// Never evaluate another document, even if it has similar marker strings.
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),T=require('three');
const s=fs.readFileSync(process.argv[2],'utf8');
if(crypto.createHash('sha256').update(s).digest('hex')!=='41bedf4934eb35f8e06443047dd6e80edba46f72bc5004f1399183e8f671ae5a'){
  throw Error('Expected the original Dodsbringaren-Dubbelvy.html');
}
if(T.REVISION!=='143')throw Error('Use three@0.143.0');
let src=s.slice(s.indexOf('var Ws=(...e)=>new X('),s.indexOf('function Dc(e,t,n){let r=n.clone().sub(t)'));
if(!src.includes('function wc(')) throw Error('prototype not found')
const lib={X:'Vector3',_e:'Quaternion',it:'Euler',Je:'Matrix4',B:'Matrix3',J:'Color',po:'CylinderGeometry',es:'TorusGeometry',ts:'TubeGeometry',Ga:'CatmullRomCurve3',z:'Vector2',mo:'Shape',Xo:'ExtrudeGeometry',qt:'BufferGeometry',zt:'Float32BufferAttribute',fn:'Mesh',rs:'MeshPhongMaterial',$o:'SphereGeometry',hn:'BoxGeometry',Ea:'Group'};
const names=Object.fromEntries(Object.entries(lib).map(([k,v])=>[k,T[v]]));
const geo=vm.runInNewContext(src+';({wc,xc,Sc,gc,bc,Cc,Ec,Tc})',names,{timeout:1000,contextCodeGeneration:{strings:false,wasm:false}});
const out={};
for(const [k,f] of Object.entries(geo)){
 const g=new T.Group();
 if(k==='Sc')f(g);
 else for(const b of [true,false])f(g,b,1)
 for(const [j,obj] of g.children.entries()){
 const m=obj.geometry;const name=k+j;
 console.log(name,m.attributes.position.count,m.index.count/3);
 out[name]={v:[...m.attributes.position.array],n:[...m.attributes.normal.array],c:[...m.attributes.color.array],f:[...m.index.array]};
 }
}
fs.writeFileSync(process.argv[3],JSON.stringify(out));
