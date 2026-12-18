// Fixed local commands only. No campaign identifiers, rows, images or tokens.
import {loadLyra} from './lyra-40.js';
let lyra;
self.onmessage=async({data})=>{
  const {serial,model}=data;
  try{
    if(model!=='lyra')throw Error('Unknown figure');
    const draw=await (lyra??=loadLyra());
    const start=performance.now(),image=draw(data);
    self.postMessage({serial,image,ms:performance.now()-start},[image]);
  }catch{self.postMessage({serial,failed:true});}
};
