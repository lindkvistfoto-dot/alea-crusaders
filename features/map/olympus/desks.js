import {createControlHost} from './control-host.js';
import {node,button} from './panels.js';
import {neighbours} from './screens.js';

// The three-screen preset uses the actual control board instead of opening
// a second figure catalogue. Never open a popup without its own user click.
export function createDesks({doc,allowed,source,announce,sync,show,hide,select}){
  const win=doc.defaultView;
  let details,three=false,request=0;
  const bar=node(doc,'div',null,'ol-row'),tray=node(doc,'div',null,'ol-desks');
  const hint=node(doc,'small'),arrange=button(doc,'Placera automatiskt',locate);
  const left=button(doc,'Vänster · Äventyrsbok',()=>open('left'));
  const right=button(doc,'Höger · SL-kontrollbord',()=>open('right'));
  const preset=button(doc,'3 skärmar',()=>{
    if(!allowed())return;
    select();
    if(win.getScreenDetails)void locate();
  },'Ha kartan på mittskärmen. Webbläsaren kan fråga om åtkomst till dina skärmar.');
  function closed(){
    refresh();show();sync();
  }
  const options={doc,allowed,announce,sync,onClose:closed,onReady:refresh};
  const book=createControlHost({...options,source,book:true});
  const board=createControlHost({...options,source:()=>({...source(),bookOpen:book.ready})});
  const sides={left:book,right:board};
  function refresh(){
    board.sync();
    for(const [button,desk] of [[left,book],[right,board]]){
      const on=desk.popup();
      button.classList.toggle('ol-selected',on);
      button.title=on?'Visa öppet fönster':'Öppna i nytt fönster';
    }
  }
  const manual='Öppna ett fönster i taget och dra dem till var sin sida om kartan.';
  async function locate(){
    if(!three||!allowed())return;
    const token=++request;
    let found;
    try{found=await win.getScreenDetails();}catch{}
    if(token!==request||!three||!allowed())return;
    details=found;
    const pair=neighbours(details);
    if(pair){
      book.position(pair.left);board.position(pair.right);
      hint.textContent='Kartan är i mitten. Öppna båda sidofönstren, ett i taget. Du kan även flytta dem själv.';
    }else hint.textContent=(found?'Placera kartan mellan två skärmar och försök igen. ':'')+manual;
  }
  function open(side){
    if(!three||!allowed())return;
    announce('');
    if(!sides[side].open(false,true,neighbours(details)?.[side]))return;
    refresh();
    if(board.popup()&&book.popup())hide();
    else win.focus?.();
  }
  function launch(inline){
    if(allowed()&&board.open(inline))hide();
  }
  const single=button(doc,'SL-kontrollbord',()=>launch(false),'Öppna i eget fönster');
  bar.append(single,button(doc,'Här på skärmen',()=>launch(true),'Visa kontrollbordet över kartan'),preset);
  arrange.hidden=!win.getScreenDetails;
  tray.append(node(doc,'strong','Tre skärmar · endast SL'),hint,left,
    node(doc,'span','Mitten · Karta och strid'),right,arrange);
  // Restore placement after a reload only if permission is already granted.
  async function restore(){
    if(!three||!win.getScreenDetails||details)return;
    const token=request;
    try{
      const status=await win.navigator.permissions.query({name:'window-management'});
      if(status.state==='granted'&&token===request&&three&&allowed())await locate();
    }catch{/* Explicit placement and manual dragging remain available. */}
  }
  function mode(enabled){
    if(three&&!enabled){
      request++;details=null;
      book.destroy();board.destroy();
    }
    three=enabled;
    tray.hidden=!three;
    single.hidden=three;
    preset.hidden=three;
    if(!details)hint.textContent=manual;
    refresh();
  }
  return {bar,tray,mode,restore,
    sync(){board.sync();book.sync();},
    detach(){book.detach();board.detach();},
    resume(){void book.resume();void board.resume();},
    destroy(){request++;book.destroy();board.destroy();}};
}
