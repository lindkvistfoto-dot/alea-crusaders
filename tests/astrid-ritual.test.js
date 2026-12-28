import {swordDefences} from '../features/map/prometheus/sword-defence.js';
import {afterAll,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {airFocus,astridRitual,rituals,ritualExpression} from '../features/map/prometheus/astrid-ritual.js';
import {maxAssets,createMax} from '../features/map/prometheus/astrid-max.js';
import {maxExpression} from '../features/map/prometheus/max-expression.js';
import {unpackMaxMotion,unpackMaxSurface} from '../features/map/prometheus/max-mesh.js';
import {swordForms,readyForm} from '../features/map/prometheus/sword-forms.js';

const bytes=gunzipSync(readFileSync('features/map/prometheus/astrid-86-film.bin'));
const hero=createAstrid86(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const rest=hero.palette.slice();
afterAll(()=>hero.destroy());

function sample(id,t){
  const m=rest.slice();
  astridRitual(m,id,t);
  return m;
}
const point=(m,j,[x,y,z])=>[0,1,2].map(r=>{
  const i=16*j+r;
  return x*m[i]+y*m[i+4]+z*m[i+8]+m[i+12];
});
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const tip=m=>point(m,70,[-.422,2.348,.259]);
const grip=m=>point(m,70,[-.38076,1.45005,.43003]);
const palms=m=>[point(m,11,[.4116,.85129,.02129]),point(m,31,[-.40444,.8523,.03348])];

it('plants both boots and keeps the two rigid bracers on their respective forearms',()=>{
  for(const {id,duration} of rituals){
    let error=0;
    for(let i=0;i<=duration*60;i++){
      const m=sample(id,i/60);
      error=Math.max(error,
        distance(point(m,30,[-.34247,1.00860,-.00973]),point(m,75,[-.41775,1.35770,.26125])),
        distance(point(m,10,[.35305,1.01312,-.01060]),point(m,72,[.34445,.96050,.04499])));
      for(const j of [50,54,63,64])for(let n=16*j;n<16*j+16;n++)
        error=Math.max(error,Math.abs(m[n]-rest[n]));
    }
    expect(error).toBeLessThan(.0002);
  }
});

it('loads the knees, raises the sword above the head and returns exactly to the original pose',()=>{
  const length=distance(tip(rest),grip(rest));
  const bow=sample('victory',1.08),peak=sample('victory',2.3);
  expect(peak[13]-bow[13]).toBeGreaterThan(.1);
  expect(peak[16*67+9]).toBeGreaterThan(.35);
  expect(point(peak,72,[.437,.98,.109])[1]).toBeGreaterThan(1.1);
  let prev=tip(rest),jump=0,drift=0,held=0;
  for(let i=1;i<=288;i++){
    const m=sample('victory',i/60),p=tip(m),hand=grip(m);
    drift=Math.max(drift,Math.abs(distance(p,hand)-length));
    jump=Math.max(jump,distance(prev,p));
    if(p[1]>2.8&&hand[1]>1.88)held++;
    prev=p;
  }
  expect(held).toBeGreaterThan(90);
  expect(jump).toBeLessThan(.09);
  expect(drift).toBeLessThan(.00001);
  expect(sample('victory',4.8)).toEqual(rest);
});

it('follows the moving palms through the scoop, reversed hand levels and sustained spell',()=>{
  const scoop=sample('air-path',1.25);
  expect(distance(...palms(scoop))).toBeGreaterThan(1.1);
  expect(airFocus(.6)[1]).toBeLessThan(.84);
  const a=palms(sample('air-path',2.32)),b=palms(sample('air-path',2.84));
  expect(a[0][1]).toBeLessThan(a[1][1]-.2);
  expect(b[0][1]).toBeGreaterThan(b[1][1]+.2);
  for(const t of [0,.5,1.2,2.2,2.6,3.8,5.25,8.4]){
    const m=sample('air-path',t),[left,right]=palms(m);
    const center=left.map((v,i)=>(v+right[i])/2);
    expect(distance(airFocus(t),center)).toBeLessThan(.0002);
    expect(distance(airFocus(t,m),center)).toBeLessThan(.00001);
    if(t>=2.2){
      expect(distance(left,right)).toBeGreaterThan(.3);
      expect(distance(left,right)).toBeLessThan(.56);
      expect(m[16*31]).toBeGreaterThan(.75);
      expect(m[16*11]).toBeGreaterThan(.75);
    }
  }
  expect(distance(airFocus(5.25),airFocus(6.75))).toBeGreaterThan(.025);
});

it('unfurls the fingers independently of the grip and samples identically after a seek',()=>{
  const alignment=m=>[0,1,2].reduce((s,r)=>s+m[31*16+r]*m[40*16+r],0);
  expect(alignment(rest)).toBeLessThan(0);
  expect(alignment(sample('air-path',1.6))).toBeGreaterThan(.93);
  const held=sample('air-path',3.3);
  sample('victory',2.1);
  expect(sample('air-path',3.3)).toEqual(held);
  expect(sample('air-path',NaN)).toEqual(rest);
  expect(sample('other',1.6)).toEqual(rest);
});

it('retimes the MAX braids without borrowing the strike armour or replacing a blink',()=>{
  const weights=maxExpression(1,{time:44/24});
  expect(ritualExpression('victory',1.86,weights)).toBeCloseTo(109);
  expect(weights.blink).toBeCloseTo(1,10);
  expect(weights).toMatchObject({sleeve:0,gaze:0,pad2:0,strap0:0});
  expect(ritualExpression('victory',4.8,weights)).toBeCloseTo(193);
  expect(weights).toEqual(maxExpression(1,{time:44/24}));
  const wind=ritualExpression('air-path',4.9,weights);
  expect(Math.abs(wind-ritualExpression('air-path',5.6,weights))).toBeGreaterThan(3);
  for(const {id,duration} of rituals){
    for(let i=0;i<duration*60;i++){
      const hair=ritualExpression(id,i/60,weights);
      expect(hair>=1&&hair<=193&&Object.values(weights).every(w=>w>=0&&w<=1)).toBe(true);
    }
  }
});

it('animates the MAX face through the salute, spell, guard and every blade contact',async()=>{
  function unpack(files){
    const bytes=gunzipSync(Buffer.concat(files.map(f=>readFileSync('features/map/prometheus/astrid-max/'+f))));
    return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  }
  const motion=unpackMaxMotion(unpack(maxAssets.motion));
  const groups=unpackMaxSurface(unpack(maxAssets.batches[2]));
  const actor=await createMax({},new AbortController().signal,undefined,undefined,{data:{motion,groups,strips:[]}});
  function face(id,t){
    actor.react({motion:id,motionTime:t,source_type:'character'});
    const {weights}=actor.node.children[0];
    return Object.fromEntries(groups[0][2].keys.map((name,i)=>[name,weights[i]]));
  }
  try{
    const idle=face('victory',0);
    expect(face('victory',1.86).breath).toBeGreaterThan(.7);
    expect(face('victory',4.8)).toEqual(idle);
    const ready=face('guard',readyForm.peak);
    expect(ready.focus).toBeGreaterThan(.3);
    for(const {id,duration,impact} of [...swordForms,...swordDefences]){
      expect(face(id,0)).toEqual(ready);
      expect(face(id,impact).eyes).toBeCloseTo(maxExpression(103).eyes);
      expect(face(id,impact+.2).breath).toBeGreaterThan(.58);
      expect(face(id,duration)).toEqual(ready);
    }
    expect(face('air-path',2.71).focus).toBeGreaterThan(.6);
    expect(face('air-path',4.6).breath).toBeGreaterThan(face('air-path',5.96).breath+.16);
    expect(face('victory',0)).toEqual(idle);
  }finally{actor.destroy();}
});

it('drops the victory pose when the same rig is reused for an NPC, monster or unknown source',()=>{
  const args={motion:'victory',motionTime:2.3,side:'heroes'};
  hero.react({});
  const idle=hero.palette.slice();
  for(const source_type of ['npc','monster',undefined]){
    hero.react({...args,source_type:'character'});
    expect(hero.palette).not.toEqual(idle);
    hero.react({...args,source_type});
    expect(hero.palette).toEqual(idle);
  }
});
