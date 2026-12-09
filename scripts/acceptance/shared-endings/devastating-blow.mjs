// Hold a real SL close uncommitted until PostgreSQL reports that a second caller is waiting on its lock.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';

export async function concurrentClose(container,database,sql,gm,fight,reason) {
  const cmd = "select public.combat_finish_and_recover_with_reason('"+fight+"',false,85,'"+reason+"');";
  function client(name) {
    const child=spawn('docker',['--host=unix:///var/run/docker.sock','exec','-i',container,'psql','-U','postgres','-d',database,'-XqAt','-v','ON_ERROR_STOP=1']);
    let output='',errors='';
    child.stdout.on('data',chunk=>{output+=chunk});
    child.stderr.on('data',chunk=>{errors+=chunk});
    const done=once(child,'close').then(([code])=>({code,output,errors}));
    child.stdin.write("set role authenticated; set request.jwt.claim.sub='"+gm+"';set application_name='"+name+"';\n");
    return {child,done,output:()=>output};
  }
  async function until(test,description) {
    const deadline=Date.now()+10000;
    while(!test()) {
      if(Date.now()>deadline)throw Error(description);
      await wait(25);
    }
  }
  const first=client('blow-first');
  try {
    first.child.stdin.write('begin;'+cmd+'\n\\echo CLOSE_PENDING\n');
    await until(()=>first.output().includes('CLOSE_PENDING'),'First close did not acquire the combat');
    const second=client('blow-second');
    second.child.stdin.end(cmd+'\n');
    await until(()=>sql("select exists(select from pg_stat_activity where application_name='blow-second' and wait_event_type='Lock');")==='t','Second close never waited for the first');
    assert.equal(sql("select count(*) from honor_grants where devastating_blow_combat_id='"+fight+"';"),'0');
    first.child.stdin.end('commit;\n');
    for (const result of await Promise.all([first.done,second.done])) assert.equal(result.code,0,result.errors);
  } finally {
    if(!first.child.stdin.writableEnded) first.child.stdin.end('rollback;\n');
  }
}
