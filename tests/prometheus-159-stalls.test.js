import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {feedbackLayer} from '../features/map/prometheus/desktop-picking.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {showReport} from '../features/map/prometheus/measurement-ui.js';

afterEach(()=>vi.unstubAllGlobals());

const combat=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const {combatHexMarkup,combatGridMutations}=new Function(
  combat.slice(combat.indexOf('function combatGridMutations('),combat.indexOf('function combatPatchGrid('))+
  'return {combatHexMarkup,combatGridMutations};'
)();

function grid(){
  const children=Array.from({length:1200},()=>({}));
  const group={children,childElementCount:children.length};
  for(const node of children)node.parentNode=group;
  const rows=children.map((_,i)=>'<polygon data-q="'+i+'"><title>'+i+'</title></polygon>');
  const pending=[];
  const previous={rows,dirty:false,edited:new Set(),
    observer:{takeRecords:()=>pending.splice(0),disconnect:vi.fn()}};
  const edit=i=>({type:'attributes',attributeName:'class',target:children[i]});
  return {group,previous,rows:[...rows],pending,edit};
}

it('restores edited previews from the fresh grid, even before a pending observer callback',()=>{
  const layer=grid(),{group,previous,rows,pending,edit}=layer;
  combatGridMutations(previous,group,[edit(507),edit(503),edit(503)]);
  pending.push(edit(501),edit(507));
  rows[190]='<polygon class="move-occupied"/>';
  const html=combatHexMarkup(layer,rows);
  expect(layer.patches).toEqual([190,501,503,507]);
  expect(html).toBe('<g data-combat-grid>'+layer.patches.map(i=>rows[i]).join('')+'</g>');
  expect(previous.observer.disconnect).not.toHaveBeenCalled();
});

it('falls back to the complete grid for changed geometry, structure or large edits',()=>{
  for(const records of [()=>[{type:'childList'}],edit=>[{...edit(9),attributeName:'points'}],
    edit=>Array.from({length:33},(_,i)=>edit(i))]){
    const layer=grid();
    layer.pending.push(...records(layer.edit));
    expect(combatHexMarkup(layer,layer.rows)).toBe('<g data-combat-grid>'+layer.rows.join('')+'</g>');
    expect(layer.patches).toBeUndefined();
    expect(layer.previous.observer.disconnect).toHaveBeenCalledOnce();
  }
});

it('places hover and movement feedback beside the retained grid, keeping ordinary SVGs unchanged',()=>{
  const overlay={hasAttribute:key=>key==='data-combat-feedback'};
  const grid={nextElementSibling:overlay};
  expect(feedbackLayer(grid)).toBe(overlay);
  const ordinary={nextElementSibling:{hasAttribute:()=>false}};
  expect(feedbackLayer(ordinary)).toBe(ordinary);
});

function frame(m,now){
  m.scenePulse(now);
  m.sceneFrame(m.sceneSample('action','clip',now,60),'WebGPU',1200,950,3);
}

it('clips late Event Timing to synchronous dispatch, including a removed target, without exposing click data',()=>{
  let send,remember;
  const remove=vi.fn();
  vi.stubGlobal('addEventListener',(name,fn)=>{if(name==='click')remember=fn;});
  vi.stubGlobal('removeEventListener',remove);
  vi.stubGlobal('PerformanceObserver',class{
    static supportedEntryTypes=['event'];
    constructor(fn){send=entries=>fn({getEntries:()=>entries});}
    observe(options){expect(options.entryTypes).toEqual(['event']);}
    takeRecords(){return [];}
    disconnect(){}
  });
  const m=frameMeter();
  m.start();frame(m,0);frame(m,150);
  const target=command=>({closest:()=>({getAttribute:()=>command}),id:'private-row'});
  remember({isTrusted:true,timeStamp:50,target:target("combatTokenClick(event,'private-id')")});
  frame(m,245);frame(m,330);
  const entry={entryType:'event',name:'click',startTime:50,duration:245,processingStart:140,processingEnd:204};
  send([entry,{...entry,startTime:244,processingStart:251,processingEnd:275,target:target('privateThing()')},
    {...entry,name:'private-event',processingStart:20,processingEnd:100}]);
  const report=m.stop();
  expect(report.gaps.peaks).toMatchObject([
    {input:10,inputName:'combatTokenClick',inputOwner:'local',mainThreadMs:null},
    {input:54,inputName:'combatTokenClick',task:0},
    {input:24,inputName:'click',task:0}
  ]);
  expect(remove).toHaveBeenCalledWith('click',remember,true);
  expect(JSON.stringify(report)).not.toContain('private');
  let words='';
  const el=()=>({style:{},append(){},insertRow:el,set textContent(value){words+=value+'\n';}});
  vi.stubGlobal('document',{createElement:el});
  showReport(el(),report,{mode:'film3d'});
  expect(words).toContain('combatTokenClick · bearbetning under intervallet 54,0 ms');
});

it('attributes a delayed outer event with its own time origin and discards time spent waiting for input',()=>{
  const location={origin:'https://example.test'};
  vi.stubGlobal('location',location);
  vi.stubGlobal('parent',{location,performance:{timeOrigin:performance.timeOrigin-600},PerformanceObserver:class{
    static supportedEntryTypes=['event'];
    observe(){}
    takeRecords(){return [{entryType:'event',name:'pointerdown',startTime:540,duration:600,
      processingStart:721,processingEnd:759}];}
    disconnect(){}
  }});
  const m=frameMeter();m.start();frame(m,0);frame(m,110);frame(m,250);
  const {peaks}=m.stop().gaps;
  expect(peaks[0]).toMatchObject({input:38,inputOwner:'outer',inputName:'pointerdown'});
  expect(peaks[1].input).toBeUndefined();
});
