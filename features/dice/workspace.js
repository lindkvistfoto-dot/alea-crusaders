/* Keep the tray in the same navigation slot, even before the 3D module loads. */
(function(){
 const page=document.getElementById('dicePage');
 if(!page)return;
 const die='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1 22 7v10l-10 6L2 17V7ZM2 7l5 8h10l5-8M12 1 7 15l5 8 5-8ZM2 17l5-2m10 0 5 2M2 7l10-6 10 6H2"/></svg>';
 page.innerHTML=`
 <div class="dicepage">
  <div class="max-head">
   <div><p class="max-label">Alea Crusaders <b>Max</b></p><h2 id="maxTitle">Tärningslådan</h2></div>
   <span class="max-line"></span>
   <div class="max-tabs" role="group" aria-label="Visningsläge">
    <button id="maxPlay" aria-pressed="true">${die}Slå</button>
    <button id="maxVault" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 9 7 3h10l5 6-10 12zM2 9h20m-15-6 2 6 3 12 3-12 2-6m-8 6 3-6 3 6"/></svg>Valvet</button>
   </div>
  </div>
  <div class="max-layout">
   <section class="dice-subject" aria-labelledby="diceSubjectTitle" hidden>
    <span class="max-label" id="diceSubjectKind">Fritt slag</span>
    <img id="diceSubjectArt" alt="" hidden>
    <div><h3 id="diceSubjectTitle">Fritt tärningsslag</h3><p id="diceSubjectDetails"></p></div>
   </section>
   <div class="max-view">
    <div class="max-field">
     <div class="dice-tray" aria-label="Tärningsskål och släppyta"></div>
     <div class="max-halo"></div>
     <div id="dice3dHost" role="img" aria-label="Tärningar"></div>
     <div id="diceStage" hidden></div>
    </div>
    <button id="maxInspect" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M10 7v6M7 10h6"/></svg>Granska i Valvet</button>
    <p id="dice3dStatus" role="status"></p>
   </div>
   <div class="max-controls">
    <div class="max-heading">
     <h3 id="maxHeading">Fritt slag</h3><span id="maxShape"></span>
     <button id="maxClear" onclick="clearDiceSelection()">Rensa</button>
    </div>
    <div id="maxGems" role="group" aria-label="Välj ädelsten">
     <button data-gem="emerald"><i></i>Smaragd</button>
     <button data-gem="ruby"><i></i>Rubin</button>
     <button data-gem="sapphire"><i></i>Safir</button>
    </div>
    <div id="maxCollect">
     <output id="diceSelectionSummary" aria-live="polite">Inga valda tärningar</output>
     <div id="diceResult" class="dice-result" aria-live="polite"></div>
     <button id="rollDiceBtn" class="max-primary" onclick="rollSelectedDice()">${die}<span>Slå</span></button>
    </div>
    <div id="maxStudy" hidden>
     <div id="maxFace">
      <div class="max-row"><label for="maxValue" class="max-label">Utfall</label><output id="maxPair" for="maxValue"></output></div>
      <div class="max-step">
       <button id="maxPrev" aria-label="Föregående utfall">−</button>
       <input id="maxValue" aria-label="Utfall" inputmode="numeric" type="number" min="1" step="1" required>
       <button id="maxNext" aria-label="Nästa utfall">+</button>
      </div>
     </div>
     <div class="max-actions">
      <button id="maxTry">${die}Provkasta</button>
      <button id="maxAdd" class="max-primary">Lägg till i slaget</button>
     </div>
     <p>Provkast påverkar inte ditt slag, PSY eller speljournalen.</p>
    </div>
   </div>
  </div>
  <div id="maxPicker">
   <div class="max-row"><span class="max-label">Tärningar</span><span class="max-line"></span><span id="maxHint">Tryck för att lägga till eller dra till skålen för snabbslag</span></div>
   <div id="diceTypes" role="group" aria-label="Tärningsval"></div>
  </div>
 </div>`;
})();
