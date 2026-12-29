import {decodeElement} from './element-data.js';

self.onmessage=({data})=>{
  const model=decodeElement(data);
  self.postMessage(model,[model.V.buffer,model.indices.buffer]);
};
