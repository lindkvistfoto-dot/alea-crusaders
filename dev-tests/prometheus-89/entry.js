const spell=new URLSearchParams(location.search).get('spell');
if(new URLSearchParams(location.search).get('proteus')==='136c'){
  document.querySelector('main').hidden=true;
  import('../evalin-136c/trio.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna hjälteprovet.';
  });
}else if(['orb','spirit','wall'].includes(spell)){
  document.querySelector('main').hidden=true;
  import('./spell.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna eldprovet. Ladda om sidan.';
  });
}else import('./app.js');

