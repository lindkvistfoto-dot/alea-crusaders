export const panel=`<header><div><small>ALEA CRUSADERS　/　PROTEUS 132</small><h1>Strid i Kryptan</h1></div><div id="device">PixiJS 3D　·　MA01C</div></header>
<section id="pack"><label>Välj Lyra_131_Proteus.html ur 131-paketet <input type=file id="file" accept=".html"></label> Modellfilen läses bara lokalt.</section>
<section class="bar">
<label>Karta · 80°<select id="map"><option value="bas">BAS</option><option value="pixi" selected>3D</option><option value="maxi">MAX</option></select></label>
<label>Kamera 2<select id="close"><option value="off">Av</option><option value="bas">BAS</option><option value="pixi">3D</option><option value="maxi" selected>MAX</option></select></label>
<label>Kartbredd<select id="width"><option>720</option><option selected>1500</option><option>1920</option><option>2560</option></select></label>
<label>Grafik<select id="api"><option value="webgpu">WebGPU</option><option value="webgl">WebGL 2</option></select></label>
<label><input id="shadows" type=checkbox checked> Kastskuggor</label>
<button id="start" class="gold" disabled>Starta 3D</button></section>
<div class="views"><article><div id="board"></div><b id="boardTag">80°　/　Åtta figurer</b></article><article id="lens"><div id="portrait"></div><b id="lensTag">Kamera 2　/　Lyra</b></article></div>
<div class="bar"><span id="state" role="status">Välj modellfilen för att starta.</span><span id="meter"></span></div>
<fieldset id="tools" disabled>
<div class="bar"><button id="play">Spela</button><input id="time" type=range min=0 max=599 value=150 aria-label="Tid"><output id="sec">1,50 s</output>
<label>Förberedelse<select id="spell"><option value="orb">Eld</option><option value="spirit">Eldelementar</option><option value="wall">Eldväg</option><option value="none">Utan eld</option></select></label>
<label>Miljö<select id="day"><option value="night">Natt</option><option value="morning" selected>Morgon</option><option value="evening">Kväll</option></select></label>
<label><input type=checkbox checked id="torch"> Fackla</label><label>Vinkel<input id="yaw" type=range min=-105 max=105 value=12></label></div>
<div class="bar"><label>Adaptiv grafik<select id="target"><option value="0">Manuell</option><option value="60">Auto 60</option><option value="30">Auto 30</option></select></label>
<button class="gold" id="suite">Kör testserien</button><button id="single">Mät valt läge</button><button id="json" disabled>Spara JSON</button></div></fieldset>
<button id="stop" hidden>Avbryt testet</button><div id="results"></div>
<footer>Fem prov à 60 sekunder med två sekunders uppvärmning. Låt fliken vara synlig. En nivåändring högst upp aktiveras med Starta 3D. Auto byter detaljnivå per vy. BAS använder enbart kontaktskuggor. Ingen anslutning till kampanjen.</footer>`
