// One immutable packet per asset and board, independent of GPU device.
// No Pixi objects or animation state go into the packet. Even after a
// successful read, the owner signal governs any ongoing preparation.
const boards=new WeakMap();

export async function modelData(key,signal,sharedModel,lifetime=signal,read){
  signal?.throwIfAborted();
  lifetime?.throwIfAborted();
  if(!lifetime)return read(new AbortController().signal);
  const board=sharedModel?.lyraCommon??sharedModel??lifetime;
  let jobs=boards.get(board);
  if(!jobs)boards.set(board,jobs=new Map());
  let job=jobs.get(key);
  if(!job){
    const owner=new AbortController();
    // Register the first user before a reader can throw or close the scene.
    const work=Promise.resolve().then(()=>{
      owner.signal.throwIfAborted();
      return read(owner.signal);
    });
    job={owner,users:new Map(),work};
    jobs.set(key,job);
  }
  if(!job.users.has(lifetime)){
    const request=new Promise((resolve,reject)=>{
      function release(error){
        // A cancelled reader may still fail after another slot has opened.
        if(job.users.get(lifetime)!==request)return;
        signal?.removeEventListener('abort',cancel);
        lifetime.removeEventListener('abort',cancel);
        job.users.delete(lifetime);
        if(!job.users.size){
          jobs.delete(key);
          job.owner.abort();
        }
        reject(error);
      }
      const cancel=event=>release(event.target.reason);
      if(signal!==lifetime)signal?.addEventListener('abort',cancel,{once:true});
      lifetime.addEventListener('abort',cancel,{once:true});
      job.work.then(resolve,release);
    });
    job.users.set(lifetime,request);
  }
  return job.users.get(lifetime);
}
