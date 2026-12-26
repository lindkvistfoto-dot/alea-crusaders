const spell=new URLSearchParams(location.search).get('spell');
if(['orb','spirit','wall'].includes(spell)){
  document.querySelector('main').hidden=true;
  import('./spell.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna eldprovet. Ladda om sidan.';
  });
}else import('./app.js');
