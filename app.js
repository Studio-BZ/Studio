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
let live = [];
function setItems() { items = live; }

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
      let a = [], b = [], gotA = false, gotB = false;
      const push = () => { if (gotA && gotB) f([...a, ...b]); };
      const mk = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
      F.onSnapshot(F.query(col, F.where('date', '>=', cutoff)), s => { a = mk(s); gotA = true; push(); });
      F.onSnapshot(F.query(col, F.where('from', '>=', cutoff)), s => { b = mk(s); gotB = true; push(); });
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
function freeInfo(o) {
  const dur = toMin(o.end) - toMin(o.start);
  const list = items.filter(x => x.type === 'resa' && x.id !== o.id && x.date === o.date && x.room === o.room);
  let c = toMin(o.start);
  for (let i = 0; i < 200; i++) {
    const hit = list.find(x => toMin(x.start) < c + dur && c < toMin(x.end));
    if (!hit) break;
    c = toMin(hit.end);
  }
  const hm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  let msg = '⛔ ' + o.room + ' est déjà réservée sur ce créneau. ';
  msg += c + dur <= 1440 ? `Prochaine heure libre : ${hm(c)}–${hm(c + dur)}.` : 'Plus d\'heure libre ce jour-là pour cette durée.';
  const others = Object.keys(TARIFS).filter(r => r !== o.room && !overlap({ ...o, room: r }));
  if (others.length) msg += ` ${others.join(' / ')} : libre à cette heure.`;
  return msg;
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

// ---------- Vola ----------
const VOLA = {
  miditra: { t: 'Vola miditra', d: "Entrées d'aujourd'hui (payé)", ins: true, outs: false },
  mivoaka: { t: 'Vola mivoaka', d: "Dépenses d'aujourd'hui", ins: false, outs: true },
  niditra: { t: "Vola niditra tamin'ity volana ity", d: 'Entrées du mois (payé)', ins: true, outs: false },
  nivoaka: { t: "Vola nivoaka tamin'ity volana ity", d: 'Dépenses du mois', ins: false, outs: true },
  totAndroany: { t: "Totalin'ny vola androany", d: "Entrées − dépenses d'aujourd'hui", ins: true, outs: true },
  totVolana: { t: "Totalin'ny vola tamin'ity volana ity", d: 'Entrées − dépenses du mois', ins: true, outs: true }
};
const periodOf = k => (k === 'miditra' || k === 'mivoaka' || k === 'totAndroany') ? 'day' : (k === 'niditra' || k === 'nivoaka' || k === 'totVolana') ? 'month' : 'all';
let exFrom = '', exTo = '', exType = 'totVolana', volaOpen = null;
let vDay = '', vMonth = '';   // jour et mois affichés ; vide = aujourd'hui / mois en cours
const realDay = () => iso(new Date());
const curDay = () => vDay || realDay();
const curMonth = () => vMonth || realDay().slice(0, 7);
const isToday = () => curDay() === realDay(), isThisMonth = () => curMonth() === realDay().slice(0, 7);
const exOv = () => (exFrom || exTo) ? { from: exFrom || '0000-00-00', to: exTo || '9999-99-99' } : null;
const OVT = { niditra: 'Vola niditra', nivoaka: 'Vola nivoaka', totAndroany: 'Totale vola', totVolana: 'Totale vola' };
const titleFor = k => {
  if (k === 'totAndroany' && !isToday()) return 'Totale vola ' + curDay();
  if (k === 'totVolana' && !isThisMonth()) return 'Totale vola ' + curMonth();
  if (k === 'niditra' && !isThisMonth()) return 'Vola niditra ' + curMonth();
  if (k === 'nivoaka' && !isThisMonth()) return 'Vola nivoaka ' + curMonth();
  return VOLA[k].t;
};
const volaDesc = k => {
  const c = VOLA[k], day = periodOf(k) === 'day';
  const when = day ? (isToday() ? "d'aujourd'hui" : 'du ' + curDay()) : (isThisMonth() ? 'du mois' : 'de ' + curMonth());
  return c.ins && c.outs ? `Entrées − dépenses ${when}` : c.ins ? `Entrées ${when} (payé)` : `Dépenses ${when}`;
};
const exTitle = (k, ov) => ov && OVT[k] ? OVT[k] : titleFor(k);
const monthEnd = m => { const [y, mo] = m.split('-').map(Number); return iso(new Date(y, mo, 0)); };

function periodLabel(k, ov) {
  if (ov) return exFrom && exFrom === exTo ? exFrom : `${exFrom || '…'} au ${exTo || '…'}`;
  return periodOf(k) === 'day' ? curDay() : curMonth();
}

function volaData(key, ov) {
  const c = VOLA[key], today = curDay(), mon = curMonth(), per = periodOf(key);
  const ok = d => {
    d = d || '';
    if (ov) return d >= ov.from && d <= ov.to;
    if (per === 'day') return d === today;
    if (per === 'month') return d.startsWith(mon);
    return true;
  };
  const byDate = (a, b) => b.date.localeCompare(a.date);
  const ins = c.ins ? [
    ...items.filter(x => x.type === 'resa' && x.paid && ok(x.date)).map(x => ({ id: x.id, date: x.date, kind: 'Réservation', num: x.num || '', name: x.group, phone: x.phone || '', detail: `${x.room} ${x.start}-${x.end}`, amount: x.price || 0 })),
    ...items.filter(x => x.type === 'sono' && x.paid && ok(x.from)).map(x => ({ id: x.id, date: x.from, kind: 'Sono', num: '', name: x.client, phone: x.phone || '', detail: `${x.what || ''} (${x.from} au ${x.to})`, amount: x.price || 0 }))
  ].sort(byDate) : [];
  const outs = c.outs ? items.filter(x => x.type === 'depense' && ok(x.date))
    .map(x => ({ id: x.id, date: x.date, kind: 'Dépense', num: '', name: x.desc, phone: '', detail: '', amount: x.amount || 0 })).sort(byDate) : [];
  const sum = a => a.reduce((s, x) => s + x.amount, 0);
  const inTot = sum(ins), outTot = sum(outs);
  return { c, key, ins, outs, inTot, outTot, net: inTot - outTot, both: c.ins && c.outs };
}

const volaValue = d => d.both ? d.net : d.c.ins ? d.inTot : d.outTot;
const volaColor = d => d.both ? (d.net < 0 ? 'var(--warn)' : 'var(--ok)') : d.c.ins ? 'var(--ok)' : 'var(--warn)';

function viewArgent() {
  if (volaOpen) return viewVolaDetail(volaOpen);
  const cards = Object.keys(VOLA).map(k => {
    const d = volaData(k), n = d.ins.length + d.outs.length;
    return `<div class="card" data-card="${k}" style="cursor:pointer"><div class="row"><b>${esc(titleFor(k))}</b><span class="mut">›</span></div>
      <div style="font-size:22px;font-weight:700;color:${volaColor(d)};margin-top:2px">${ar(volaValue(d))}</div>
      <div class="mut" style="font-size:13px">${esc(volaDesc(k))} · ${n} ligne${n > 1 ? 's' : ''}</div></div>`;
  }).join('');
  return `<div class="card">
    <b>Choisir la date</b>
    <div class="row" style="margin-top:8px"><label style="flex:1;margin:0">Jour<input type="date" id="vday" value="${esc(curDay())}"></label>
    <label style="flex:1;margin:0">Mois<input type="month" id="vmonth" value="${esc(curMonth())}"></label></div>
    <p class="mut" style="margin:6px 0 0;font-size:13px">Le jour sert à Vola miditra, Vola mivoaka et Totale vola du jour. Le mois sert aux trois cartes du mois. Choisir un jour change aussi le mois.
    ${(vDay || vMonth) ? `<button class="s" data-vtoday="1" style="margin-left:4px">Revenir à aujourd'hui</button>` : ''}</p>
  </div>
  ${cards}
  <div class="card">
    <b>Exporter</b>
    <label>Quel vola ?<select id="extype">${Object.keys(VOLA).map(k => `<option value="${k}" ${k === exType ? 'selected' : ''}>${esc(VOLA[k].t)}</option>`).join('')}</select></label>
    <div class="row" style="margin-top:8px"><label style="flex:1;margin:0">Du<input type="date" id="exf" value="${esc(exFrom)}"></label>
    <label style="flex:1;margin:0">Au<input type="date" id="ext" value="${esc(exTo)}"></label></div>
    <p class="mut" style="margin:6px 0 0;font-size:13px">L'export suit le jour ou le mois choisi en haut, selon le type. Pour une autre période (plusieurs jours, par exemple), remplis Du / Au : ces dates remplacent la période du type.
    ${exOv() ? `<button class="s" data-exclear="1" style="margin-left:4px">Effacer Du / Au</button>` : ''}</p>
    <div class="row" style="margin-top:10px;justify-content:flex-start">
      <button class="s" data-exp="csv">Excel (CSV)</button>
      <button class="s" data-exp="pdf">PDF / imprimer</button></div>
  </div>
  <p class="mut">Appuie sur + pour ajouter une dépense. Le vola compte seulement ce qui est marqué « Payé ».</p>`;
}

function viewVolaDetail(k) {
  const d = volaData(k);
  const row = x => `<div class="card" data-open="${x.id}"><div class="row"><b>${esc(x.name)}</b>
    <b style="color:${x.kind === 'Dépense' ? 'var(--warn)' : 'var(--ok)'}">${x.kind === 'Dépense' ? '−' : ''}${ar(x.amount)}</b></div>
    <div class="mut">${esc(x.date)} · ${esc(x.kind)}${x.num ? ' · ' + esc(x.num) : ''}${x.detail ? ' · ' + esc(x.detail) : ''}</div></div>`;
  const tot = `<div class="card">${d.c.ins ? `<div class="row"><span>Entrées</span><b style="color:var(--ok)">${ar(d.inTot)}</b></div>` : ''}
    ${d.c.outs ? `<div class="row"><span>Dépenses</span><b style="color:var(--warn)">${ar(d.outTot)}</b></div>` : ''}
    ${d.both ? `<div class="row" style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px"><b>Total</b><b style="color:${volaColor(d)}">${ar(d.net)}</b></div>` : ''}
    <div class="mut" style="font-size:13px;margin-top:6px">Période : ${esc(periodLabel(k))}</div></div>`;
  return `<div class="row"><button class="s" data-vback="1">‹ Retour</button><b style="text-align:right">${esc(titleFor(k))}</b></div>${tot}
    ${d.ins.length ? '<p class="mut">Entrées</p>' + d.ins.map(row).join('') : ''}
    ${d.outs.length ? '<p class="mut">Dépenses</p>' + d.outs.map(row).join('') : ''}
    ${!d.ins.length && !d.outs.length ? '<div class="empty">Aucune ligne</div>' : ''}`;
}

// ---------- Export ----------
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function csvText(d, periodText, title) {
  const q = v => { v = String(v ?? ''); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const L = [[title || d.c.t], ['Période', periodText], [], ['Date', 'Type', 'Numéro', 'Nom', 'Téléphone', 'Détail', 'Montant (Ar)']];
  [...d.ins, ...d.outs].sort((a, b) => a.date.localeCompare(b.date))
    .forEach(x => L.push([x.date, x.kind, x.num, x.name, x.phone, x.detail, x.kind === 'Dépense' ? -x.amount : x.amount]));
  L.push([]);
  if (d.c.ins) L.push(['', 'Total entrées', '', '', '', '', d.inTot]);
  if (d.c.outs) L.push(['', 'Total dépenses', '', '', '', '', d.outTot]);
  if (d.both) L.push(['', 'Total (entrées − dépenses)', '', '', '', '', d.net]);
  // BOM + point-virgule : s'ouvre correctement dans Excel en français
  return '\ufeff' + L.map(r => r.map(q).join(';')).join('\r\n');
}

function exportCSV() {
  const ov = exOv();
  download(`vola-${exType}-${ov ? (exFrom || 'debut') + (exFrom === exTo ? '' : '-au-' + (exTo || 'fin')) : periodLabel(exType)}.csv`, csvText(volaData(exType, ov), periodLabel(exType, ov), exTitle(exType, ov)), 'text/csv;charset=utf-8');
  toast('Fichier téléchargé');
}

function exportPDF() {
  const ov = exOv(), d = volaData(exType, ov);
  const row = c => '<tr>' + c.map((v, i) => `<td${i === c.length - 1 ? ' class="r"' : ''}>${esc(v)}</td>`).join('') + '</tr>';
  const tbl = (h, rows) => `<table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(row).join('')}</table>`;
  const tr = (l, v) => `<tr><td>${l}</td><td>${ar(v)}</td></tr>`;
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(exTitle(exType, ov))}</title><style>
    body{font:13px system-ui,sans-serif;color:#111;margin:24px}h1{font-size:20px;margin:0}h2{font-size:15px;margin:22px 0 6px}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:5px 7px;text-align:left}th{background:#eee}
    .r{text-align:right;white-space:nowrap}.m{color:#666}.tot td{font-weight:700;border:0;padding:3px 7px}.tot td:last-child{text-align:right}
    @media print{body{margin:10mm}}</style></head><body>
    <h1>${esc(exTitle(exType, ov))}</h1><p class="m">Période : ${esc(periodLabel(exType, ov))}</p>
    ${d.c.ins ? '<h2>Entrées</h2>' + (d.ins.length ? tbl(['Date', 'Type', 'N°', 'Nom', 'Téléphone', 'Détail', 'Montant'], d.ins.map(x => [x.date, x.kind, x.num, x.name, x.phone, x.detail, ar(x.amount)])) : '<p class="m">Aucune ligne.</p>') : ''}
    ${d.c.outs ? '<h2>Dépenses</h2>' + (d.outs.length ? tbl(['Date', 'Description', 'Montant'], d.outs.map(x => [x.date, x.name, ar(x.amount)])) : '<p class="m">Aucune ligne.</p>') : ''}
    <h2>Total</h2><table class="tot">${d.c.ins ? tr('Total entrées', d.inTot) : ''}${d.c.outs ? tr('Total dépenses', d.outTot) : ''}${d.both ? tr('Total (entrées − dépenses)', d.net) : ''}</table>
    </body></html>`;
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(fr);
  fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
  setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 60000); }, 300);
}

document.addEventListener('change', e => {
  if (e.target.id === 'exf') { exFrom = e.target.value; render(); }
  if (e.target.id === 'ext') { exTo = e.target.value; render(); }
  // Choisir la date du jour ou le mois en cours revient à « aujourd'hui » (la vue suit alors l'horloge)
  if (e.target.id === 'vday') { const v = e.target.value; vDay = v === realDay() ? '' : v; vMonth = v && v.slice(0, 7) !== realDay().slice(0, 7) ? v.slice(0, 7) : ''; render(); }
  if (e.target.id === 'vmonth') { const m = e.target.value; vMonth = m === realDay().slice(0, 7) ? '' : m; render(); }
  if (e.target.id === 'extype') exType = e.target.value;
});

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
    $('#ovl').textContent = f.start.value && f.end.value && toMin(f.end.value) > toMin(f.start.value) && overlap(tmp) ? freeInfo(tmp) : '';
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
      if (overlap(data)) { $('#ovl').textContent = freeInfo(data); return toast('Créneau déjà réservé'); }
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
  const t = e.target.closest('[data-t],[data-day],[data-shift],[data-card],[data-vback],[data-exp],[data-exclear],[data-vtoday],[data-pay],[data-back],[data-open],#fab');
  if (!t) return;
  const find = id => items.find(x => x.id === id);
  if (t.dataset.t) { tab = t.dataset.t; if (tab === 'argent') volaOpen = null; return render(); }
  if (t.dataset.card) { volaOpen = t.dataset.card; window.scrollTo(0, 0); return render(); }
  if (t.dataset.vback) { volaOpen = null; return render(); }
  if (t.dataset.day) { day = t.dataset.day; return render(); }
  if (t.dataset.shift) { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + Number(t.dataset.shift)); day = iso(d); return render(); }
  if (t.dataset.pay) { const o = find(t.dataset.pay); return store.save({ ...o, paid: !o.paid }); }
  if (t.dataset.back) { const o = find(t.dataset.back); return store.save({ ...o, back: !o.back }); }
  if (t.dataset.vtoday) { vDay = vMonth = ''; return render(); }
  if (t.dataset.exclear) { exFrom = exTo = ''; return render(); }
  if (t.dataset.exp) { return t.dataset.exp === 'csv' ? exportCSV() : exportPDF(); }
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
  ['studio-auto', 'studio-lastday', 'studio-lastmonth'].forEach(k => { try { localStorage.removeItem(k); } catch { } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
