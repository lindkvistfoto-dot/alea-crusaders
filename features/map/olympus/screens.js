// Pick neighbours of the map window, not of the OS primary monitor.
// Only use screens beside the map. A projector above it isn't a side desk.
export function neighbours(details){
  const center=details?.currentScreen;
  if(!center)return null;
  let left,right;
  for(const s of details.screens){
    if(s===center||!(s.availWidth>0&&s.availHeight>0)||
       s.top+s.height<=center.top||s.top>=center.top+center.height)continue;
    if(s.left+s.width<=center.left&&(!left||s.left+s.width>left.left+left.width))left=s;
    if(s.left>=center.left+center.width&&(!right||s.left<right.left))right=s;
  }
  return left&&right?{left,right}:null;
}

export function popupFeatures(screen,book){
  const size=screen?
    'left='+screen.availLeft+',top='+screen.availTop+',width='+screen.availWidth+',height='+screen.availHeight:
    'width='+(book?1240:1550)+',height=920';
  return 'popup,'+size+',resizable=yes,scrollbars=yes';
}

export function place(win,screen){
  if(!screen)return;
  try{
    win.moveTo(screen.availLeft,screen.availTop);
    win.resizeTo(screen.availWidth,screen.availHeight);
  }catch{/* Window managers may require manual placement. */}
}
