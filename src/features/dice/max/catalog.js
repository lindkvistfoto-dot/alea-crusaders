// Display an already determined result, with no dependency on game state or
// network timing. The T10 keeps its 1–10 engravings outside a percentile pair.
export const sizes=[3,4,6,8,10,12,20,100];
export const stones=['emerald','ruby','sapphire'];

export function faceValues(sides,value){
  if(!sizes.includes(sides)||!Number.isInteger(value)||value<1||value>sides)
    throw new RangeError('Ogiltigt utfall för T'+sides);
  return sides===100?[Math.floor(value%100/10)*10,value%10]:[value];
}

export function shownValue(sides,values){
  if(sides===100){
    const [tens,ones]=values;
    if(values.length!==2||!Number.isInteger(tens)||tens<0||tens>90||tens%10||
       !Number.isInteger(ones)||ones<0||ones>9)throw new RangeError('Ogiltigt T100-par');
    return tens+ones||100;
  }
  if(values.length!==1)throw new RangeError('En tärning krävs');
  return faceValues(sides,values[0])[0];
}
