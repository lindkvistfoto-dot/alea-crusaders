import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect, it} from 'vitest';

const app=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
const start=app.indexOf('function renderAdventureKnownBadges(');
const render=app.slice(start,app.indexOf('\nfunction ',start));
function viewer(points){
  const group={dataset:{},innerHTML:''};
  const context={adventureKnownMarkers:points,mapView:{},$:id=>id==='adventureKnownBadges'?group:null};
  const update=runInNewContext(render+'\nrenderAdventureKnownBadges',context);
  return scale=>{
    context.mapView.scale=scale;
    update();
    return group.innerHTML;
  };
}

it('shows only questions at overview zoom and toggles captions at the displayed 40% in both directions',()=>{
  const zoom=viewer([[100,100]]);
  for(const [scale,caption] of [[.22,false],[.394,false],[.396,true],[.40,true],[1,true],[.22,false]]){
    const svg=zoom(scale);
    expect(svg).toContain('>?</text>');
    expect(svg.includes('OUTFORSKAD')).toBe(caption);
    expect(svg.includes('<rect')).toBe(caption);
  }
});

it('fits nearby questions without reserving caption space or covering a neighbour',()=>{
  const zoom=viewer([[0,0],[150,0],[0,80]]);
  expect(zoom(.22).match(/<circle/g)).toHaveLength(2);
  const close=zoom(.4);
  expect(close.match(/<circle/g)).toHaveLength(3);
  // The first caption would cover the third question. The other two fit.
  expect(close.split('</g>')[0]).not.toContain('OUTFORSKAD');
  expect(close.match(/OUTFORSKAD/g)).toHaveLength(2);
  expect(zoom(1).match(/OUTFORSKAD/g)).toHaveLength(3);
});

it('keeps both questions when only one caption fits side by side',()=>{
  const svg=viewer([[0,0],[150,0]])(.4);
  expect(svg.match(/<circle/g)).toHaveLength(2);
  expect(svg.match(/OUTFORSKAD/g)).toHaveLength(1);
});

it('updates badges when the map changes at the same zoom',()=>{
  const points=[[10,20],[11,22]];
  const zoom=viewer(points);
  expect(zoom(.4).match(/<circle/g)).toHaveLength(1);
  points.length=0;
  expect(zoom(.4)).toBe('');
});
