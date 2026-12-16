import { orderMessage } from './order-messages.js';
import { bookableQuantity, tallinnDate as today } from './availability.js';

const brand = document.querySelector('.brand');
const main = document.querySelector('#main');
const nav = document.querySelector('#nav');
const dialog = document.querySelector('#detail');
const logout = document.querySelector('#logout');
const notice = document.querySelector('#notice');

const labels = { packing: 'Pakkimata', ready: 'Pakitud', out: 'Väljas', returned: 'Tagastatud' };
const next = { packing: ['ready', 'Märgi pakituks'], ready: ['out', 'Kinnita väljastus'], out: ['returned', 'Kinnita tagastus'] };
const methods = { invoice: 'Arvega', cash: 'Sularahas', card: 'Kaardimakse' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const cash = cents => new Intl.NumberFormat('et', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const fmt = value => new Intl.DateTimeFormat('et', { day: 'numeric', month: 'short', timeZone: 'Europe/Tallinn' }).format(new Date(value));
const status = order => `<span class="pill ${order.stage}">${labels[order.stage]}</span>`;
const option = (value, label, selected) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
const options = (values, selected) => Object.entries(values).map(([key, value]) => option(key, value, selected)).join('');
const icon = (path, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const plus = icon('<path d="M12 5v14M5 12h14"/>');
const arrow = icon('<path d="M4 12h15m-6-6 6 6-6 6"/>');
const box = icon('<path d="m3 7 9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10m-5-16 10 4"/>', 25);
const shirt = icon('<path d="m8 4-5 3 2 5 3-1v9h8v-9l3 1 2-5-5-3c0 3-8 3-8 0Z"/>', 34);
const calendar = icon('<rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 3v6m8-6v6M4 11h16"/>', 18);

let session = {};
let state;
let filters = { query: '', stage: '', method: '', paid: '', sort: 'pickup' };
let itemQuery = '';
let noticeTimer;

async function api(action, data) {
  const response = await fetch('/api/' + action, data === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { code: response.status });
  return result;
}

function announce(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 4000);
}

function showLogin() {
  brand.querySelector('img')?.remove();
  brand.classList.remove('with-logo');
  nav.hidden = true;
  logout.hidden = true;
  main.innerHTML = `<div class="login-layout"><section class="login-card">
    <h1>Logi sisse</h1><p class="sub">Ava Kostüümirendi tellimused ja laoseis.</p>
    <form id="login"><label>E-posti aadress<input type="email" name="email" autocomplete="username" required ${session.demo ? 'value="haldus@example.invalid"' : ''}></label>
    <label>Parool<input type="password" name="password" autocomplete="current-password" required ${session.demo ? 'value="Kostuumirent2026!"' : ''}></label>
    <p role="alert" class="form-error">${session.available ? '' : 'Halduskonto või andmehoidla pole seadistatud.'}</p>
    <button class="primary" ${session.available ? '' : 'disabled'}>Logi sisse ${arrow}</button></form>
  </section></div>`;
  main.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    runForm(form, async () => {
      await api('login', Object.fromEntries(new FormData(form)));
      state = await api('state');
      render();
    });
  });
}

async function runForm(form, task) {
  const error = form.querySelector('[role=alert]');
  const buttons = [...form.querySelectorAll('button[type=submit], button:not([type])')].filter(button => !button.disabled);
  for (const button of buttons) button.disabled = true;
  error.textContent = '';
  try {
    await task();
  } catch (failure) {
    if (failure.code === 401 && form.id !== 'login') {
      dialog.close();
      state = undefined;
      showLogin();
      announce('Seanss aegus. Logi uuesti sisse.');
    } else {
      error.textContent = failure.message;
      if (failure.code === 409) {
        try {
          state = await api('state');
        } catch { /* Leave the conflict message visible. */ }
      }
    }
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

const itemsOn = order => order.lines.map(line => {
  const item = state.items.find(record => record.id === line.id);
  return `${line.qty > 1 ? line.qty + ' × ' : ''}${item?.name ?? 'Ese'}`;
}).join(', ');

const matching = (value, query) => value.toLocaleLowerCase('et').includes(query.toLocaleLowerCase('et').trim());
const available = item => {
  const count = stage => state.orders.filter(order => order.stage === stage)
    .flatMap(order => order.lines).filter(line => line.id === item.id).reduce((sum, line) => sum + line.qty, 0);
  const out = count('out');
  const packed = count('ready');
  return { out, packed, inStock: item.quantity - out };
};

function render() {
  if (!state) return;
  if (!brand.querySelector('img')) {
    const logo = new Image(132, 74);
    logo.alt = '';
    logo.src = '/api/brand';
    logo.addEventListener('load', () => {
      if (logo.isConnected) brand.classList.add('with-logo');
    });
    logo.addEventListener('error', () => logo.remove());
    brand.prepend(logo);
  }
  const stock = location.hash === '#ladu';
  nav.hidden = false;
  logout.hidden = false;
  nav.querySelectorAll('a').forEach(link => {
    if ((link.hash === '#ladu') === stock) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  main.innerHTML = stock ? inventory() : dashboard();
  if (stock) {
    main.querySelector('#item-search').addEventListener('input', event => {
      itemQuery = event.target.value;
      main.querySelector('#item-grid').innerHTML = itemCards();
    });
  } else {
    main.querySelector('#filters').addEventListener('input', event => {
      filters[event.target.name] = event.target.value;
      drawRows();
    });
    drawRows();
  }
}

function dashboard() {
  const out = state.orders.filter(order => order.stage === 'out').sort((a, b) => a.due.localeCompare(b.due));
  const packing = state.orders.filter(order => order.stage === 'packing').sort((a, b) => a.pickup.localeCompare(b.pickup));
  const urgent = packing.filter(order => order.pickup <= today()).length;
  return `<div class="page-title"><div><p class="date-line">${calendar}${new Intl.DateTimeFormat('et', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Europe/Tallinn' }).format(new Date())}</p><h1>Tellimused</h1></div>
    <button class="primary" data-action="new-order">${plus} Uus tellimus</button></div>
  <section class="out-section" aria-labelledby="out-title"><div class="section-title"><h2 id="out-title">Praegu väljas</h2><span class="count">${out.length}</span></div>
  ${out.length ? `<div class="return-grid">${out.map(order => {
    const due = order.due < today() ? 'Üle tähtaja' : order.due === today() ? 'Tagastus täna' : 'Tagastus ' + fmt(order.due);
    const tone = order.due < today() ? 'late' : order.due === today() ? 'due' : '';
    return `<button class="return-card ${tone}" data-action="return" data-id="${esc(order.id)}">
      <span class="return-top"><span class="pill">${due}</span><span class="order-id">#${order.number}</span></span>
      <span class="return-middle"><strong>${esc(order.name)}</strong><span class="return-items">${esc(itemsOn(order))}</span>
        <span class="return-payment"><b class="${order.paid ? 'paid' : 'unpaid'}">${order.paid ? 'Makstud' : 'Maksmata'}</b> · ${methods[order.method]}</span>
      </span>
      <span class="return-bottom"><span>Märgi tagastus</span>${arrow}</span></button>`;
  }).join('')}</div>` : '<p class="empty">Ükski tellimus pole praegu väljas.</p>'}</section>
  ${packing.length ? `<section class="packing-banner"><span class="packing-icon">${box}</span><div><h2>${packing.length} ${packing.length === 1 ? 'tellimus ootab' : 'tellimust ootab'} pakkimist</h2><p>${urgent ? `${urgent} ${urgent === 1 ? 'väljastus' : 'väljastust'} on täna või üle aja` : 'Järgmine väljastus ' + fmt(packing[0].pickup)}</p></div><button class="quiet" data-action="packing-filter">Vaata pakkimata ${arrow}</button></section>` : ''}
  <section class="orders" aria-labelledby="all-title"><div class="section-title"><h2 id="all-title">Kõik tellimused</h2><span class="count" id="total"></span></div>
    <div class="filters" id="filters"><label>Otsi klienti või eset<input type="search" name="query" placeholder="Nimi, ese või tellimuse nr" value="${esc(filters.query)}"></label>
    <label>Olek<select name="stage">${option('', 'Kõik olekud', filters.stage)}${options(labels, filters.stage)}</select></label>
    <label>Makseviis<select name="method">${option('', 'Kõik makseviisid', filters.method)}${options(methods, filters.method)}</select></label>
    <label>Makse seis<select name="paid">${option('', 'Kõik makseseisud', filters.paid)}${options({ yes: 'Makstud', no: 'Maksmata' }, filters.paid)}</select></label>
    <label>Sorteeri<select name="sort">${options({ pickup: 'Väljastuskuupäev', due: 'Tagastuskuupäev', stage: 'Tellimuse olek', method: 'Makseviis', paid: 'Makse seis', newest: 'Uusimad enne' }, filters.sort)}</select></label>
    </div><div class="table-wrap" id="order-results"></div></section>`;
}

function drawRows() {
  const results = state.orders.filter(order =>
    (!filters.stage || order.stage === filters.stage) && (!filters.method || order.method === filters.method) &&
    (!filters.paid || order.paid === (filters.paid === 'yes')) &&
    matching([order.name, order.email, order.phone, itemsOn(order), '#' + order.number].join(' '), filters.query));
  const sorters = {
    pickup: (a, b) => a.pickup.localeCompare(b.pickup), due: (a, b) => a.due.localeCompare(b.due),
    stage: (a, b) => Object.keys(labels).indexOf(a.stage) - Object.keys(labels).indexOf(b.stage),
    method: (a, b) => methods[a.method].localeCompare(methods[b.method], 'et'),
    paid: (a, b) => Number(a.paid) - Number(b.paid), newest: (a, b) => b.number - a.number
  };
  results.sort(sorters[filters.sort]);
  main.querySelector('#total').textContent = results.length;
  main.querySelector('#order-results').innerHTML = results.length ? `<table>
    <thead><tr><th scope="col">Tellimus ja klient</th><th scope="col">Väljastus / tagastus</th><th scope="col">Olek</th><th scope="col">Makse</th><th scope="col"><span class="sr-only">Ava tellimus</span></th></tr></thead>
    <tbody>${results.map(order => `<tr>
      <td><button class="row-link" data-action="order" data-id="${esc(order.id)}"><strong>${esc(order.name)}</strong><small>#${order.number} · ${esc(itemsOn(order))}</small></button></td>
      <td>${fmt(order.pickup)} – ${fmt(order.due)}</td><td>${status(order)}</td>
      <td><strong class="${order.paid ? 'paid' : 'unpaid'}">${order.paid ? 'Makstud' : 'Maksmata'}</strong><small>${methods[order.method]}</small></td>
      <td><button class="icon-button" aria-label="Ava tellimus ${order.number}" data-action="order" data-id="${esc(order.id)}">${arrow}</button></td>
    </tr>`).join('')}</tbody></table>` : '<p class="empty">Tellimusi ei leitud.</p>';
}

function image(item) {
  if (!item?.image) return shirt;
  const src = item.image.startsWith('data:') ? item.image : '/api/photo?id=' + encodeURIComponent(item.image);
  return `<img src="${esc(src)}" alt="" loading="lazy">`;
}

function inventory() {
  return `<div class="page-title"><div><h1>Esemed ja ladu</h1><p class="sub">Vaata, mis on kohal, pakitud või kliendi käes.</p></div>
    <button class="primary" data-action="new-item">${plus} Lisa ese</button></div>
    <label class="item-search">Otsi ladu<input id="item-search" type="search" value="${esc(itemQuery)}" placeholder="Ese või suurus"></label>
    <section class="inventory-grid" id="item-grid" aria-label="Riideesemed">${itemCards()}</section>`;
}

function itemCards() {
  const list = state.items.filter(item => matching(item.name + ' ' + item.size, itemQuery)).sort((a, b) => a.name.localeCompare(b.name, 'et'));
  return list.length ? list.map(item => {
    const { out, packed, inStock } = available(item);
    return `<button class="item-card" data-action="item" data-id="${esc(item.id)}"><span class="item-image">${image(item)}</span>
      <span class="item-body"><strong>${esc(item.name)}</strong><span>${esc(item.size)} · ${cash(item.price)}</span>
      <span class="stock-line"><span class="pill ${inStock ? 'returned' : 'packing'}">Laos ${inStock}/${item.quantity}</span><span>Väljas ${out} · Pakitud ${packed}</span></span></span></button>`;
  }).join('') : '<p class="empty">Ühtegi eset ei leitud.</p>';
}

function openDialog(title, content, tag = '') {
  dialog.innerHTML = `<div class="dialog-head"><div>${tag}<h2 id="dialog-title">${esc(title)}</h2></div>
    <button class="icon-button" autofocus aria-label="Sulge" data-action="close">${icon('<path d="m6 6 12 12M6 18 18 6"/>')}</button></div>${content}`;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('[autofocus]').focus();
}

const alertHtml = '<p class="form-error" role="alert"></p>';
const submit = label => `${alertHtml}<div class="dialog-actions"><button type="button" class="quiet" data-action="close">Tühista</button><button type="submit" class="primary">${label}</button></div>`;
const textField = (label, name, value, attrs = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;

async function save(form, action, data, message) {
  await runForm(form, async () => {
    const { notification, ...saved } = await api('state', { action, data: await data(), version: Number(form.dataset.version) });
    state = saved;
    dialog.close();
    render();
    if (notification?.delivery === 'draft') {
      const order = state.orders.find(order => order.id === notification.orderId);
      showNotification(order, notification.kind);
    }
    const sent = notification?.delivery === 'sent';
    const channel = notification?.channel === 'sms' ? 'SMS' : 'e-kiri';
    const savedMessage = notification?.kind === 'confirmedReady' ? 'Tellimus salvestatud ja pakitud.' : message;
    announce(sent ? `${savedMessage} Kliendile saadeti ${channel}.` : savedMessage);
  });
}

function bind(action, data, message) {
  const form = dialog.querySelector('form');
  form.dataset.version = state.version;
  form.addEventListener('submit', event => {
    event.preventDefault();
    save(form, action, () => data(form, new FormData(form), event.submitter), message);
  });
}

function messageLinks(order, message) {
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const subject = encodeURIComponent(message.subject);
  const text = encodeURIComponent(message.text);
  const email = encodeURIComponent(order.email).replace('%40', '@');
  const phone = order.phone.replace(/[^+\d]/g, '');
  return `${email ? `<a class="quiet" href="mailto:${email}?subject=${subject}&amp;body=${text}">Ava e-kiri</a>` : ''}
    ${phone ? `<a class="quiet" href="sms:${phone}${apple ? '&amp;' : '?'}body=${text}">Ava SMS</a>` : ''}`;
}

function showNotification(order, kind) {
  const message = orderMessage(order, kind);
  openDialog(message.subject, `<p class="sub">Ava valmis sõnum ja saada see oma e-posti või SMS-i rakendusest.</p>
    <p class="notes">${esc(message.text)}</p>
    <div class="dialog-actions">${messageLinks(order, message)}<button class="primary" data-action="close">Valmis</button></div>`,
    status(order));
}

function orderDetails(order, confirmOnly = false) {
  const stage = next[order.stage];
  const confirmPayment = order.stage === 'ready' && !order.paid;
  const total = order.lines.reduce((sum, line) => sum + line.qty * line.price, 0);
  const messageKind = { packing: 'confirmation', ready: 'ready', out: 'return', returned: 'returned' }[order.stage];
  openDialog(confirmOnly ? 'Kinnita tagastus' : order.name, `
    ${confirmOnly ? `<p><strong>${esc(order.name)}</strong> · ${esc(itemsOn(order))}</p><p class="sub">Kinnitamisel lähevad kõik tellimuse esemed tagasi lattu.</p>` : `
    <dl class="facts"><div><dt>Väljastus</dt><dd>${fmt(order.pickup)}</dd></div><div><dt>Tagastus</dt><dd>${fmt(order.due)}</dd></div>
    <div><dt>Makse</dt><dd>${order.paid ? 'Makstud' : 'Maksmata'} · ${methods[order.method]}</dd></div><div><dt>Summa</dt><dd>${cash(total)}</dd></div></dl>
    <div class="line-summary">${order.lines.map(line => {
      const item = state.items.find(record => record.id === line.id);
      return `<div><span class="thumb">${image(item)}</span><strong>${esc(item?.name)}<small>${esc(item?.size)} · ${line.qty} tk</small></strong><span>${cash(line.price * line.qty)}</span></div>`;
    }).join('')}</div>
    ${order.notes ? `<p class="notes">${esc(order.notes)}</p>` : ''}
    <div class="contact"><div>${order.email ? `<small>${esc(order.email)}</small>` : ''}${order.phone ? `<small>${esc(order.phone)}</small>` : ''}</div>
    ${messageLinks(order, orderMessage(order, messageKind))}</div>
    <div class="edit-row"><button class="quiet" data-action="edit-order" data-id="${esc(order.id)}">Muuda tellimust</button></div>`}
    ${stage ? `<form>${confirmPayment ? '<p class="sub">Kinnita väljastus pärast seda, kui klient on tasunud.</p>' : ''}
      ${submit(confirmPayment ? 'Kinnita makse ja väljasta' : stage[1])}</form>` : ''}`, `<div class="dialog-meta">#${order.number} ${status(order)}</div>`);
  if (stage) {
    const message = {
      packing: 'Tellimus on pakitud.',
      ready: confirmPayment ? 'Makse kinnitatud ja tellimus väljastatud.' : 'Tellimus on väljastatud.',
      out: 'Tagastus kinnitatud. Esemed on laos.'
    };
    bind('stage', () => ({ id: order.id, stage: stage[0], confirmPayment }), message[order.stage]);
  }
}

const stockLabel = quantity => quantity ? `${quantity} tk vaba` : 'Pole vaba';

function itemOptions(items, selected, limits) {
  return option('', 'Vali ese', selected ? undefined : '') + items.map(item => {
    const quantity = limits?.get(item.id);
    const label = item.name + ' · ' + item.size + (quantity === undefined ? '' : ' · ' + stockLabel(quantity));
    const unavailable = quantity === 0 && item.id !== selected;
    const entry = option(item.id, label, selected);
    return unavailable ? entry.replace('<option ', '<option disabled ') : entry;
  }).join('');
}

function orderForm(order = {}) {
  const locked = Boolean(order.stage && !['packing', 'ready'].includes(order.stage));
  const paymentLocked = order.stage === 'out' && order.paid;
  const catalog = [...state.items].sort((a, b) => a.name.localeCompare(b.name, 'et') || a.size.localeCompare(b.size, 'et'));
  const lineHtml = line => `<div class="line-edit">
    <label>Ese<select name="item" required>${itemOptions(catalog, line?.id)}</select></label>
    <label>Kogus<input type="number" name="qty" value="${line?.qty ?? 1}" min="1" max="10000" required></label>
    <button type="button" aria-label="Eemalda ese" class="icon-button" data-action="remove-line">${icon('<path d="M5 12h14"/>')}</button>
    <p class="line-availability" aria-live="polite"></p></div>`;

  openDialog(order.id ? 'Muuda tellimust' : 'Uus tellimus', `<form>
    ${textField('Kliendi nimi', 'name', order.name, 'required maxlength="120"')}
    <div class="form-grid">${textField('E-posti aadress', 'email', order.email, 'type="email" maxlength="150"')}${textField('Telefon', 'phone', order.phone, 'type="tel" maxlength="32"')}</div>
    ${locked ? '' : `<div class="form-grid">${textField('Väljastus', 'pickup', order.pickup || today(), 'type="date" required')}${textField('Tagastus', 'due', order.due || today(), 'type="date" required')}</div>
    <fieldset><legend>Tellimuse esemed</legend>
      <label class="product-search">Otsi toodet<input type="search" data-product-search placeholder="Nimi või suurus"></label>
      <p class="search-summary" aria-live="polite"></p>
      <ul class="product-results" aria-label="Tooteotsingu tulemused" hidden></ul><div class="lines">${(order.lines || [null]).map(lineHtml).join('')}</div><button type="button" class="quiet" data-action="add-line">${plus} Lisa rida</button></fieldset>`}
    <div class="form-grid"><label>Makseviis<select name="method">${options(methods, order.method || 'invoice')}</select></label>
    <label>Makse seis<select name="paid" ${paymentLocked ? 'disabled' : ''}>${options({ no: 'Maksmata', yes: 'Makstud' }, order.paid ? 'yes' : 'no')}</select></label></div>
    <label>Märkmed<textarea name="notes" rows="2" maxlength="1500">${esc(order.notes)}</textarea></label>
    ${order.id ? submit('Salvesta tellimus') : `${alertHtml}
      <p class="sub">Kiirvalik salvestab tellimuse pakituna ja väljastamiseks valmis.</p>
      <div class="dialog-actions">
        <button type="button" class="quiet" data-action="close">Tühista</button>
        <button type="submit" class="quiet">Salvesta tellimus</button>
        <button type="submit" class="primary" value="ready">Salvesta tellimus ja väljasta</button>
      </div>`}</form>`);
  if (!locked) bindProductSearch(catalog, order.id, lineHtml);
  bind('order', (form, fields, submitter) => ({
    ...Object.fromEntries(fields), id: order.id, prepareNow: submitter?.value === 'ready', paid: Boolean(paymentLocked || fields.get('paid') === 'yes'),
    lines: [...form.querySelectorAll('.line-edit')].map(line => ({
      id: line.querySelector('select').value, qty: line.querySelector('input').valueAsNumber
    }))
  }), 'Tellimus salvestatud.');
}

function bindProductSearch(catalog, orderId, lineHtml) {
  const form = dialog.querySelector('form');
  const search = form.querySelector('[data-product-search]');
  const starts = form.elements.pickup;
  const ends = form.elements.due;
  const summary = form.querySelector('.search-summary');
  const results = form.querySelector('.product-results');
  const lines = form.querySelector('.lines');
  const selects = () => [...lines.querySelectorAll('select[name="item"]')];
  let limits;

  function addLine() {
    lines.insertAdjacentHTML('beforeend', lineHtml(null));
    return selects().at(-1);
  }

  function updateQuantity(select) {
    const row = select.closest('.line-edit');
    const quantity = row.querySelector('input');
    const hint = row.querySelector('.line-availability');
    const limit = limits?.get(select.value);
    quantity.max = limit > 0 ? limit : 10000;
    let message = '';
    if (limit === 0) message = 'See suurus pole valitud kuupäevadel vaba.';
    else if (limit !== undefined && quantity.valueAsNumber > limit) message = `Saad broneerida kuni ${limit} tk.`;
    quantity.setCustomValidity(message);
    hint.classList.toggle('unpaid', Boolean(message));
    hint.textContent = message || (limit === undefined ? '' : stockLabel(limit));
  }

  function refresh() {
    ends.min = starts.value;
    const valid = starts.value && ends.value && starts.value <= ends.value;
    const currentDay = today();
    limits = valid ? new Map(catalog.map(item => [
      item.id, bookableQuantity(item, state.orders, starts.value, ends.value, currentDay, orderId)
    ])) : null;
    const query = search.value.trim();
    const matches = catalog.filter(item => matching(item.name + ' ' + item.size, query));
    for (const select of selects()) {
      // Keep choices visible even if the user later searches for another product.
      select.innerHTML = itemOptions(catalog, select.value, limits);
      updateQuantity(select);
    }
    summary.textContent = !valid
      ? 'Saadavuse nägemiseks vali väljastuse ja tagastuse kuupäev.'
      : query && !matches.length ? 'Sobivaid tooteid ei leitud.'
      : query && matches.length > 8 ? `Leitud variante ${matches.length}. Täpsusta otsingut või ava kogu loend.` : '';
    results.hidden = !query || !matches.length;
    results.innerHTML = query ? matches.slice(0, 8).map(item => {
      const quantity = limits?.get(item.id);
      const label = quantity === undefined ? 'Vali kuupäevad' : stockLabel(quantity);
      return `<li><button type="button" data-product-id="${esc(item.id)}" ${quantity > 0 ? '' : 'disabled'}>
        <span>${esc(item.name)} <small>${esc(item.size)}</small></span>
        <span class="${quantity > 0 ? 'paid' : ''}">${label}</span>
      </button></li>`;
    }).join('') : '';
  }

  search.addEventListener('input', refresh);
  search.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
  for (const dateField of [starts, ends]) dateField.addEventListener('input', refresh);
  lines.addEventListener('input', event => {
    const select = event.target.closest('.line-edit')?.querySelector('select');
    if (select) updateQuantity(select);
  });
  form.querySelector('[data-action="add-line"]').addEventListener('click', () => {
    const select = addLine();
    refresh();
    select.focus();
  });
  results.addEventListener('click', event => {
    const button = event.target.closest('button[data-product-id]');
    if (!button || button.disabled) return;
    const id = button.dataset.productId;
    const choices = selects();
    const select = choices.find(field => field.value === id) || choices.find(field => !field.value) || addLine();
    const quantity = select.closest('.line-edit').querySelector('input');
    select.value = id;
    search.value = '';
    refresh();
    quantity.focus();
  });
  refresh();
}

function itemDetails(item) {
  const { out, packed, inStock } = available(item);
  const history = state.orders.filter(order => order.issuedAt && order.lines.some(line => line.id === item.id))
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  openDialog(item.name, `<div class="product-summary"><span class="item-image">${image(item)}</span><div>
    <p>${esc(item.size)} · ${cash(item.price)}</p><p><strong>Laos ${inStock} / ${item.quantity}</strong></p><p>Väljas ${out} · Pakitud ${packed}</p></div></div>
    <button class="quiet" data-action="edit-item" data-id="${esc(item.id)}">Muuda eset</button>
    <h3>Väljastamise ajalugu</h3>
    ${history.length ? `<div class="line-summary">${history.map(order => `<div><button class="row-link" data-action="order" data-id="${esc(order.id)}"><strong>${esc(order.name)}</strong><small>Väljastatud ${fmt(order.issuedAt)} · ${order.lines.find(line => line.id === item.id).qty} tk${order.returnedAt ? ' · Tagastatud ' + fmt(order.returnedAt) : ''}</small></button>${status(order)}</div>`).join('')}</div>` : '<p class="sub">Seda eset pole veel väljastatud.</p>'}`);
}

async function photo(file) {
  if (!file?.size) return undefined;
  if (file.size > 20000000) throw new Error('Vali väiksem pilt (kuni 20 MB).');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error('Pilti ei saanud avada. Proovi JPEG- või PNG-faili.'); }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    for (const limit of [720, 540, 360]) {
      const scale = Math.min(1, limit / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.76);
      if (data.length < 245000) return data;
    }
    throw new Error('Pildi salvestamine ebaõnnestus. Proovi väiksemat pilti.');
  } finally { URL.revokeObjectURL(url); }
}

function itemForm(item = {}) {
  openDialog(item.id ? 'Muuda eset' : 'Lisa ese', `<form>
    ${textField('Eseme nimi', 'name', item.name, 'required maxlength="100"')}
    <div class="form-grid">${textField('Suurus', 'size', item.size, 'required maxlength="30"')}
    ${textField('Rendihind (€)', 'price', item.price === undefined ? '' : item.price / 100, 'type="number" min="0" max="100000" step="0.01" required')}</div>
    ${textField('Kogus kokku', 'quantity', item.quantity ?? 1, 'type="number" min="0" max="10000" required')}
    ${item.image ? `<span class="thumb">${image(item)}</span>` : ''}
    <label>${item.image ? 'Asenda pilt' : 'Lisa pilt'}<input type="file" name="image" accept="image/*"></label>
    ${item.image ? '<label class="checkbox"><input type="checkbox" name="remove"> Eemalda praegune pilt</label>' : ''}
    ${submit('Salvesta ese')}</form>`);
  bind('item', async (_form, fields) => ({
    id: item.id, name: fields.get('name'), size: fields.get('size'), price: Math.round(Number(fields.get('price')) * 100),
    quantity: Number(fields.get('quantity')), image: await photo(fields.get('image')) ?? (fields.has('remove') ? '' : undefined)
  }), 'Ese salvestatud.');
}

async function openFreshOrderForm(button, id) {
  button.disabled = true;
  try {
    state = await api('state');
    if (!button.isConnected) return;
    if (id) {
      const current = state.orders.find(order => order.id === id);
      if (current) orderForm(current);
      else announce('Tellimust ei leitud.');
    } else if (state.items.length) {
      orderForm();
    } else {
      openDialog('Lisa esmalt ese', '<p>Tellimuse loomiseks peab laos olema vähemalt üks ese.</p><button class="primary" data-action="new-item">Lisa ese</button>');
    }
  } catch (error) {
    if (error.code === 401) {
      dialog.close();
      state = undefined;
      showLogin();
    }
    announce(error.message);
  } finally {
    button.disabled = false;
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'close') return dialog.close();
  if (action === 'remove-line') return button.closest('.line-edit').remove();
  if (!state) return;
  const order = state.orders.find(order => order.id === id);
  const item = state.items.find(item => item.id === id);
  if (action === 'packing-filter') {
    filters = { ...filters, query: '', stage: 'packing', method: '', paid: '', sort: 'pickup' };
    render();
    const filter = main.querySelector('[name=stage]');
    filter.focus({ preventScroll: true });
    filter.scrollIntoView({ block: 'center' });
  }
  if (action === 'new-order') return openFreshOrderForm(button);
  if (action === 'order' && order) orderDetails(order);
  if (action === 'return' && order) orderDetails(order, true);
  if (action === 'edit-order' && order) return openFreshOrderForm(button, order.id);
  if (action === 'item' && item) itemDetails(item);
  if (action === 'new-item') itemForm();
  if (action === 'edit-item' && item) itemForm(item);
});

window.addEventListener('hashchange', render);
logout.addEventListener('click', async () => {
  try {
    await api('logout', {});
    state = undefined;
    filters = { query: '', stage: '', method: '', paid: '', sort: 'pickup' };
    itemQuery = '';
    showLogin();
  } catch (error) { announce(error.message); }
});

try {
  session = await api('session');
  if (session.loggedIn) {
    state = await api('state');
    render();
  } else showLogin();
} catch (error) {
  if (error.code === 401) showLogin();
  else main.innerHTML = '<p class="empty" role="alert">Halduslehte ei õnnestunud avada. <a href="/">Proovi uuesti</a>.</p>';
} finally { main.removeAttribute('aria-busy'); }
