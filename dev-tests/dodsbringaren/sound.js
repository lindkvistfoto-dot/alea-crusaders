// Short, deterministic mono cues. No fetch, no timers. Play buffer on user gesture.
export function foley(k,rate=24000){
  const y=new Float32Array(Math.round(rate*(k==='down'?3.26:2.08)));
  let seed=86603;
  const noise=()=>((seed=Math.imul(seed,48271)>>>0)/2147483648-1);
  function tone(at,hz,len,gain,slide=0,attack=.002){
    for(let i=0,x=at*rate|0;i<len*rate && x+i<y.length;i++){
      const t=i/rate, u=t/len;
      y[x+i]+=gain*Math.sin(2*Math.PI*t*(hz+slide*(1-Math.exp(-u*16))/(1+u*43)))*Math.exp(-u*5)*(1-Math.exp(-t/attack));
    }
  }
  function hiss(at,len,gain,damp,slow=false){
    let sample=0;
    for(let i=0,x=at*rate|0;i<len*rate&&x+i<y.length;i++){
      const u=i/(rate*len);
      sample+=(noise()-sample)*damp;
      y[x+i]+=sample*gain*(slow?Math.sin(Math.PI*u)**2:Math.exp(-u*6));
    }
  }
  function rattle(at,n,a){
    for(let i=0;i<n;i++){
      const u=i/n,dt=at+u*.285;
      hiss(dt,.047,.18*a*(1-u),.5);tone(dt,640+noise()*408,.086,.092*a*(1-u));
    }
  }
  function thud(at,level=1){
    hiss(at,.188,.35*level,.31);tone(at,99,.29,.29*level,96);tone(at+.006,64,.28,.245*level,37);
  }
  const block=k==='block'||k==='bind';
  rattle(.183,4,.465);hiss(.282,.35,.17,.13,true);thud(.625,.53);
  hiss(.577,block?.284:.512,.296,.18,true);
  hiss(.627,block?.227:.472,.213,.042,true);
  if(block){
    thud(.842);hiss(.841,.108,.41,.88);rattle(.88,6,1);
    for(const [hz,d,a] of [[229,.32,.195],[417,.39,.148],[1114,.74,.152],[1764,.561,.074],[2479,.32,.046]])
      tone(.844,hz,d,a,9);
    hiss(1.09,.29,.155,.172,true);rattle(1.4,4,.48);
  }else if(k!=='miss'){
    hiss(.955,.17,.591,.65);thud(.963,.88);rattle(.979,7,1.3);
    if(k==='down'){
      hiss(1.14,.42,.297,.25,true);thud(1.507,.573);thud(1.602,.79);
      rattle(1.486,8,1.26);hiss(1.775,.317,.36,.065,true);
      thud(2.095,1.46);hiss(2.097,.12,.43,.89);
      for(const [f,v] of [[47,.257],[95,.21],[365,.16],[849,.16],[1318,.112],[1809,.064]])
        tone(2.095,f,1.07,v,3);
      tone(2.204,849,.47,.066);hiss(2.211,.645,.123,.123,true);
    }
  }else{hiss(1.229,.321,.171,.22,true);rattle(1.51,3,.52)}
  for(const [dt,level] of [[.078,.101],[.124,.069],[.187,.055]]){
    const shift=Math.round(dt*rate);
    for(let i=shift;i<y.length;i++)y[i]+=y[i-shift]*level;
  }
  return y.map(v=>.83*Math.tanh(v*1.35));
}
