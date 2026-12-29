import {afterEach,describe,expect,it,vi} from 'vitest';
import {mountMedia,soundChoices} from '../features/map/olympus/media.js';

// A popup has its own document and URL lifetime, but no credentials or soundboard.
class Element {
  constructor(doc,tag){
    this.ownerDocument=doc;this.tag=tag;this.children=[];this.dataset={};
    this.value='';this.pause=vi.fn();this.play=vi.fn(async()=>{});this.load=vi.fn();
  }
  append(...items){this.children.push(...items);}
  replaceChildren(...items){
    this.children=items;
    if(this.tag==='select')this.value=items[0]?.value||'';
  }
  setAttribute(name,value){this[name]=value;}
  hasAttribute(name){return this[name]!=null;}
  getAttribute(name){return this[name]??null;}
  removeAttribute(name){delete this[name];}
  remove(){this.removed=true;}
  find(fn){
    if(fn(this))return this;
    for(const child of this.children){
      if(child.hidden&&child.tag!=='input')continue;
      const match=child.find(fn);
      if(match)return match;
    }
  }
}

function setup(room){
  const url={createObjectURL:vi.fn(()=>'blob:private'),revokeObjectURL:vi.fn()};
  const popup={URL:url,setInterval:vi.fn(()=>9),clearInterval:vi.fn()};
  const doc={defaultView:popup,createElement:tag=>new Element(doc,tag),createElementNS:(_,tag)=>new Element(doc,tag)};
  const root=doc.createElement('main');
  const v={gm:true,campaign:'campaign',map:{id:'map'}};
  const ui={room,css:vi.fn(),notify:vi.fn(),current:vi.fn(()=>v)};
  const audio={unlock:vi.fn(),play:vi.fn(()=>true),cues:()=>[
    {cue_key:'ambience.rain',title:'Regn'},{cue_key:'ambience.thunder',title:'Åska'},
    {cue_key:'magic.heal',title:'Helning',enabled:false},
    {cue_key:'custom.effect',title:'Fälla',asset_path:'sounds/trap.ogg'},
    {cue_key:'custom.empty',title:'Utkast'}]};
  const state={campaign:v.campaign};
  const board={snapshot:()=>state,writeAmbience:vi.fn(async key=>{state.ambience=key;return true;}),
    broadcastCue:vi.fn(async()=>true)};
  const item={id:'one',title:'<b>Karta</b>',visible:false};
  const gallery={items:[item],rooms:[['room','Källare']],room:'room',run:vi.fn(async()=>true)};
  vi.stubGlobal('window',{aleaSoundboard:board,aleaAudio:audio,aleaExplorerGallery:{olympus:()=>gallery}});
  const media=mountMedia(root,v,ui);
  const button=text=>root.find(el=>el.tag==='button'&&el.textContent===text);
  const click=text=>button(text).onclick();
  return {media,v,ui,audio,board,root,popup,url,state,item,gallery,button,click};
}
afterEach(()=>vi.unstubAllGlobals());

describe('OLYMPUS media',()=>{
  it('separates campaign ambience from playable one-shots',()=>{
    const {audio}=setup();
    expect(soundChoices(audio,true)).toEqual([['ambience.rain','Regn']]);
    expect(soundChoices(audio,false)).toEqual([['ambience.thunder','Åska'],['custom.effect','Fälla']]);
  });
  it('keeps auditions private, writes one campaign loop, and plays each accepted effect once locally',async()=>{
    const {audio,board,click}=setup();
    click('Ljudspår');click('Provlyssna');
    expect(audio.play).toHaveBeenCalledWith('ambience.rain');
    expect(board.writeAmbience).not.toHaveBeenCalled();
    await click('Spela för alla');await click('Stoppa');
    expect(board.writeAmbience.mock.calls).toEqual([['ambience.rain'],[null]]);
    click('Ljudeffekt');await click('Spela för alla');
    expect(board.broadcastCue).toHaveBeenCalledWith('ambience.thunder');
    expect(audio.play.mock.calls).toEqual([['ambience.rain'],['ambience.thunder']]);
  });
  it('rejects stale contexts and ignores a late cue after closing',async()=>{
    const {board,media,audio,click,ui,state,v}=setup();
    click('Ljudeffekt');
    state.campaign='other';await click('Spela för alla');
    state.campaign=v.campaign;ui.current.mockReturnValue(null);await click('Spela för alla');
    expect(board.broadcastCue).not.toHaveBeenCalled();
    ui.current.mockReturnValue(v);
    const task=click('Spela för alla');media.destroy();await task;
    expect(board.broadcastCue).toHaveBeenCalledTimes(1);
    expect(audio.play).not.toHaveBeenCalled();
    expect(ui.notify).not.toHaveBeenCalled();
  });
  it('requires sharing before presentation and disables the room gallery in battle',async()=>{
    const {gallery,button,click,media,item,v}=setup();
    expect(button('Helbild').disabled).toBe(true);
    await click('Dela');item.visible=true;media.update(v);
    expect(button('Helbild').disabled).toBe(false);
    await click('Helbild');await click('Sluta dela');
    v.encounter={};media.update(v);
    expect(button('Visa i ram').disabled).toBe(true);
    await click('Visa i ram');
    expect(gallery.run.mock.calls).toEqual([['share','one'],['full','one'],['revoke','one']]);
  });
  it('keeps local tracks playing across rerenders and releases private URLs on teardown',()=>{
    const {media,v,popup,root,click,url,board,gallery}=setup();
    click('Ljudspår');click('Lokala filer');
    const picker=root.find(e=>e.tag==='input');
    picker.files=[{type:'audio/wav',name:'a.wav'},{type:'text/html',name:'not-a-track'}];
    picker.onchange();
    const audio=root.find(e=>e.tag==='audio');
    click('Spela');media.update(v);click('Ljudeffekt');click('Ljudspår');
    expect(url.createObjectURL).toHaveBeenCalledTimes(1);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.pause).not.toHaveBeenCalled();
    expect(board.writeAmbience).not.toHaveBeenCalled();
    expect(board.broadcastCue).not.toHaveBeenCalled();
    expect(gallery.run).not.toHaveBeenCalled();
    media.update({...v,gm:false});media.destroy();
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(url.revokeObjectURL.mock.calls).toEqual([['blob:private']]);
    expect(popup.clearInterval).toHaveBeenCalledWith(9);
  });
});

it('only paints the selected area and cannot share stale media after a map click',async()=>{
  let room='room';
  const {root,media,v,button,click,gallery,item}=setup(()=>room);
  gallery.paintPoster=vi.fn(()=>true);
  gallery.posterRevision=1;
  media.update(v);
  const poster=root.find(el=>el.tag==='canvas');
  expect(poster.hidden).toBe(false);
  expect(poster['aria-label']).toBe(item.title);
  media.update(v);
  expect(gallery.paintPoster).toHaveBeenCalledOnce();
  room='other';
  await click('Dela');
  expect(gallery.run).not.toHaveBeenCalled();
  expect(poster.hidden).toBe(true);
  expect(button('Dela').disabled).toBe(true);
  gallery.room='other';gallery.posterRevision=2;
  media.update(v);
  expect(gallery.paintPoster).toHaveBeenCalledTimes(2);
  await click('Dela');
  expect(gallery.run).toHaveBeenCalledExactlyOnceWith('share','one');
  media.destroy();
});
