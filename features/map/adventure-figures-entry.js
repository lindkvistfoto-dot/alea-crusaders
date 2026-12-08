import {createAdventureModuleLoader} from './prepared-adventure-capability.js';

async function loadPrepared() {
  window.aleaAdventureRuntimeKind = 'prepared';
  const page = document.getElementById('mapPage');
  const mode = document.createElement('div');
  mode.id = 'adventureModeSwitch';
  mode.className = 'adventure-mode-switch';
  mode.setAttribute('role', 'group');
  mode.setAttribute('aria-label', 'Kartläge');
  mode.hidden = true;
  mode.innerHTML = '<button class="btn" type="button" data-mode="exploration" aria-pressed="true">Utforskning</button>'+
    '<button class="btn" type="button" data-mode="battle" aria-pressed="false">Strid</button>';
  page.querySelector('.mappage').prepend(mode);
  const camera = document.createElement('div');
  camera.className = 'adventure-camera-tools maptoolbar';
  camera.setAttribute('role', 'group');
  camera.setAttribute('aria-label', 'Kartkamera');
  let next = document.getElementById('mapZoomLabel').previousElementSibling;
  for (const last = document.getElementById('adventurePreview'); next;) {
    const item = next;
    next = item.nextElementSibling;
    camera.append(item);
    if (item === last) break;
  }
  page.querySelector('.mappage').prepend(camera);
  for (const [host, id] of [['mapLocationImagesPanel','adventureRoundPanel'],['mapLocationPanel','adventureOrderPanel']]) {
    const panel = document.createElement('section');
    panel.id = id;
    panel.className = 'battle-content';
    const exploration = document.getElementById(host);
    const side = document.createElement('aside');
    side.className = host==='mapLocationPanel'?'map-location-panel':'map-location-images-panel';
    exploration.before(side);
    exploration.classList.add('exploration-content');
    side.append(exploration,panel);
  }
  await import('./adventure-figures-live-beta.js');
  await import('./adventure-detail-maps.js');
  await import('./explorer-gallery.js');
  return 'prepared';
}
async function loadClassic() {
  window.aleaAdventureRuntimeKind = 'classic';
  await import('./adventure-figures.js');
  await import('./explorer-gallery.js');
  return 'classic';
}
const initialize = createAdventureModuleLoader({
  loadClassic,
  loadPrepared,
  read: (path,opts) => window.aleaReadAdventureCapability(path,opts),
  isCurrent: (campaign,scope) => window.aleaAdventureScopeCurrent?.(campaign,scope.userId)===true
});
window.aleaAdventureInitializer = initialize;
window.aleaRegisterAdventureModule?.(initialize);
