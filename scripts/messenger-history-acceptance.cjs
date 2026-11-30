const assert=require('node:assert/strict');

// Exercise large histories deterministically with the production renderer and receipt observer.
module.exports=async function verifyHistory(browser,url){
  const p=await browser.newPage({viewport:{width:390,height:740}});
  try {
    await p.goto(url);
    await p.evaluate(async()=>{
      const {createPersonDetails}=await import('../../features/party/person-details.js');
      const root=document.createElement('section');
      root.id='messengerHistoryAcceptance';
      root.style.cssText='display:flex;flex-direction:column;position:fixed;inset:50px 10px;background:#201b16;color:white;z-index:9000';
      document.body.append(root);
      const msgs=Array.from({length:140},(_,i)=>({seq:i+1,sender_id:'other',body:'Kartblad '+(i+1),unread:i>=74,
        created_at:new Date(2026,0,1,14,i).toISOString(),recipients:1,delivered:1,seen:0}));
      const seen=[],requests=[],listeners=new Set();let open=true;
      const api={user:'me',identity:id=>({owner:id,name:'Astrid',channel:id==='GROUP'?'GROUP':undefined}),totalUnread:()=>0,ready:async()=>{},
        info:()=>({first_unread:msgs.find(m=>m.unread)?.seq,latest:msgs.at(-1).seq}),
        history(peer,{before,after,from,until,limit=35}){
          const list=msgs.filter(m=>(!before||m.seq<before)&&(!after||m.seq>after)&&(!from||m.seq>=from)&&(!until||m.seq<=until));
          return from||after?list.slice(0,limit):list.slice(-limit);
        },
        mark(peer,ids){seen.push(...ids);for(const m of msgs)if(ids.includes(m.seq))m.unread=false},
        listen(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
        send(peer,text,id){requests.push(id);if(requests.length===1)throw Error('Offline');add(text,'me')}
      };
      function add(body,sender_id='other'){
        msgs.push({...msgs.at(-1),seq:msgs.at(-1).seq+1,body,sender_id});
        for(const f of listeners)f();
      }
      const view=createPersonDetails(root,{inbox:api});
      view.select({owner:'a',name:'Astrid'},{mode:'GROUP'});view.setVisible(true);
      window.messengerProof={root,seen,requests,add,view,open};
    });
    const pane=p.locator('#messengerHistoryAcceptance');
    const history=pane.locator('.party-page');
    await p.waitForFunction(()=>window.messengerProof.seen.includes(75));
    const first=await p.evaluate(()=>[...window.messengerProof.seen]);
    assert.ok(!first.includes(109) && !first.includes(140),'Off-screen letters remain unread');
    const y=()=>history.evaluate(el=>el.scrollTop);
    await history.evaluate(el=>{el.scrollTop=50}); const pos=await y();
    await p.evaluate(()=>window.messengerProof.add('<b>Synlig som text</b>'));
    await pane.getByRole('button',{name:'Nya meddelanden ↓'}).waitFor();
    assert.ok(Math.abs(await y()-pos)<2,'Updates preserve the reading position');
    const marker=history.getByText('Kartblad 40',{exact:true});
    const anchorBefore=await marker.evaluate(el=>{
      const pane=el.closest('.party-page');pane.scrollTop=0;
      return el.getBoundingClientRect().top-pane.getBoundingClientRect().top;
    });
    await history.getByText('Kartblad 5',{exact:true}).waitFor();
    const anchorAfter=await marker.evaluate(el=>el.getBoundingClientRect().top-el.closest('.party-page').getBoundingClientRect().top);
    assert.ok(Math.abs(anchorAfter-anchorBefore)<2,'Prepending retained the scroll anchor');
    await pane.getByRole('button',{name:'Nya meddelanden ↓'}).click();
    await history.getByText('<b>Synlig som text</b>',{exact:true}).waitFor();
    assert.equal(await history.locator('p b').count(),0);
    const field=pane.getByRole('textbox');await field.fill('Testar igen');await pane.getByRole('button',{name:'Skicka',exact:true}).click();
    await pane.getByText(/Kunde inte skickas/).waitFor();
    await pane.getByRole('button',{name:'Skicka',exact:true}).click();
    await history.getByText('Testar igen',{exact:true}).waitFor();
    const ids=await p.evaluate(()=>window.messengerProof.requests);
    assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);
    await p.evaluate(()=>window.messengerProof.view.select({owner:'a',name:'Astrid'},{refreshPerson:true}));
    assert.equal(await pane.locator('[data-mode=GROUP]').getAttribute('aria-pressed'),'true');
    assert.ok(await history.getByText('Testar igen',{exact:true}).count());
    await p.evaluate(()=>window.messengerProof.view.setVisible(false));
    await p.evaluate(()=>window.messengerProof.add('Dold'));
    assert.ok(!await history.getByText('Dold',{exact:true}).count());
    // Enter an old inbox section outside the latest window, including unread in a different section.
    await p.evaluate(()=>{
      const v=window.messengerProof.view;
      v.select({owner:'a',name:'Astrid'},{mode:'GROUP',section:{first_seq:12,first_unread:17}});
      v.setVisible(true);
    });
    await history.getByText('Kartblad 17',{exact:true}).waitFor();
    const inViewport=el=>{
      const a=el.getBoundingClientRect(),b=el.closest('.party-page').getBoundingClientRect();
      return a.top>=b.top && a.bottom<=b.bottom;
    };
    assert.ok(await history.getByText('Kartblad 17',{exact:true}).evaluate(inViewport));
    await pane.getByRole('button',{name:'Till senaste brevet ↓'}).waitFor();
    await history.evaluate(el=>{el.scrollTop=el.scrollHeight});
    await history.getByText('Kartblad 60',{exact:true}).waitFor({state:'attached'});
    await history.evaluate(el=>{el.scrollTop=0});
    await history.getByText('Kartblad 1',{exact:true}).waitFor();
    assert.ok(await history.getByText('Kartblad 1',{exact:true}).evaluate(inViewport));
  }finally{await p.close()}
};
