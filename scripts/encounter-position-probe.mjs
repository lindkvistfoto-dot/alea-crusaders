// The first deadline still determines pass/fail. Only observe late clients
// before the next move can overwrite the position. Never issue another RPC.
export async function savedPosition(frame,move,start){
  const observe=async timeout=>{
    const handle=await frame.waitForFunction(({move,start})=>{
      const actor=combatants.find(row=>row.id===move.id);
      if(actor?.q===move.q&&actor.r===move.r&&Number(actor.movement_remaining)===Number(move.movement_remaining)&&
         document.querySelector('[data-token-id="'+move.id+'"]'))return Date.now()-start;
    },{move,start},{timeout});
    try{return await handle.jsonValue();}finally{await handle.dispose();}
  };
  try{return {confirmed:await observe(5500)};}
  catch(error){if(error.name!=='TimeoutError')throw error;}
  try{return {confirmed:null,late:await observe(5000)};}
  catch(error){
    if(error.name!=='TimeoutError')throw error;
    return {confirmed:null,late:null};
  }
}
