/* ARCANE dice workspace markup, mounted before the legacy roll handlers. */
(function(){
 const page=document.getElementById('dicePage');
 if(!page)return;
 page.innerHTML=`
 <div class="dicepage">
  <div class="dice-columns">
   <section class="dice-panel dice-subject" aria-labelledby="diceSubjectTitle">
    <h2 class="dice-panel-heading" id="diceSubjectKind">Fritt slag</h2>
    <img id="diceSubjectArt" class="dice-subject-art" alt="" hidden>
    <span class="dice-subject-mark" aria-hidden="true">✦</span>
    <div class="dice-subject-caption">
     <h3 id="diceSubjectTitle">Fritt tärningsslag</h3>
     <p id="diceSubjectDetails">Välj tärningar eller dra en till skålen för snabbslag.</p>
    </div>
   </section>
   <div class="dice-tray" aria-label="Tärningsskål och släppyta">
    <div id="dice3dHost" class="dice3d-host"></div>
    <div id="diceStage" class="dice-stage"></div>
   </div>
   <section class="dice-panel dice-tally" aria-labelledby="diceResultTitle">
    <h2 class="dice-panel-heading" id="diceResultTitle">Resultat</h2>
    <div id="diceResult" class="dice-result" aria-live="polite"></div>
   </section>
  </div>
  <div class="dice-controls">
   <div id="diceTypes" class="dice-types" role="group" aria-label="Tärningar"></div>
   <div class="dice-roll-actions">
    <button id="rollDiceBtn" class="btn rollbtn" type="button" onclick="rollSelectedDice()"><span aria-hidden="true">⚄</span> Rulla</button>
    <output id="diceSelectionSummary" aria-live="polite">Inga valda tärningar</output>
    <button class="btn dice-clear" type="button" onclick="clearDiceSelection()">Nollställ val</button>
   </div>
  </div>
  <div id="dice3dStatus" class="dice3d-status dice-assistive">3D-motor: laddar…</div>
 </div>
`;
})();
