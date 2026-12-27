const spell=new URLSearchParams(location.search).get('spell');
if(new URLSearchParams(location.search).get('proteus')==='136b'){
  document.querySelector('main').hidden=true;
  import('../prometheus-136b/app.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna PROTEUS 136B.';
  });
}else if(new URLSearchParams(location.search).get('proteus')==='136'){
  document.querySelector('main').hidden=true;
  import('../prometheus-136/app.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna PROTEUS 136.';
  });
}else if(new URLSearchParams(location.search).get('proteus')==='135'){
  document.querySelector('main').hidden=true;
  import('../prometheus-135/app.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna PROTEUS 135.';
  });
}else if(new URLSearchParams(location.search).get('proteus')==='134a'){
  document.querySelector('main').hidden=true;
  import('../proteus-134a/app.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna PROTEUS 134a.';
  });
}else if(new URLSearchParams(location.search).get('proteus')==='133'){
  document.querySelector('main').hidden=true;
  import('../proteus-133/app.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna PROTEUS 133.';
  });
}else if(new URLSearchParams(location.search).get('proteus')==='132'){
  document.querySelector('main').hidden=true;
  import('../proteus-132/app.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna PROTEUS 132.';
  });
}else if(['orb','spirit','wall'].includes(spell)){
  document.querySelector('main').hidden=true;
  import('./spell.js').catch(error=>{
    console.error(error);
    document.body.textContent='Kunde inte öppna eldprovet. Ladda om sidan.';
  });
}else import('./app.js');
