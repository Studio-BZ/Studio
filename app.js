const cfg = window.FIREBASE_CONFIG || {};
const TARIFS = window.TARIFS || {};
const useCloud = !!cfg.apiKey;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ar = n => Number(n || 0).toLocaleString('fr-FR') + ' Ar';
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMin = t => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };

let items = [];
let tab = 'plan';
let day = iso(new Date());
let month = iso(new Date()).slice(0, 7);
let store;
let live = [], old = [], oldLoaded = false;
function setItems() {
  const ids = new Set(live.map(x => x.id));
  items = live.concat(old.filter(x => !ids.has(x.id)));
}
const histBtn = () => (store && store.loadOld && !oldLoaded)
  ? '<p style="text-align:center"><button class="s" data-hist="1">Charger l\'historique complet</button><br><span class="mut" style="font-size:12px">Au-delà de 6 mois. À utiliser rarement.</span></p>' : '';

// ---------- Stockage ----------
function localStore() {
  const K = 'studio-items';
  const read = () => { try { return JSON.parse(localStorage.getItem(K)) || []; } catch { return []; } };
  let cb = () => {};
  return {
    label: 'Local · cet appareil',
    async start(f) { cb = f; cb(read()); },
    async save(o) {
      const all = read();
      if (!o.id) o.id = 'i' + Date.now() + Math.random().toString(36).slice(2, 6);
      const i = all.findIndex(x => x.id === o.id);
      i >= 0 ? all[i] = o : all.push(o);
      localStorage.setItem(K, JSON.stringify(all)); cb(all);
    },
    async remove(id) { localStorage.setItem(K, JSON.stringify(read().filter(x => x.id !== id))); cb(read()); }
  };
}

async function cloudStore() {
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [{ initializeApp }, A, F] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')
  ]);
  const app = initializeApp(cfg);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  const col = F.collection(db, 'items');
  const cd = new Date(); cd.setMonth(cd.getMonth() - 6);
  const cutoff = iso(cd);
  return {
    label: 'En ligne · partagé',
    async start(f) {
      await new Promise(res => A.onAuthStateChanged(auth, async u => {
        if (u) { $('#login').classList.add('hide'); res(); return; }
        $('#app').classList.add('hide'); $('#login').classList.remove('hide');
      }));
      // Charge seulement les 6 derniers mois (le serveur filtre : seules ces lectures comptent)
      let a = [], b = [];
      const push = () => f([...a, ...b]);
      const mk = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
      F.onSnapshot(F.query(col, F.where('date', '>=', cutoff)), s => { a = mk(s); push(); });
      F.onSnapshot(F.query(col, F.where('from', '>=', cutoff)), s => { b = mk(s); push(); });
    },
    async loadOld() {
      const r = await Promise.all([
        F.getDocs(F.query(col, F.where('date', '<', cutoff))),
        F.getDocs(F.query(col, F.where('from', '<', cutoff)))]);
      return r.flatMap(s => s.docs.map(d => ({ ...d.data(), id: d.id })));
    },
    async login(e, p) { await A.signInWithEmailAndPassword(auth, e, p); },
    async save(o) {
      const { id, ...data } = o;
      if (id) await F.setDoc(F.doc(col, id), data); else await F.addDoc(col, data);
    },
    async remove(id) { await F.deleteDoc(F.doc(col, id)); }
  };
}

// ---------- Utilitaires ----------
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 1800); }
function nextNum() {
  const n = items.filter(x => x.num).map(x => parseInt(String(x.num).replace(/\D/g, '')) || 0);
  return 'R-' + String(Math.max(1000, ...n) + 1);
}
function price(room, s, e) {
  const h = Math.max(0, toMin(e) - toMin(s)) / 60;
  return Math.round(h * (TARIFS[room] || 0));
}
function overlap(o) {
  return items.some(x => x.type === 'resa' && x.id !== o.id && x.date === o.date && x.room === o.room &&
    toMin(x.start) < toMin(o.end) && toMin(o.start) < toMin(x.end));
}
const roomOpts = sel => Object.keys(TARIFS).map(r => `<option ${r === sel ? 'selected' : ''}>${esc(r)}</option>`).join('');

// ---------- Vues ----------
function render() {
  $('#title').textContent = { plan: 'Planning', sono: 'Locations sono', argent: 'Vola' }[tab];
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  $('#view').innerHTML = { plan: viewPlan, sono: viewSono, argent: viewArgent }[tab]();
}

function viewPlan() {
  const d0 = new Date(day + 'T12:00');
  const mon = new Date(d0); mon.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
  let strip = '';
  for (let i = 0; i < 14; i++) {
    const d = new Date(mon); d.setDate(mon.getDate() + i);
    const k = iso(d), n = items.filter(x => x.type === 'resa' && x.date === k).length;
    strip += `<button data-day="${k}" class="${k === day ? 'on' : ''}">${d.toLocaleDateString('fr-FR', { weekday: 'short' })}<br><b>${d.getDate()}</b>${n ? '<br><small>' + n + '</small>' : ''}</button>`;
  }
  const list = items.filter(x => x.type === 'resa' && x.date === day).sort((a, b) => a.start.localeCompare(b.start));
  const sono = items.filter(x => x.type === 'sono' && x.from <= day && x.to >= day);
  const label = d0.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `<div class="row"><button class="s" data-shift="-1">‹</button><b style="text-transform:capitalize">${label}</b><button class="s" data-shift="1">›</button></div>
  <div class="days">${strip}</div>
  ${list.map(cardResa).join('') || '<div class="empty">Aucune réservation ce jour</div>'}
  ${list.length ? `<p class="mut" style="text-align:right">Encaissé ce jour : <b>${ar(list.filter(x => x.paid).reduce((s, x) => s + (x.price || 0), 0))}</b> · reste à payer : <b>${ar(list.filter(x => !x.paid).reduce((s, x) => s + (x.price || 0), 0))}</b></p>` : ''}
  ${day < iso(new Date(Date.now() - 180 * 864e5)) ? histBtn() : ''}
  ${sono.length ? '<p class="mut">Sono en location ce jour</p>' + sono.map(x => `<div class="card"><b>${esc(x.client)}</b> <span class="mut">${esc(x.phone)}</span><br><span class="mut">${esc(x.what)}</span></div>`).join('') : ''}`;
}

function cardResa(x) {
  return `<div class="card" data-open="${x.id}">
    <div class="row"><b>${esc(x.start)}–${esc(x.end)} · ${esc(x.group)}</b><span class="tag">${esc(x.num)}</span></div>
    <div class="mut">${esc(x.room)} · <a href="tel:${esc(x.phone)}">${esc(x.phone)}</a></div>
    <div class="row" style="margin-top:8px"><span>${ar(x.price)}</span>
      <button class="s tag ${x.paid ? 'paid' : 'unpaid'}" data-pay="${x.id}">${x.paid ? '✓ Payé' : 'À payer'}</button></div>
    ${overlap(x) ? '<div class="warnbox">⚠ Chevauche une autre réservation dans cette salle</div>' : ''}</div>`;
}

function viewSono() {
  const l = items.filter(x => x.type === 'sono').sort((a, b) => b.from.localeCompare(a.from));
  return l.map(x => `<div class="card" data-open="${x.id}">
    <div class="row"><b>${esc(x.client)}</b><span class="mut">${esc(x.from)} → ${esc(x.to)}</span></div>
    <div class="mut"><a href="tel:${esc(x.phone)}">${esc(x.phone)}</a> · ${esc(x.what)}</div>
    <div class="row" style="margin-top:8px"><span>${ar(x.price)}</span>
      <span><button class="s tag ${x.paid ? 'paid' : 'unpaid'}" data-pay="${x.id}">${x.paid ? '✓ Payé' : 'À payer'}</button>
      <button class="s tag ${x.back ? 'paid' : ''}" data-back="${x.id}">${x.back ? '✓ Rendu' : 'Pas rendu'}</button></span></div></div>`).join('')
    || '<div class="empty">Aucune location</div>';
}

// ---------- Export ----------
let exFrom = '', exTo = '';
const exF = () => exFrom || month + '-01';
const exT = () => exTo || iso(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0));

function exportData() {
  const f = exF(), t = exT();
  const inR = d => (d || '') >= f && (d || '') <= t;
  const resa = items.filter(x => x.type === 'resa' && inR(x.date)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const sono = items.filter(x => x.type === 'sono' && inR(x.from)).sort((a, b) => a.from.localeCompare(b.from));
  const dep = items.filter(x => x.type === 'depense' && inR(x.date)).sort((a, b) => a.date.localeCompare(b.date));
  const sum = (a, k, paidOnly) => a.filter(x => !paidOnly || x.paid).reduce((s, x) => s + (x[k] || 0), 0);
  const volaStudio = sum(resa, 'price', true), volaSono = sum(sono, 'price', true), depTot = sum(dep, 'amount');
  return { f, t, resa, sono, dep, volaStudio, volaSono, vola: volaStudio + volaSono, depTot, solde: volaStudio + volaSono - depTot };
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportCSV() {
  const d = exportData();
  const q = v => { v = String(v ?? ''); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const L = [['Date', 'Type', 'Numéro', 'Nom', 'Téléphone', 'Détail', 'Montant (Ar)', 'Payé']];
  d.resa.forEach(x => L.push([x.date, 'Réservation', x.num, x.group, x.phone, `${x.room} ${x.start}-${x.end}`, x.price || 0, x.paid ? 'Oui' : 'Non']));
  d.sono.forEach(x => L.push([x.from, 'Sono', '', x.client, x.phone, `${x.what || ''} (${x.from} au ${x.to})`, x.price || 0, x.paid ? 'Oui' : 'Non']));
  d.dep.forEach(x => L.push([x.date, 'Dépense', '', x.desc, '', '', -(x.amount || 0), '']));
  L.push([], ['', 'Vola studio (payé)', '', '', '', '', d.volaStudio], ['', 'Vola sono (payé)', '', '', '', '', d.volaSono],
    ['', 'Total vola', '', '', '', '', d.vola], ['', 'Total dépenses', '', '', '', '', d.depTot], ['', 'Solde', '', '', '', '', d.solde]);
  // BOM + point-virgule : s'ouvre correctement dans Excel en français
  download(`vola-${d.f}-au-${d.t}.csv`, '﻿' + L.map(r => r.map(q).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  toast('Fichier téléchargé');
}

function exportPDF() {
  const d = exportData();
  const row = c => '<tr>' + c.map((v, i) => `<td${i === c.length - 1 && typeof v === 'string' && v.endsWith('Ar') ? ' class="r"' : ''}>${esc(v)}</td>`).join('') + '</tr>';
  const tbl = (h, rows) => rows.length ? `<table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(row).join('')}</table>` : '<p class="m">Aucune ligne.</p>';
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Vola ${d.f} au ${d.t}</title><style>
    body{font:13px system-ui,sans-serif;color:#111;margin:24px}h1{font-size:20px;margin:0}h2{font-size:15px;margin:22px 0 6px}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:5px 7px;text-align:left}th{background:#eee}
    .r{text-align:right;white-space:nowrap}.m{color:#666}.tot td{font-weight:700;border:0;padding:3px 7px}.tot td:last-child{text-align:right}
    @media print{body{margin:10mm}}</style></head><body>
    <h1>Vola du studio</h1><p class="m">Période : ${esc(d.f)} au ${esc(d.t)}</p>
    <h2>Réservations</h2>${tbl(['Date', 'N°', 'Groupe', 'Salle / heures', 'Payé', 'Montant'], d.resa.map(x => [x.date, x.num, x.group, `${x.room} ${x.start}-${x.end}`, x.paid ? 'Oui' : 'Non', ar(x.price)]))}
    <h2>Locations sono</h2>${tbl(['Du', 'Au', 'Client', 'Matériel', 'Payé', 'Montant'], d.sono.map(x => [x.from, x.to, x.client, x.what || '', x.paid ? 'Oui' : 'Non', ar(x.price)]))}
    <h2>Dépenses</h2>${tbl(['Date', 'Description', 'Montant'], d.dep.map(x => [x.date, x.desc, ar(x.amount)]))}
    <h2>Total</h2><table class="tot">
      <tr><td>Vola studio (payé)</td><td>${ar(d.volaStudio)}</td></tr><tr><td>Vola sono (payé)</td><td>${ar(d.volaSono)}</td></tr>
      <tr><td>Total vola</td><td>${ar(d.vola)}</td></tr><tr><td>Total dépenses</td><td>${ar(d.depTot)}</td></tr><tr><td>Solde</td><td>${ar(d.solde)}</td></tr></table>
    </body></html>`;
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(fr);
  fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
  setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 60000); }, 300);
}

document.addEventListener('change', e => {
  if (e.target.id === 'exf') exFrom = e.target.value;
  if (e.target.id === 'ext') exTo = e.target.value;
});

function viewArgent() {
  const [y, m] = month.split('-').map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const inM = d => (d || '').startsWith(month);
  const sum = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0);
  const resa = items.filter(x => x.type === 'resa' && x.paid && inM(x.date));
  const sono = items.filter(x => x.type === 'sono' && x.paid && inM(x.from));
  const dep = items.filter(x => x.type === 'depense' && inM(x.date)).sort((a, b) => b.date.localeCompare(a.date));
  const rStudio = sum(resa, 'price'), rSono = sum(sono, 'price'), rec = rStudio + rSono, dp = sum(dep, 'amount'), solde = rec - dp;
  return `<div class="row"><button class="s" data-month="-1">‹</button><b style="text-transform:capitalize">${label}</b><button class="s" data-month="1">›</button></div>
  <div class="card">
    <div class="row"><span>Vola studio</span><b>${ar(rStudio)}</b></div>
    <div class="row"><span>Vola sono</span><b>${ar(rSono)}</b></div>
    <div class="row" style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px"><b>Total vola</b><b style="color:var(--ok)">${ar(rec)}</b></div>
    <div class="row" style="margin-top:6px"><b>Total dépenses</b><b style="color:var(--warn)">${ar(dp)}</b></div>
    <div class="row" style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px"><b>Solde du mois</b><b>${ar(solde)}</b></div>
    <p class="mut" style="margin:8px 0 0;font-size:13px">Le vola compte seulement les réservations et locations marquées « Payé ».</p>
  </div>
  <div class="card">
    <b>Exporter</b>
    <div class="row" style="margin-top:8px"><label style="flex:1;margin:0">Du<input type="date" id="exf" value="${exF()}"></label>
    <label style="flex:1;margin:0">Au<input type="date" id="ext" value="${exT()}"></label></div>
    <div class="row" style="margin-top:10px;justify-content:flex-start">
      <button class="s" data-exp="csv">Excel (CSV)</button>
      <button class="s" data-exp="pdf">PDF / imprimer</button></div>
    <p class="mut" style="margin:8px 0 0;font-size:13px">Contient les réservations, locations sono et dépenses de la période (données chargées dans l'app).</p>
  </div>
  <p class="mut">Dépenses du studio (appuie sur + pour en ajouter)</p>
  ${dep.map(x => `<div class="card" data-open="${x.id}"><div class="row"><b>${esc(x.desc)}</b><b>${ar(x.amount)}</b></div><div class="mut">${esc(x.date)}</div></div>`).join('') || '<div class="empty">Aucune dépense ce mois</div>'}
  ${histBtn()}`;
}

// ---------- Formulaires ----------
function openForm(o) {
  const d = $('#dlg');
  const t = o.type;
  let body = '';
  if (t === 'resa') body = `
    <label>Groupe / client<input name="group" value="${esc(o.group)}" required></label>
    <label>Téléphone<input name="phone" type="tel" value="${esc(o.phone)}"></label>
    <label>Salle<select name="room">${roomOpts(o.room)}</select></label>
    <label>Date<input name="date" type="date" value="${esc(o.date)}" required></label>
    <div class="row"><label style="flex:1">Début<input name="start" type="time" value="${esc(o.start)}" required></label>
    <label style="flex:1">Fin<input name="end" type="time" value="${esc(o.end)}" required></label></div>
    <label>Prix (Ar) <span class="mut" id="auto"></span><input name="price" type="number" value="${o.price ?? ''}"></label>`;
  if (t === 'sono') body = `
    <label>Client<input name="client" value="${esc(o.client)}" required></label>
    <label>Téléphone<input name="phone" type="tel" value="${esc(o.phone)}"></label>
    <label>Matériel loué<textarea name="what" rows="2">${esc(o.what)}</textarea></label>
    <div class="row"><label style="flex:1">Du<input name="from" type="date" value="${esc(o.from)}" required></label>
    <label style="flex:1">Au<input name="to" type="date" value="${esc(o.to)}" required></label></div>
    <label>Prix (Ar)<input name="price" type="number" value="${o.price ?? ''}"></label>`;
  if (t === 'depense') body = `
    <label>Description<input name="desc" value="${esc(o.desc)}" placeholder="ex : ampoules, cordes, électricité du studio…" required></label>
    <label>Montant (Ar)<input name="amount" type="number" min="0" value="${o.amount ?? ''}" required></label>
    <label>Date<input name="date" type="date" value="${esc(o.date)}" required></label>`;
  d.innerHTML = `<form method="dialog"><h3 style="margin-top:0">${o.id ? 'Modifier' : 'Ajouter'}</h3>${body}
    <div id="ovl" class="warnbox"></div>
    <div class="row" style="margin-top:16px"><button type="button" id="del" class="${o.id ? '' : 'hide'}">Supprimer</button>
    <span><button type="button" id="cx">Annuler</button> <button class="p" value="ok">Enregistrer</button></span></div></form>`;
  const f = $('form', d);
  const auto = () => {
    if (t !== 'resa') return;
    const p = price(f.room.value, f.start.value, f.end.value);
    if (!o.id || !f.price.dataset.touched) f.price.value = p || f.price.value;
    $('#auto').textContent = p ? `(calculé : ${ar(p)})` : '';
    const tmp = { ...o, date: f.date.value, room: f.room.value, start: f.start.value, end: f.end.value };
    $('#ovl').textContent = f.start.value && f.end.value && overlap(tmp) ? '⚠ Cette salle est déjà réservée sur ce créneau' : '';
  };
  if (t === 'resa') {
    f.price.addEventListener('input', () => f.price.dataset.touched = 1);
    ['room', 'date', 'start', 'end'].forEach(n => f[n].addEventListener('change', auto)); auto();
  }
  $('#cx').onclick = () => d.close();
  $('#del').onclick = async () => { if (confirm('Supprimer ?')) { await store.remove(o.id); d.close(); } };
  f.onsubmit = async e => {
    e.preventDefault();
    const data = { ...o };
    new FormData(f).forEach((v, k) => data[k] = (k === 'price' || k === 'amount') ? Number(v) || 0 : v);
    if (t === 'resa') {
      if (toMin(data.end) <= toMin(data.start)) return toast('Heure de fin avant le début');
      if (!data.num) data.num = nextNum();
    }
    await store.save(data); d.close(); toast('Enregistré');
  };
  d.showModal();
}

const blank = {
  plan: () => ({ type: 'resa', date: day, room: Object.keys(TARIFS)[0], paid: false }),
  sono: () => ({ type: 'sono', from: day, to: day, paid: false, back: false }),
  argent: () => ({ type: 'depense', date: iso(new Date()) })
};

// ---------- Événements ----------
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-t],[data-day],[data-shift],[data-month],[data-hist],[data-exp],[data-pay],[data-back],[data-open],#fab');
  if (!t) return;
  const find = id => items.find(x => x.id === id);
  if (t.dataset.t) { tab = t.dataset.t; return render(); }
  if (t.dataset.day) { day = t.dataset.day; return render(); }
  if (t.dataset.shift) { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + Number(t.dataset.shift)); day = iso(d); return render(); }
  if (t.dataset.pay) { const o = find(t.dataset.pay); return store.save({ ...o, paid: !o.paid }); }
  if (t.dataset.back) { const o = find(t.dataset.back); return store.save({ ...o, back: !o.back }); }
  if (t.dataset.exp) { return t.dataset.exp === 'csv' ? exportCSV() : exportPDF(); }
  if (t.dataset.hist) {
    try { t.disabled = true; old = await store.loadOld(); oldLoaded = true; setItems(); render(); toast('Historique chargé'); }
    catch { t.disabled = false; toast('Échec : vérifie internet'); }
    return;
  }
  if (t.dataset.month) { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + Number(t.dataset.month), 1); month = iso(d).slice(0, 7); exFrom = exTo = ''; return render(); }
  if (t.dataset.open) { if (e.target.closest('a')) return; return openForm({ ...find(t.dataset.open) }); }
  if (t.id === 'fab') openForm(blank[tab]());
});

(async function init() {
  try {
    store = useCloud ? await cloudStore() : localStore();
  } catch (err) {
    $('#login').classList.remove('hide');
    $('#lerr').textContent = 'Impossible de charger Firebase. Vérifie internet et config.js.';
    return;
  }
  $('#mode').textContent = store.label;
  if (useCloud) {
    $('#login').classList.remove('hide');
    $('#lgo').onclick = async () => {
      try { await store.login($('#lm').value, $('#lp').value); } catch { $('#lerr').textContent = 'E-mail ou mot de passe incorrect.'; }
    };
  }
  const started = store.start(list => { live = list; setItems(); $('#login').classList.add('hide'); $('#app').classList.remove('hide'); render(); });
  if (!useCloud) await started;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
