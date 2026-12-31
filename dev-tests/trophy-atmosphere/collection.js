import {stories} from '../../features/home/chronicle-issue.js';
import {verifiedHonorImageUrl} from '../../features/honors/honors-image-resolver.js';
import {addMedalArrows} from '../trophy-medal/navigation.js';

// Only this isolated preview pairs the model with the public illustration
// from the chronicle. The actual room always uses awarded wall entries.
export function previewCollection({panel,signal,setCovered}) {
  const other=stories.find(item=>item.id==='arcane-adventure-medal-svavelvinter-v1');
  const url=verifiedHonorImageUrl(other);
  if(!url)return;
  const image=new Image();
  image.alt=other.bannerTitle;
  image.className='sample-art';
  image.hidden=true;
  const heading=document.querySelector('#showcase h1');
  const original=heading.textContent;
  image.onload=()=>{
    if(signal.aborted||!image.naturalWidth)return;
    const label=panel.getAttribute('aria-label');
    panel.append(image);
    let alternative=false;
    function controls(){
      const name=alternative?original:other.bannerTitle;
      return addMedalArrows(panel,{previous:name,next:name,onStep:step});
    }
    let arrows=controls();
    function step(direction){
      alternative=!alternative;
      setCovered(alternative);
      image.hidden=!alternative;
      panel.classList.toggle('sample-flat',alternative);
      heading.textContent=alternative?other.bannerTitle:original;
      panel.setAttribute('aria-label',alternative?other.title:label);
      arrows.remove();
      arrows=controls();
      arrows.querySelector('[data-step="'+direction+'"]').focus({preventScroll:true});
    }
  };
  signal.addEventListener('abort',()=>{
    image.onload=null;
    heading.textContent=original;
  },{once:true});
  image.src=url;
}
