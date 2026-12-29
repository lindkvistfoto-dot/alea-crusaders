// The visual rehearsal uses the live opening camera, never a measured pass.
if(new URLSearchParams(location.search).get('plan')==='156')import('./opening.js');
else import('./app.js');
