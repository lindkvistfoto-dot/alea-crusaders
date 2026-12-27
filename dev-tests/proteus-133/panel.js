export const panel=`<header><div><small>ALEA CRUSADERS　/　PROTEUS 133</small><h1>Kryptan · Kamera 2</h1></div><div id="device">PixiJS 3D　·　MA01C</div></header>
<section id="pack"><label>Välj Lyra_131_Proteus.html ur 131-paketet <input type=file id="file" accept=".html"></label> Modellfilen läses bara lokalt.</section>
<section class="bar">
<label>Karta · 80°<select id="map"><option value="bas">BAS</option><option value="pixi">3D</option><option value="opt" selected>MAX optimerad</option><option value="maxi">MAX fri</option><option value="auto">Auto 60</option><option value="swap">Bytestest</option></select></label>
<label>Kamera 2<select id="close"><option value="off">Av</option><option value="bas">BAS</option><option value="pixi">3D</option><option value="maxi" selected>MAX</option></select></label>
<label>Kartbredd<select id="width"><option>720</option><option selected>1500</option><option>1920</option><option>2560</option></select></label>
<label>Grafik<select id="api"><option value="webgpu">WebGPU</option><option value="webgl">WebGL 2</option></select></label>
<label><input id="shadows" type=checkbox checked> Kastskuggor</label>
<button id="start" class="gold" disabled>Starta 3D</button></section>
<div class="views"><article><div id="board"></div><b id="boardTag">80°　/　Åtta figurer</b></article><article id="lens"><div id="portrait"></div><b id="lensTag">Kamera 2　/　Lyra</b></article></div>
<div class="bar"><span id="state" role="status">Starta 3D för att förbereda vyerna.</span><span id="meter"></span></div>
<fieldset id="tools" disabled>
<div class="bar"><button id="play">Spela</button><input id="time" type=range min=0 max=599 value=150 aria-label="Tid"><output id="sec">1,50 s</output>
<label>Förberedelse<select id="spell"><option value="orb">Eld</option><option value="spirit">Eldelementar</option><option value="wall">Eldväg</option><option value="none">Utan eld</option></select></label>
<label>Miljö<select id="day"><option value="night">Natt</option><option value="morning" selected>Morgon</option><option value="evening">Kväll</option></select></label>
<label><input type=checkbox checked id="torch"> Fackla</label><label>Vinkel <output id="deg">−8°</output><input id="yaw" type=range min=-105 max=105 value=-8></label></div>
<div class="bar"><label>Mättid<select id="duration"><option value="60">60 s</option><option value="15">15 s · snabbprov</option></select></label>
<button class="gold" id="suite">Kör testserien</button><button id="single">Mät valt läge</button><button id="json" disabled>Spara JSON</button></div></fieldset>
<button id="stop" hidden>Avbryt testet</button><div id="results"></div>
<footer>Åtta prov · 1500, 1920 och 2560 px. Låt fliken vara synlig. Auto 60 kalibrerar före spel och prioriterar Kamera 2. MAX fri är referensen från 132. Ändringar i övre raden aktiveras med Starta 3D. BAS har bara kontaktskuggor.</footer>`
