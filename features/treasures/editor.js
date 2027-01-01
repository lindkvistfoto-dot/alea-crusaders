import './editor.css';

const kinds = {
  coin: ['Mynt', 999999], jewel: ['Juvel', 9999], weapon: ['Vapen', 100],
  artifact: ['Magisk artefakt', 1], equipment: ['Utrustning', 9999], item: ['Föremål', 9999],
};
const coins = {GM:'Guldmynt (GM)', SM:'Silvermynt (SM)', KM:'Kopparmynt (KM)'};
const catalogs = {
  weapon: 'rule_weapons?select=id,name',
  equipment: 'rule_shop_items?select=id,name&active=eq.true&purchase_kind=eq.equipment',
  artifact: 'rule_magic_artifacts?select=id,name&active=eq.true',
};

// Only send the editable definition. Remaining quantities, registry snapshots
// and the award history belong to the server.
export function treasurePayload({name, description, location_id, event_id, items}) {
  name = name.trim();
  description = description.trim();
  if (!name || name.length > 160 || description.length > 2000) throw Error('Kontrollera namn och beskrivning.');
  if (!location_id) throw Error('Välj ett rum för skatten.');
  if (!items.length || items.length > 100) throw Error('Lägg till mellan 1 och 100 rader.');
  return {name, description, location_id, event_id:event_id || null, items:items.map((row,i) => {
    const {kind, catalog_id, currency} = row;
    const quantity = Number(row.quantity);
    const fail = message => { throw Error('Rad ' + (i+1) + ' · ' + message); };
    if (!Object.hasOwn(kinds,kind)) fail('Okänd typ av föremål.');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > kinds[kind][1]) fail('Kontrollera antalet.');
    if (kind === 'coin') {
      if (!Object.hasOwn(coins,currency)) fail('Välj ett myntslag.');
      return {kind,quantity,currency};
    }
    if (Object.hasOwn(catalogs,kind)) {
      if (!catalog_id) fail('Välj en post i registret.');
      return {kind,quantity,catalog_id};
    }
    const item = {kind,quantity,name:row.name.trim()};
    if (!item.name || item.name.length > 160) fail('Ange ett namn.');
    for (const [key,max] of [['value_sm',99999999],['bep',9999]]) {
      if (row[key] == null || row[key] === '') continue;
      const n = Number(row[key]);
      if (!Number.isFinite(n) || n < 0 || n > max || Number(n.toFixed(2)) !== n) fail('Kontrollera värde och BEP.');
      item[key] = n;
    }
    return item;
  })};
}

function button(text, action) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'btn';
  el.textContent = text;
  el.onclick = action;
  return el;
}

export async function editTreasure({treasure = {}, locations, events, save, valid}) {
  if (!valid()) return false;
  const admin = !!activeUser()?.admin;
  const dialog = document.createElement('dialog');
  dialog.className = 'treasure-editor';
  dialog.setAttribute('aria-labelledby','treasureTitle');
  dialog.innerHTML = `<form>
    <div class="te-body">
      <h2 id="treasureTitle"></h2>
      <p>Gruppen ser namnet, beskrivningen och innehållet först när SL tilldelar skatten.</p>
      <label>Namn<input name="name" required maxlength="160" placeholder="Kistan under altaret" autofocus></label>
      <div class="te-links">
        <label>Rum<select name="location_id" required></select></label>
        <label>Händelse<select name="event_id"><option value="">Ingen koppling</option></select></label>
      </div>
      <p class="te-event">SL delar ut skatten manuellt även när en händelse är kopplad.</p>
      <label>Beskrivning för gruppen<textarea rows="2" name="description" maxlength="2000" placeholder="Valfritt"></textarea></label>
      <h3>Innehåll</h3>
      <div class="te-rows"></div>
      <div class="te-add" role="group" aria-label="Lägg till i skatten"></div>
    </div>
    <div class="te-actions">
      <div role="alert"></div>
      <button type="button" class="btn">Avbryt</button>
      <button type="submit" class="btn primary">Spara skatt</button>
    </div>
  </form>`;
  const form = dialog.querySelector('form'), fields = form.elements;
  const rows = form.querySelector('.te-rows'), tools = form.querySelector('.te-add');
  const alert = form.querySelector('[role=alert]'), submit = form.querySelector('[type=submit]');
  dialog.querySelector('h2').textContent = treasure.id ? 'Redigera skatt' : 'Ny skatt';
  const nameInput = fields.name;
  nameInput.value = treasure.name || '';
  fields.description.value = treasure.description || '';
  fields.location_id.add(new Option(locations.length ? 'Välj rum' : 'Skapa först ett rum under Platser',''));
  for (const {name,id} of locations) fields.location_id.add(new Option(name,id));
  for (const {name,id} of events) fields.event_id.add(new Option(name,id));
  fields.location_id.value = treasure.location_id || '';
  fields.event_id.value = treasure.event_id || '';
  fields.event_id.onchange = () => { form.querySelector('.te-event').hidden = !fields.event_id.value; };
  fields.event_id.onchange();
  if (!locations.length) submit.disabled = true;

  // Load each registry on demand, once per dialog. A failed request can be retried.
  const requests = new Map();
  async function fillCatalog(select, item) {
    const {kind,catalog_id} = item;
    select.replaceChildren(new Option('Läser registret…',''));
    try {
      if (!requests.has(kind)) requests.set(kind, dbJson(catalogs[kind]+'&order=name.asc',{signal:AbortSignal.timeout(10000)}));
      const choices = await requests.get(kind);
      if (!select.isConnected || !valid()) return;
      select.replaceChildren(new Option(choices.length ? 'Välj ur registret' : 'Inga tillgängliga poster',''));
      for (const {id,name} of choices) select.add(new Option(name,id));
      if (catalog_id) {
        select.value = catalog_id;
        if (!select.value) select.add(new Option(item.name+' (saknas i registret)','',false,true));
      }
    } catch {
      requests.delete(kind);
      if (!select.isConnected || !valid()) return;
      select.replaceChildren(new Option('Kunde inte läsa registret',''));
      const retry = button('Försök igen', () => { retry.remove(); void fillCatalog(select,item); });
      retry.classList.add('te-retry');
      select.parentElement.after(retry);
    }
  }

  function add(item, focus = false) {
    if (!valid()) return dialog.close();
    if (rows.childElementCount >= 100) { alert.textContent = 'En skatt kan ha högst 100 rader.'; return; }
    const {kind} = item, [title,max] = kinds[kind];
    const row = document.createElement('fieldset');
    row.dataset.kind = kind;
    function field(label, key, props = {}) {
      const wrap = document.createElement('label');
      const control = document.createElement(key === 'currency' || key === 'catalog_id' ? 'select' : 'input');
      Object.assign(control,{name:key,required:true},props);
      wrap.append(label,control);
      row.append(wrap);
      return control;
    }
    if (kind === 'coin') {
      const select = field('Myntslag','currency');
      for (const [key,label] of Object.entries(coins)) select.add(new Option(label,key));
      select.value = item.currency || 'SM';
    } else if (Object.hasOwn(catalogs,kind)) {
      const select = field(title,'catalog_id');
      if (kind === 'artifact' && !admin) select.add(new Option(item.name,item.catalog_id));
      else void fillCatalog(select,item);
    } else {
      row.className = 'te-custom';
      field(title,'name',{maxLength:160,value:item.name || '',placeholder:kind === 'jewel' ? 'Rubin' : 'Bronsnyckel'});
      const optional = {type:'number',inputMode:'decimal',min:0,step:0.01,required:false,placeholder:'Valfritt'};
      field('SM per styck','value_sm',{...optional,max:99999999,value:item.value_sm ?? ''});
      field('BEP per styck','bep',{...optional,max:9999,value:item.bep ?? ''});
    }
    field('Antal','quantity',{type:'number',inputMode:'numeric',min:1,max,readOnly:max === 1,value:item.quantity ?? 1});
    const remove = button('×', () => { row.remove(); alert.textContent = ''; });
    remove.setAttribute('aria-label','Ta bort rad · '+title);
    row.append(remove);
    rows.append(row);
    if (focus) row.elements[0].focus();
  }

  for (const [kind,[title]] of Object.entries(kinds)) {
    if (kind !== 'artifact' || admin) tools.append(button('+ '+title, () => add({kind},true)));
  }
  for (const item of treasure.items || []) add(item);
  const values = row => Object.fromEntries([...row.elements].filter(el=>el.name).map(el=>[el.name,el.value]));
  form.onsubmit = async event => {
    event.preventDefault();
    if (form.inert || !valid()) return;
    alert.textContent = '';
    try {
      const payload = treasurePayload({
        name:nameInput.value, description:fields.description.value,
        location_id:fields.location_id.value, event_id:fields.event_id.value,
        items:[...rows.children].map(row=>({kind:row.dataset.kind,...values(row)})),
      });
      form.inert = true;
      submit.textContent = 'Sparar…';
      await save(payload);
      dialog.close('saved');
    } catch (error) {
      if (!valid()) dialog.close();
      else alert.textContent = error.message || 'Kunde inte spara skatten.';
    } finally {
      form.inert = false;
      submit.textContent = 'Spara skatt';
    }
  };
  dialog.oncancel = event => { if (form.inert) event.preventDefault(); };
  form.querySelector('.te-actions [type=button]').onclick = () => dialog.close();
  document.body.append(dialog);
  dialog.showModal();
  const guard = setInterval(() => { if (!valid() || admin !== !!activeUser()?.admin) dialog.close(); },500);
  return new Promise(resolve => {
    dialog.onclose = () => {
      clearInterval(guard);
      dialog.remove();
      resolve(dialog.returnValue === 'saved');
    };
  });
}
