// Fixed screen coordinates keep the controls upright over the projected ground.
const icons={
  focus:'M3 9V3H9 M15 3H21V9 M21 15V21H15 M9 21H3V15 M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
  zoom:'M17 17L22 22 M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M7 10H13 M10 7V13',
  select:'M5 3L6 20L11 15L15 22L19 20L15 13L22 12Z',
  measure:'M3 16L16 3L21 8L8 21Z M7 12L9 14 M10 9L13 12 M13 6L15 8',
  inspect:'M2 12Q12 -2 22 12Q12 26 2 12Z M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  move:'M3 18Q6 10 15 11L15 6L22 13L15 20V15Q9 14 3 18Z M4 5L6 7L4 9L2 7Z',
  attack:'M8 13L17 4L21 3L20 7L11 16 M5 11L13 19 M8 16L3 21 M3 18L6 21',
  magic:'M12 1L14 9L22 12L14 14L12 23L10 14L2 12L10 9Z M4 3V7 M2 5H6 M20 17V21 M18 19H22',
  other:'M12 2L22 12L12 22L2 12Z M12 7V17 M7 12H17',
  gear:'M4 4L9 2Q12 9 15 2L20 4L18 11L20 19L12 22L4 19L6 11Z M6 15H18',
  target:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M12 1V8 M12 16V23 M1 12H8 M16 12H23',
  open:'M3 21H21 M5 21V4H17V21 M5 4L13 2V22L5 21Z M10 12H11',
  close:'M3 21H21 M5 21V9a7 7 0 0 1 14 0V21 M14 13H16',
  pin:'M12 22Q4 14 4 10A8 8 0 1 1 20 10Q20 14 12 22Z M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  cancel:'M5 5L19 19 M5 19L19 5'
};
export function ringLayout(count,x,y,width,height){
  const size=Math.min(334,width-16,height-16);
  if(count<1||size<290)return null;
  const clamp=(a,b)=>Math.max(8,Math.min(a-size/2,b-size-8));
  return {size,left:clamp(x,width),top:clamp(y,height),
    slots:Array.from({length:count},(_,i)=>{
      const angle=Math.PI*2*i/count;
      return [50+35*Math.sin(angle),50-35*Math.cos(angle)];
    })};
}

export function arcaneMenu(doc){
  const win=doc.defaultView;
  let dismiss;
  function open(e,build){
    dismiss?.();
    const model=build();
    if(!model?.items.length)return;
    const {items,title,subtitle}=model;
    const layout=ringLayout(items.length,e.x,e.y,win.innerWidth,win.innerHeight);
    const dialog=doc.createElement('dialog');
    const ctrl=new AbortController();
    const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:ctrl.signal});
    dialog.className='alea-arcane-wheel';
    dialog.setAttribute('aria-label',title);
    if(layout){
      const {size,left,top}=layout;
      Object.assign(dialog.style,{width:size+'px',height:size+'px',left:left+'px',top:top+'px'});
    }else dialog.classList.add('compact');
    const close=()=>{
      ctrl.abort();dialog.close();dialog.remove();dismiss=null;
    };
    dismiss=close;
    const center=doc.createElement('button');
    center.type='button';center.className='arcane-hub';center.setAttribute('aria-label','Stäng menyn');
    const heading=doc.createElement('strong'),detail=doc.createElement('small');
    heading.textContent=title;detail.textContent=subtitle||'Stäng';
    center.append(heading,detail);center.title=title+' · Stäng';
    on(center,'click',close);dialog.append(center);
    const buttons=items.map(({id,label,icon,art},i)=>{
      const b=doc.createElement('button');
      b.type='button';b.className='arcane-choice';b.dataset.choice=id;
      if(layout){
        const [left,top]=layout.slots[i];
        b.style.left=left+'%';b.style.top=top+'%';
      }
      if(art){
        const image=doc.createElement('img');image.alt='';image.src=art;b.append(image);
      }else{
        const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),path=doc.createElementNS(ns,'path');
        svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
        path.setAttribute('d',icons[icon||id]||icons.other);svg.append(path);b.append(svg);
      }
      b.append(doc.createTextNode(label));dialog.append(b);
      on(b,'click',()=>{
        // Re-resolve the exact action after any change of turn or permission.
        const fresh=build();
        const choice=fresh?.key===model.key&&fresh?.items.find(entry=>entry.id===id&&entry.label===label);
        close();
        if(choice)choice.run();
      });
      return b;
    });
    on(dialog,'keydown',event=>{
      event.stopPropagation();
      if(event.key==='Escape'){event.preventDefault();close();return;}
      const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
      if(!step)return;
      event.preventDefault();
      const i=buttons.indexOf(doc.activeElement);
      buttons[(i+step+buttons.length)%buttons.length].focus({preventScroll:true});
    });
    on(dialog,'cancel',event=>{event.preventDefault();close();});
    on(dialog,'click',event=>{if(event.target===dialog)close();});
    on(dialog,'contextmenu',event=>event.preventDefault());
    for(const event of ['resize','pagehide','blur'])on(win,event,close);
    on(doc,'visibilitychange',close);
    doc.body.append(dialog);dialog.showModal();
    buttons[0].focus({preventScroll:true});
  }
  return {open,close:()=>dismiss?.()};
}

export function rangeLabel(a,b){
  if(!a||!b)return '';
  const q=Number(a.q)-Number(b.q),r=Number(a.r)-Number(b.r);
  const steps=Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r));
  return Number.isInteger(steps)?steps+' hex':'';
}
