// The guard goes up late, peaks just before impact, then opens as the
// attack gets through. Match the recoil/fall exactly by impact + .22.
// Sampling by the original strike clock keeps seeks identical in both views.
export function failedReach(t,beat){
  const dt=t-beat;
  if(dt<=-.82||dt>=.22)return 0;
  const x=dt<-.20?(dt+.82)/.62:(.22-dt)/.42;
  return x*x*(3-2*x);
}
