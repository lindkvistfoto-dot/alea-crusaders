import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

it('places one set of camera controls after the viewport and keeps the mode selector outside the tactical frame',()=>{
 const code=read('features/map/adventure-figures.js');
 const marker=code.slice(code.indexOf("const cameraDock=document.createElement"),code.indexOf("const desktopModes="));
 const toolbar={},modeSwitch={},order=[];
 const dock={append:node=>order.push(['dock',node])};
 const mappage={prepend:node=>order.push(['top',node])};
 const viewport={after:node=>order.push(['after-map',node])};
 runInNewContext(marker,{document:{createElement:()=>dock},page:{querySelector:s=>s==='.mappage'?mappage:toolbar},modeSwitch,viewport});
 expect(order).toEqual([['dock',toolbar],['after-map',dock],['top',modeSwitch]]);
 const html=read('index.html');
 expect(html.match(/id="adventureModeSwitch"/g)).toHaveLength(1);
 expect(html.match(/class="adventure-camera-tools maptoolbar"/g)).toHaveLength(1);
});
it('adds a desktop mode rail without changing the iframe’s three map tracks or hiding the camera toolbar',()=>{
 const css=read('features/map/adventure-figures.css');
 const camera=read('features/map/adventure-encounter-camera.js');
 expect(css).toContain('> #partyRail.party-adventure');
 expect(css).toContain('var(--adventure-mode-stack-height,180px)');
 expect(css).toContain('grid-template-areas:"images map info"');
 expect(css).toContain('map-active.avif');
 expect(css).toContain('combat-active.avif');
 expect(css).toContain(':not(#mapViewport,.adventure-camera-dock,.adventure-transition)');
 expect(css).toContain('margin-block-end:var(--encounter-camera-space,0px)');
 expect(camera).toContain('style.gridTemplateColumns');
 expect(camera).toContain("root.style.setProperty('--encounter-camera-space',(cameraDock?.offsetHeight||0)+'px')");
});
it('makes the parent the sole page scroll owner without collapsing combat content',()=>{
 const css=read('features/map/adventure-figures.css');
 const encounter=read('features/map/adventure-encounter.js');
 expect(css).toMatch(/html\.adventure-encounter-document,\s*html\.adventure-encounter-document body\s*\{overflow:clip;min-height:0\}/);
 expect(css).toContain('height:var(--encounter-height,100%)');
 expect(encounter).toContain("document.documentElement.classList.add('adventure-encounter-document')");
 expect(encounter).toContain('new ResizeObserver(layout)');
});
