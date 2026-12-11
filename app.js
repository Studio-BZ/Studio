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
let online = navigator.onLine, booting = false, needBoot = false;
let tarifInfo = {};
const BAT_ROOM = 'Petite salle';   // la batterie de la sono bloque cette salle

// ---------- Stockage ----------
function localStore() {
  const K = 'studio-items', KT = 'studio-tarifs';
  const read = () => { try { return JSON.parse(localStorage.getItem(K)) || []; } catch { return []; } };
  let cb = () => {};
  return {
    label: 'Local · cet appareil',
    async start(f, g) {
      cb = f; cb(read());
      try { const t = JSON.parse(localStorage.getItem(KT)); if (t) g(t); } catch { }
    },
    async save(o) {
      const all = read();
      if (!o.id) o.id = 'i' + Date.now() + Math.random().toString(36).slice(2, 6);
      const i = all.findIndex(x => x.id === o.id);
      i >= 0 ? all[i] = o : all.push(o);
      localStorage.setItem(K, JSON.stringify(all)); cb(all);
    },
    async remove(id) { localStorage.setItem(K, JSON.stringify(read().filter(x => x.id !== id))); cb(read()); },
    async saveTarifs(vals) { localStorage.setItem(KT, JSON.stringify({ ...vals, updatedAt: new Date().toISOString() })); }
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
  // Hors ligne, Firestore garde l'écriture sur l'appareil et ne répond qu'au retour d'internet : on n'attend pas la réponse
  const commit = p => {
    if (!online) { p.catch(() => { }); return Promise.resolve(); }
    return Promise.race([p, new Promise(r => setTimeout(r, 8000))]);
  };
  return {
    label: 'En ligne · partagé',
    async start(f, g) {
      await new Promise(res => A.onAuthStateChanged(auth, async u => {
        if (u) { $('#login').classList.add('hide'); res(); return; }
        $('#app').classList.add('hide'); $('#login').classList.remove('hide');
      }));
      F.onSnapshot(F.doc(db, 'settings', 'tarifs'), s => { if (s.exists()) g(s.data()); }, () => { });
      // Charge seulement les 6 derniers mois (le serveur filtre : seules ces lectures comptent)
      let a = [], b = [], gotA = false, gotB = false;
      const push = () => { if (gotA && gotB) f([...a, ...b]); };
      const mk = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
      F.onSnapshot(F.query(col, F.where('date', '>=', cutoff)), s => { a = mk(s); gotA = true; push(); });
      F.onSnapshot(F.query(col, F.where('from', '>=', cutoff)), s => { b = mk(s); gotB = true; push(); });
    },
    email: () => (auth.currentUser && auth.currentUser.email) || '',
    async logout() { await A.signOut(auth); },
    async login(e, p) { await A.signInWithEmailAndPassword(auth, e, p); },
    async save(o) {
      const { id, ...data } = o;
      await commit(id ? F.setDoc(F.doc(col, id), data) : F.addDoc(col, data));
    },
    async remove(id) { await commit(F.deleteDoc(F.doc(col, id))); },
    // Changer le tarif : l'utilisateur retape son mot de passe, puis la base n'accepte que les e-mails admin (règles Firestore)
    async saveTarifs(vals, pw) {
      const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, pw));
      const w = F.setDoc(F.doc(db, 'settings', 'tarifs'), { ...vals, updatedBy: u.email, updatedAt: new Date().toISOString() });
      await Promise.race([w, new Promise((_, rej) => setTimeout(() => rej({ code: 'net' }), 15000))]);
    }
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
const hm = m => `${pad(Math.floor(m / 60))}h${pad(m % 60)}`;
const addDay = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const sKey = (d, t) => d + ' ' + (t || '00:00');
const whenTxt = (d, t) => d + (t ? ' ' + hm(toMin(t)) : '');

// Sono avec batterie : la petite salle est bloquée de l'heure de début à l'heure de fin de la location
function batteryBlocks(date, excludeId) {
  return items.filter(x => x.type === 'sono' && x.battery && x.id !== excludeId && x.from && x.to && x.from <= date && x.to >= date)
    .map(x => [x.from < date ? 0 : toMin(x.fromTime || '00:00'), x.to > date ? 1440 : toMin(x.toTime || '23:59'), x]);
}
function blockers(room, date, excludeId) {
  const iv = items.filter(x => x.type === 'resa' && x.id !== excludeId && x.date === date && x.room === room).map(x => [toMin(x.start), toMin(x.end), x]);
  if (room === BAT_ROOM) iv.push(...batteryBlocks(date, excludeId));
  return iv;
}
const conflicts = o => blockers(o.room, o.date, o.id).filter(([a, b]) => a < toMin(o.end) && toMin(o.start) < b);
const overlap = o => conflicts(o).length > 0;

// Premier début possible (même jour, ou les jours suivants) pour une salle
function nextFree(room, date, start, dur, excludeId) {
  let d = date, c = start;
  for (let i = 0; i < 60; i++) {
    const iv = blockers(room, d, excludeId);
    for (let moved = true; moved;) { moved = false; for (const [a, b] of iv) if (a < c + dur && c < b) { c = b; moved = true; } }
    if (c + dur <= 1440) return { date: d, min: c };
    d = addDay(d, 1); c = 0;
  }
  return null;
}
function freeInfo(o) {
  const dur = toMin(o.end) - toMin(o.start), st = toMin(o.start);
  const bat = conflicts(o).some(([, , x]) => x.type === 'sono');
  const part = r => { const n = nextFree(r, o.date, st, dur, o.id); return `${r} : ${n ? (n.date !== o.date ? n.date + ' à ' : '') + hm(n.min) : 'aucune heure libre'}`; };
  const free = Object.keys(TARIFS).filter(r => r !== o.room).filter(r => { const n = nextFree(r, o.date, st, dur, o.id); return n && n.date === o.date && n.min === st; });
  return `⛔ ${o.room} ${bat ? 'est occupée par une sono avec batterie' : 'est déjà réservée'} sur ce créneau. Prochaine heure libre → ${part(o.room)}${free.map(r => ` · ${r} libre à cette heure`).join('')}`;
}
// Location de sono avec batterie sur un créneau où la petite salle est déjà réservée
function sonoConflict(o) {
  if (!o.battery || !o.from || !o.to || !o.fromTime || !o.toTime) return '';
  const a = sKey(o.from, o.fromTime), b = sKey(o.to, o.toTime);
  const hits = items.filter(x => x.type === 'resa' && x.room === BAT_ROOM && sKey(x.date, x.start) < b && a < sKey(x.date, x.end))
    .sort((p, q) => sKey(p.date, p.start).localeCompare(sKey(q.date, q.start)));
  if (!hits.length) return '';
  const l = hits.slice(0, 3).map(x => `${x.group} ${x.date === o.from && x.date === o.to ? '' : x.date + ' '}${hm(toMin(x.start))}–${hm(toMin(x.end))}`).join(' · ');
  return `⛔ ${BAT_ROOM} est réservée pendant cette location avec batterie (${l}${hits.length > 3 ? '…' : ''}). Choisis « sans batterie » ou un autre horaire.`;
}

// ---------- Connexion internet ----------
async function ping() {
  if (!navigator.onLine) return false;
  const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
  try { await fetch('manifest.json?ping=' + Date.now(), { method: 'HEAD', cache: 'no-store', signal: c.signal }); return true; }
  catch { return false; } finally { clearTimeout(t); }
}
function updateNet(on) {
  online = on;
  $('#net').classList.toggle('hide', on);
  document.body.classList.toggle('off', !on);
  if (on && needBoot && !booting) boot();
}
const checkNet = async () => updateNet(await ping());
window.addEventListener('offline', () => updateNet(false));
window.addEventListener('online', checkNet);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNet(); });
setInterval(checkNet, 15000);

const roomOpts = sel => Object.keys(TARIFS).map(r => `<option ${r === sel ? 'selected' : ''}>${esc(r)}</option>`).join('');

// ---------- Vues ----------
function render() {
  $('#title').textContent = { plan: 'Planning', sono: 'Locations sono', argent: 'Vola miditra sy mivoaka' }[tab];
  const fab = $('#fab'); fab.classList.toggle('wide', tab === 'argent');
  fab.innerHTML = tab === 'argent' ? '<span class="pl">+</span><span class="tx">Vola mivoaka</span>' : '+';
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
  ${sono.length ? '<p class="mut">Sono en location ce jour</p>' + sono.map(x => `<div class="card"><div class="row"><b>${esc(x.client)}</b>${x.battery ? '<span class="tag unpaid">Avec batterie</span>' : ''}</div>
    <div class="mut">${esc(x.phone)}${x.what ? ' · ' + esc(x.what) : ''}</div><div class="mut">${esc(whenTxt(x.from, x.fromTime))} → ${esc(whenTxt(x.to, x.toTime))}</div>
    ${x.battery ? `<div class="warnbox">${BAT_ROOM} bloquée pendant cette location</div>` : ''}</div>`).join('') : ''}`;
}

function cardResa(x) {
  return `<div class="card" data-open="${x.id}">
    <div class="row"><b>${esc(x.start)}–${esc(x.end)} · ${esc(x.group)}</b><span class="tag">${esc(x.num)}</span></div>
    <div class="mut">${esc(x.room)} · <a href="tel:${esc(x.phone)}">${esc(x.phone)}</a></div>
    <div class="row" style="margin-top:8px"><span>${ar(x.price)}</span>
      <button class="s tag ${x.paid ? 'paid' : 'unpaid'}" data-pay="${x.id}">${x.paid ? '✓ Payé' : 'À payer'}</button></div>
    ${overlap(x) ? '<div class="warnbox">⚠ Chevauche une autre réservation ou une sono avec batterie</div>' : ''}</div>`;
}

function viewSono() {
  const l = items.filter(x => x.type === 'sono').sort((a, b) => sKey(b.from, b.fromTime).localeCompare(sKey(a.from, a.fromTime)));
  return l.map(x => `<div class="card" data-open="${x.id}">
    <div class="row"><b>${esc(x.client)}</b>${x.battery ? '<span class="tag unpaid">Avec batterie</span>' : '<span class="tag">Sans batterie</span>'}</div>
    <div class="mut">${esc(whenTxt(x.from, x.fromTime))} → ${esc(whenTxt(x.to, x.toTime))}</div>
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
    ...items.filter(x => x.type === 'sono' && x.paid && ok(x.from)).map(x => ({ id: x.id, date: x.from, kind: 'Sono', num: '', name: x.client, phone: x.phone || '', detail: `${x.what || ''}${x.battery ? ' · avec batterie' : ''} (${whenTxt(x.from, x.fromTime)} au ${whenTxt(x.to, x.toTime)})`, amount: x.price || 0 }))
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
    <label>Batterie<select name="battery"><option value="0" ${o.battery ? '' : 'selected'}>Sans batterie</option><option value="1" ${o.battery ? 'selected' : ''}>Avec batterie (petite salle bloquée pendant la location)</option></select></label>
    <div class="row"><label style="flex:1">Du<input name="from" type="date" value="${esc(o.from)}" required></label>
    <label style="flex:1">Heure de début<input name="fromTime" type="time" value="${esc(o.fromTime)}" required></label></div>
    <div class="row"><label style="flex:1">Au<input name="to" type="date" value="${esc(o.to)}" required></label>
    <label style="flex:1">Heure de fin<input name="toTime" type="time" value="${esc(o.toTime)}" required></label></div>
    <label>Prix (Ar)<input name="price" type="number" value="${o.price ?? ''}"></label>`;
  if (t === 'depense') body = `
    <label>Description<input name="desc" value="${esc(o.desc)}" placeholder="ex : ampoules, cordes, électricité du studio…" required></label>
    <label>Montant (Ar)<input name="amount" type="number" min="0" value="${o.amount ?? ''}" required></label>
    <label>Date<input name="date" type="date" value="${esc(o.date)}" required></label>`;
  d.innerHTML = `<form method="dialog"><h3 style="margin-top:0">${o.id ? 'Modifier' : 'Ajouter'}</h3>${body}
    <div class="foot"><div id="ovl" class="warnbox"></div>
    <div class="row"><button type="button" id="del" class="${o.id ? '' : 'hide'}">Supprimer</button>
    <span><button type="button" id="cx">Annuler</button> <button class="p" id="sv" value="ok">Enregistrer</button></span></div></div></form>`;
  const f = $('form', d);
  const sig = () => t === 'resa' ? [f.room.value, f.start.value, f.end.value].join('|') : '';
  const sig0 = sig();
  const sonoNow = () => ({ ...o, battery: f.battery.value === '1', from: f.from.value, to: f.to.value, fromTime: f.fromTime.value, toTime: f.toTime.value });
  const auto = () => {
    if (t === 'sono') { $('#ovl').textContent = sonoConflict(sonoNow()); return; }
    if (t !== 'resa') return;
    const p = price(f.room.value, f.start.value, f.end.value);
    // Une réservation existante garde son prix tant que salle et heures ne changent pas
    if (!f.price.dataset.touched && (!o.id || sig() !== sig0)) f.price.value = p || f.price.value;
    $('#auto').textContent = p ? `(calculé : ${ar(p)})` : '';
    const tmp = { ...o, date: f.date.value, room: f.room.value, start: f.start.value, end: f.end.value };
    $('#ovl').textContent = f.start.value && f.end.value && toMin(f.end.value) > toMin(f.start.value) && overlap(tmp) ? freeInfo(tmp) : '';
  };
  if (t === 'resa') {
    f.price.addEventListener('input', () => f.price.dataset.touched = 1);
    ['room', 'date', 'start', 'end'].forEach(n => f[n].addEventListener('change', auto)); auto();
  }
  if (t === 'sono') { ['battery', 'from', 'to', 'fromTime', 'toTime'].forEach(n => f[n].addEventListener('change', auto)); auto(); }
  $('#cx').onclick = () => d.close();
  $('#del').onclick = async () => { if (confirm('Supprimer ?')) { await store.remove(o.id); d.close(); } };
  f.onsubmit = async e => {
    e.preventDefault();
    const data = { ...o };
    new FormData(f).forEach((v, k) => data[k] = (k === 'price' || k === 'amount') ? Number(v) || 0 : k === 'battery' ? v === '1' : v);
    if (t === 'resa') {
      if (toMin(data.end) <= toMin(data.start)) return ($('#ovl').textContent = 'Heure de fin avant le début');
      if (overlap(data)) { $('#ovl').textContent = freeInfo(data); return; }
      if (!data.num) data.num = nextNum();
    }
    if (t === 'sono') {
      if (sKey(data.to, data.toTime) <= sKey(data.from, data.fromTime)) return ($('#ovl').textContent = 'La fin doit être après le début');
      const c = sonoConflict(data);
      if (c) { $('#ovl').textContent = c; return; }
    }
    const sv = $('#sv'); sv.disabled = true;
    try { await store.save(data); }
    catch (er) { sv.disabled = false; return ($('#ovl').textContent = er && er.code === 'permission-denied' ? "Refusé : ce compte n'a pas accès (vérifie les e-mails dans les règles Firestore)" : "Échec de l'enregistrement"); }
    sv.disabled = false; d.close(); toast(useCloud && !online ? "Gardé sur l'appareil · envoyé au retour d'internet" : 'Enregistré');
  };
  d.showModal();
}

// ---------- Réglages : tarif par défaut ----------
function applySettings(dd) {
  Object.keys(TARIFS).forEach(k => { if (typeof dd[k] === 'number' && dd[k] >= 0) TARIFS[k] = dd[k]; });
  tarifInfo = { by: dd.updatedBy, at: dd.updatedAt }; render();
}
function openSettings() {
  const d = $('#dlg'), rooms = Object.keys(TARIFS);
  const info = tarifInfo.at ? `Dernière modification : ${new Date(tarifInfo.at).toLocaleString('fr-FR')}${tarifInfo.by ? ' par ' + tarifInfo.by : ''}` : '';
  d.innerHTML = `<form method="dialog"><h3 style="margin-top:0">Tarif par défaut</h3>
    <p class="mut">Prix par heure. Le nouveau tarif s'applique seulement aux nouvelles réservations ; les anciennes gardent leur prix.</p>
    ${rooms.map((r, i) => `<label>${esc(r)} (Ar par heure)<input name="r${i}" type="number" min="0" step="100" value="${TARIFS[r]}" required></label>`).join('')}
    ${useCloud ? `<label>Ton mot de passe (pour confirmer)<input name="pw" type="password" autocomplete="current-password"></label>
      <p class="mut" style="font-size:13px;margin:6px 0 0">Seuls les administrateurs peuvent changer le tarif.</p>`
      : `<p class="mut" style="font-size:13px;margin:6px 0 0">Mode local : ce réglage n'est pas protégé par un mot de passe.</p>`}
    ${info ? `<p class="mut" style="font-size:13px;margin:8px 0 0">${esc(info)}</p>` : ''}
    ${useCloud ? `<p class="mut" style="font-size:13px;margin:14px 0 0">Compte : <b>${esc(store.email ? store.email() : '')}</b></p><button type="button" id="out" style="margin-top:6px">Se déconnecter</button>` : ''}
    <div class="foot"><div id="ovl" class="warnbox"></div><div class="row"><span></span><span><button type="button" id="cx">Fermer</button> <button class="p" id="ok" value="ok">Changer le tarif</button></span></div></div></form>`;
  if (useCloud) $('#out').onclick = () => {
    if (!confirm(online ? 'Se déconnecter de ce compte sur cet appareil ?' : "Tu n'as pas internet : les changements non envoyés pourraient être perdus. Se déconnecter quand même ?")) return;
    store.logout().finally(() => location.reload());
  };
  const f = $('form', d), err = m => { $('#ovl').textContent = m; };
  $('#cx').onclick = () => d.close();
  f.onsubmit = async e => {
    e.preventDefault(); err('');
    const vals = {}; rooms.forEach((r, i) => vals[r] = Math.round(Number(f['r' + i].value)));
    if (rooms.some(r => !(vals[r] >= 0))) return err('Entre un tarif valide pour chaque salle.');
    if (rooms.every(r => vals[r] === TARIFS[r])) return err('Aucun changement.');
    if (useCloud && !online) return err('Aucune connexion internet');
    if (useCloud && !f.pw.value) return err('Entre ton mot de passe pour confirmer.');
    const btn = $('#ok'); btn.disabled = true;
    try { await store.saveTarifs(vals, useCloud ? f.pw.value : ''); Object.assign(TARIFS, vals); toast('Tarif changé'); d.close(); render(); }
    catch (er) {
      const c = er && er.code;
      err(['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials'].includes(c) ? 'Mot de passe incorrect.'
        : c === 'auth/network-request-failed' || c === 'net' ? 'Aucune connexion internet'
        : c === 'auth/too-many-requests' ? 'Trop d\'essais. Réessaie plus tard.'
        : c === 'permission-denied' ? 'Refusé : seuls les administrateurs peuvent changer le tarif (et les nouvelles règles Firestore du guide doivent être publiées).'
        : 'Échec : ' + (c || 'erreur'));
    } finally { btn.disabled = false; }
  };
  d.showModal();
}

const blank = {
  plan: () => ({ type: 'resa', date: day, room: Object.keys(TARIFS)[0], paid: false }),
  sono: () => ({ type: 'sono', from: day, to: day, paid: false, back: false }),
  argent: () => ({ type: 'depense', date: iso(new Date()) })
};

// ---------- Événements ----------
const safe = p => p.catch(er => toast(er && er.code === 'permission-denied' ? 'Refusé : accès non autorisé (règles Firestore)' : "Échec de l'enregistrement"));
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-t],[data-day],[data-shift],[data-card],[data-vback],[data-exp],[data-exclear],[data-vtoday],[data-pay],[data-back],[data-open],#fab,#gear');
  if (!t) return;
  const find = id => items.find(x => x.id === id);
  if (t.dataset.t) { tab = t.dataset.t; if (tab === 'argent') volaOpen = null; return render(); }
  if (t.dataset.card) { volaOpen = t.dataset.card; window.scrollTo(0, 0); return render(); }
  if (t.dataset.vback) { volaOpen = null; return render(); }
  if (t.dataset.day) { day = t.dataset.day; return render(); }
  if (t.dataset.shift) { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + Number(t.dataset.shift)); day = iso(d); return render(); }
  if (t.dataset.pay) { const o = find(t.dataset.pay); return safe(store.save({ ...o, paid: !o.paid })); }
  if (t.dataset.back) { const o = find(t.dataset.back); return safe(store.save({ ...o, back: !o.back })); }
  if (t.dataset.vtoday) { vDay = vMonth = ''; return render(); }
  if (t.dataset.exclear) { exFrom = exTo = ''; return render(); }
  if (t.dataset.exp) { return t.dataset.exp === 'csv' ? exportCSV() : exportPDF(); }
  if (t.dataset.open) { if (e.target.closest('a')) return; return openForm({ ...find(t.dataset.open) }); }
  if (t.id === 'gear') return openSettings();
  if (t.id === 'fab') openForm(blank[tab]());
});

async function boot() {
  if (booting) return; booting = true;
  try { store = useCloud ? await cloudStore() : localStore(); }
  catch (err) {
    needBoot = true;
    $('#login').classList.remove('hide');
    await checkNet();
    $('#lerr').textContent = online ? 'Impossible de charger Firebase. Vérifie config.js.' : 'Aucune connexion internet';
    booting = false; return;
  }
  needBoot = false; $('#lerr').textContent = '';
  $('#mode').textContent = store.label;
  if (useCloud) {
    $('#login').classList.remove('hide');
    $('#lgo').onclick = async () => {
      $('#lerr').textContent = '';
      if (!online) { $('#lerr').textContent = 'Aucune connexion internet'; return; }
      try { await store.login($('#lm').value, $('#lp').value); }
      catch (er) {
        const c = er && er.code;
        $('#lerr').textContent = c === 'auth/network-request-failed' ? 'Aucune connexion internet'
          : c === 'auth/too-many-requests' ? 'Trop d\'essais. Réessaie dans quelques minutes.' : 'E-mail ou mot de passe incorrect.';
      }
    };
  }
  const started = store.start(list => { live = list; setItems(); $('#login').classList.add('hide'); $('#app').classList.remove('hide'); render(); }, applySettings);
  if (!useCloud) await started;
  booting = false;
  ['studio-auto', 'studio-lastday', 'studio-lastmonth'].forEach(k => { try { localStorage.removeItem(k); } catch { } });
}

boot();
checkNet();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

