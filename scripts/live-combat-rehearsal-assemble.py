# Offline rehearsal only. This script is not a migration, deployment or release command.
# Run in a scratch directory containing live/ at 1b82cd8a13c687f1258fd343196005b4f49a7a43
# and dev-core/ at 31d555888b992e83f27ca0d34d3cbba6976d445b.
# Copy live-adventure-obstacles.js from this draft into live/features/map/ first.
# Only use the resulting tree with synthetic transport and Vite mode live-combat-rehearsal.
# The resulting tree must not be merged, published, or used with actual campaign data.
from pathlib import Path
import re, shutil
a=Path('live')
d=Path('dev-core')
base='features/map/'
# Use the same stand-alone Hero Class cutout in exploration and the embedded encounter.
shutil.copyfile(d/'features/combat/paper-doll-map.js',a/'features/combat/paper-doll-map.js')
files=('adventure-battle-setup.js adventure-battle-setup.css adventure-detail-maps.js adventure-encounter.js adventure-encounter-camera.js adventure-tactical-readability.js adventure-encounter-party.js adventure-mode-status.js adventure-panels.js living-hex.js adventure-hex.js adventure-figures.css campaign-figure-sources.js').split()
for n in files:
    shutil.copyfile(d/base/n,a/base/n)
s=(d/base/'adventure-figures.js').read_text()
s=s.replace("import {createObjectEditor} from './object-library.js';","import {createLegacyAdventureObstacles} from './live-adventure-obstacles.js';")
s,n=re.subn(r"""<section class="slcb-module"><button class="btn" type="button" data-objects-toggle.*?</section>""","",s,count=1)
assert n==1
s,n=re.subn(r"  const objectHost=board\.querySelector\('\[data-object-panel\]'\);\n  if\(objectHost&&v\?\.objects\)\{[\s\S]*?\n  \}\n","",s,count=1)
assert n==1
s=s.replace("if(!boardOpen)view?.objects?.closeLibrary();","")
s,n=re.subn(r"  v\.objects=createObjectEditor\([\s\S]+?viewport\.scrollIntoView\(\{block:'nearest'\}\)\}\);",'''  v.objects=createLegacyAdventureObstacles({mapId:map.id,campaignId:campaign,manager:gm,read:dbJson,
    getScale:()=>Number(v.config?.pixelsPerMeter)||Number(v.map.pixels_per_meter)||0});
  void v.objects.refresh();''',s,count=1)
assert n==1
s=s.replace('view.objects.updateScale();','')
s,n=re.subn(r"  if\(v\.objects\?\.active\)\{v\.objects\.editing\(false\);renderBoard\(v\);\}\n","",s,count=1)
assert n==1
s,n=re.subn(r"  if\(e\.target\.closest\('\[data-objects-toggle\]'\)&&view\?\.gm\)\{[\s\S]+?\n  \}\n","",s,count=1)
assert n==1
s=s.replace(" || (v.objects?.active&&viewport.contains(e.target))",'')
s,n=re.subn(r"function mountRoomObjects\(panel,area\)\{[\s\S]+?\n\}\n","",s,count=1)
assert n==1
s=s.replace(',mountRoomObjects','')
assert not any(x in s for x in ['createObjectEditor','[data-objects-toggle]','v.objects.room('])
(a/base/'adventure-figures-live-beta.js').write_text(s)
# This build flag is local-only. No URL query knob flips a production build.
(a/base/'adventure-figures-entry.js').write_text("if (import.meta.env.MODE === 'live-combat-rehearsal') {\n  const page = document.getElementById('mapPage');\n  const mode = document.createElement('div');\n  mode.id = 'adventureModeSwitch';\n  mode.className = 'adventure-mode-switch';\n  mode.setAttribute('role', 'group');\n  mode.setAttribute('aria-label', 'Kartläge');\n  mode.hidden = true;\n  mode.innerHTML = '<button class=\"btn\" type=\"button\" data-mode=\"exploration\" aria-pressed=\"true\">Utforskning</button>'+\n    '<button class=\"btn\" type=\"button\" data-mode=\"battle\" aria-pressed=\"false\">Strid</button>';\n  page.querySelector('.mappage').prepend(mode);\n  const camera = document.createElement('div');\n  camera.className = 'adventure-camera-tools maptoolbar';\n  camera.setAttribute('role', 'group');\n  camera.setAttribute('aria-label', 'Kartkamera');\n  let next = document.getElementById('mapZoomLabel').previousElementSibling;\n  for (const last = document.getElementById('adventurePreview'); next;) {\n    const item = next;\n    next = item.nextElementSibling;\n    camera.append(item);\n    if (item === last) break;\n  }\n  page.querySelector('.mappage').prepend(camera);\n  for (const [host, id] of [['mapLocationImagesPanel','adventureRoundPanel'],['mapLocationPanel','adventureOrderPanel']]) {\n    const panel = document.createElement('section');\n    panel.id = id;\n    panel.className = 'battle-content';\n    const exploration = document.getElementById(host);\n    const side = document.createElement('aside');\n    side.className = host==='mapLocationPanel'?'map-location-panel':'map-location-images-panel';\n    exploration.before(side);\n    exploration.classList.add('exploration-content');\n    side.append(exploration,panel);\n  }\n  void import('./adventure-figures-live-beta.js');\n} else {\n  void import('./adventure-figures.js');\n}\n")
p=a/'index.html'
s=p.read_text().replace('src="./features/map/adventure-figures.js"','src="./features/map/adventure-figures-entry.js"')
p.write_text(s)
# Guard the embedded entry to a matching same-origin frame source, with no
# data changes to a top-level legacy session when the local probe isn't active.
p=a/'legacy/app.js'
live=p.read_text()
dev=(d/'legacy/app.js').read_text()
fn=dev[dev.index('function adventureEncounterBootstrap('):dev.index('async function enterApp(){')]
needle='async function enterApp(){'
assert live.count(needle)==1
live=live.replace(needle,fn+needle,1)
needle="   if(typeof window.URLSearchParams==='function'&&new window.URLSearchParams(window.location?.search||'').get('view')==='trophy-room')window.openTrophyRoom?.();"
if needle not in live:
    needle=needle.strip()
assert live.count(needle)==1
private="""if(window.location?.search==='?view=adventure-encounter'&&window.parent!==window){
   let context=null;
   try{if(window.parent.location.origin===window.location.origin)context=window.parent.aleaAdventureEncounterContext?.(window);}catch{}
   const boot=context?.bootstrap?.(activeUser()?.id);
   if(boot&&context?.map&&window.aleaEnterEmbeddedEncounter){
    useAdventureEncounterBootstrap(boot);
    campaignMaps=[context.map];
    await window.aleaEnterEmbeddedEncounter();
   }
  }"""
live=live.replace(needle,needle+'\n  '+private)
p.write_text(live)
