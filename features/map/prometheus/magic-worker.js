// Fixed local commands only. No campaign identifiers, rows, images or tokens.
import {loadLyra} from './lyra-40.js';
import {loadFire} from './fire-41.js';
let lyra,fire;
self.onmessage=async({data})=>{
  const {serial,model}=data;
  try{
    const draw=await (model==='fire'?(fire??=loadFire()):(lyra??=loadLyra()));
    const start=performance.now(),image=draw(data);
    self.postMessage({serial,image,ms:performance.now()-start},[image]);
  }catch{self.postMessage({serial,failed:true});}
};
