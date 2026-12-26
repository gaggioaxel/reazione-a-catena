import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence, signInAnonymously, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getDatabase, connectDatabaseEmulator, ref, get, set, update, remove, onValue, onDisconnect, serverTimestamp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js';
import { firebaseConfig } from './config.js?v=7';
import { page, DIRS } from './page.js?v=7';

// Valori di partenza: stanno tutti in default.json. Se manca qualcosa il gioco va avanti con quello che c'è.
let D = {}, badDefaults = '';
try { D = await (await fetch(new URL('default.json', import.meta.url), { cache: 'no-cache' })).json() }
catch (e) { console.warn(e); badDefaults = 'Il file default.json non si legge: controlla virgole e virgolette. Puoi comunque scrivere i testi a mano.' }
const num = (v, min, max, d) => Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
const rows = (v, f) => (Array.isArray(v) ? v : []).map(f).filter(Boolean).join('\n');
const PM = D.paroleMancanti || {}, IV = D.intesaVincente || {};
const STORY = Array.isArray(PM.testo) ? PM.testo.join('\n') : String(PM.testo ?? '');
const WORDS = rows(IV.parole, x => x?.parola && Array.isArray(x.proibite) && `${x.parola}: ${x.proibite.join(', ')}`);
const TEAMS = rows(D.squadreRivali, x => Array.isArray(x) && x.length === 2 && x.join(' | ')) || 'Rossi | Blu';
const LETTER = num(PM.secondiPerLettera, 1, 60, 3) * 1000, ERRORS = Math.round(num(PM.erroriPerLettera, 1, 10, 3));
const SECS = Math.round(num(IV.secondi, 10, 600, 60)), PEN = Math.round(num(IV.puntiPersiSeSbaglia, 0, 10, 1)), PASSES = Math.round(num(IV.passi, 0, 20, 3));

const GAME = document.body.dataset.game;   // ogni sottopagina è un gioco, con le sue sale
document.body.insertAdjacentHTML('afterbegin', page(GAME));

const EMU = ['localhost', '127.0.0.1'].includes(location.hostname) && location.search.includes('emu');
const app = initializeApp(EMU ? { apiKey: 'demo', projectId: 'demo-catena', databaseURL: 'https://demo-catena-default-rtdb.firebaseio.com' } : firebaseConfig);
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence] });
const db = getDatabase(app);
if (EMU) { connectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true }); connectDatabaseEmulator(db, '127.0.0.1', 9100); }

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ls = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem('catena-' + k)) ?? d } catch { return d } },
  set(k, v) { try { localStorage.setItem('catena-' + k, JSON.stringify(v)) } catch {} }
};
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a };
const other = t => t === 'a' ? 'b' : 'a';

let me = null;          // uid anonimo
let code = null;        // sala aperta
let R = null;           // copia della sala
let word = null;        // parola segreta, solo per gli Scambisti
let H = null;           // stato privato del presentatore (storiella e mazzo), solo su questo dispositivo
let view = 'home';      // schermata scelta dal presentatore quando la sala è in attesa
let offset = 0, pending = false, stops = [], stopWord = null, wasIn = false;

const isHost = () => !!R && R.host === me;
const now = () => Date.now() + offset;
const at = p => ref(db, `rooms/${code}/${p}`);
const players = () => Object.entries(R?.players || {}).map(([id, p]) => ({ id, ...p }));
// Nessun nome: ogni telefono ha un ID anonimo che non si vede mai, a schermo ci sono solo i ruoli.
// I posti liberi li apre il presentatore (slots); chi tocca per primo un posto lo occupa.
const teamSize = () => Object.keys(R?.slots || {}).filter(k => k[0] === 'a').length;
const seatList = () => GAME === 'intesa' ? [['i', 'Intenditore'], ['s1', 'Scambista'], ['s2', 'Scambista']] : Array.from({ length: teamSize() }, (_, i) => [`${i + 1}`, `Concorrente ${i + 1}`]);
const slotsFor = n => Object.fromEntries((GAME === 'intesa' ? ['i', 's1', 's2'] : Array.from({ length: n }, (_, i) => i + 1)).flatMap(k => [['a_' + k, true], ['b_' + k, true]]));
const seatOf = id => Object.keys(R?.seats || {}).find(k => R.seats[k] === id);
const mySeat = () => seatOf(me);
const seatName = k => seatList().find(x => x[0] === k.slice(2))?.[1] || '';
const teamOf = id => seatOf(id)?.[0];
const seatedIn = t => Object.keys(R?.seats || {}).filter(k => k[0] === t).length;
const roleName = id => { const k = seatOf(id); return k ? `${R.teams[k[0]]}, ${seatName(k).toLowerCase()}` : 'un concorrente' };
const score = () => ({ a: 0, b: 0, ...(R?.pub?.score || {}) });
const role = () => R?.pub?.g === 'intesa' ? R.pub.roles?.[me] : undefined;

/* ---------- testi ---------- */
const parseStory = t => {
  const p = t.split(/\*+([^*\n]*[\p{L}\p{N}][^*\n]*)\*+/u), items = [];   // *PAROLA*
  for (let i = 0; i + 1 < p.length; i += 2) items.push({ t: p[i], w: p[i + 1].trim() });
  return { items, tail: p.at(-1) };
};
const parseWords = t => {
  const good = [], bad = [];
  t.split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return;
    const k = l.indexOf(':'), w = (k < 0 ? l : l.slice(0, k)).trim(), f = k < 0 ? [] : l.slice(k + 1).split(/[,;]/).map(x => x.trim()).filter(Boolean);
    w && f.length ? good.push({ w, f }) : bad.push(i + 1);
  });
  return { good, bad };
};
const isLetter = c => /[\p{L}\p{N}]/u.test(c);
const letters = w => [...w].filter(isLetter).length;
const mask = (w, r) => [...w].map(c => !isLetter(c) ? c : r-- > 0 ? c : '_').join('');

/* ---------- suoni ---------- */
let ac = null;
const wake = () => { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume().catch(() => {}) } catch {} };
addEventListener('pointerdown', wake, true);
const tone = (f, d, t0 = 0, type = 'triangle', v = .2) => {
  if (!ac || ac.state !== 'running') return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + t0;
  o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d);
};
const fx = {
  buzz() { tone(620, .12, 0, 'square', .12); tone(930, .3, .1, 'square', .12) },
  ok() { tone(880, .12); tone(1320, .2, .08) },
  no() { tone(150, .45, 0, 'sawtooth', .2) },
  shuffle() { for (let i = 0; i < 10; i++) tone(500 + Math.random() * 900, .04, i * .065, 'square', .04); tone(1200, .15, .7) },
  tick() { tone(1000, .05, 0, 'square', .05) },
  end() { [392, 330, 262].forEach((f, i) => tone(f, .4, i * .2)) }
};

/* ---------- entrare e uscire ---------- */
const flash = t => { $('homeMsg').textContent = t || ''; $('homeMsg').hidden = !t };
const close = msg => {
  stops.forEach(f => f()); stops = []; stopWord?.(); stopWord = null;
  code = R = word = H = null; wasIn = pending = false; view = 'home';
  history.replaceState(null, '', location.pathname + location.search);
  flash(msg); render();
};
const listen = c => {
  stops.forEach(f => f()); code = c; H = ls.get('game-' + GAME);
  if (H?.code !== c) H = null;
  if (location.hash !== '#' + c) history.replaceState(null, '', location.pathname + location.search + '#' + c);
  view = 'lobby';
  stops = [
    onValue(ref(db, 'rooms/' + c), s => {
      const old = R; R = s.val();
      if (!R) return close('La sala è stata chiusa.');
      if (!isHost()) {
        if (R.players?.[me]) wasIn = true;
        else if (wasIn) return close('Il presentatore ti ha tolto dalla sala.');
      }
      react(old); render();
    }, () => close('Non riesco a leggere la sala. Riprova.')),
    onValue(ref(db, '.info/connected'), s => {
      if (!s.val() || !code) return;
      if (R?.players?.[me]) { onDisconnect(at(`players/${me}/on`)).set(false); set(at(`players/${me}/on`), true).catch(() => {}) }
    })
  ];
};
// un codice dell'altro gioco porta alla pagina giusta
const elsewhere = (v, c) => { if (!v.game || v.game === GAME || !DIRS[v.game]) return false; location.href = `../${DIRS[v.game]}/${location.search}#${c}`; return true };
const join = async c => {
  const s = await get(ref(db, 'rooms/' + c));
  if (!s.exists()) return flash(`Non trovo la sala ${c}. Controlla il codice.`);
  const v = s.val();
  if (elsewhere(v, c)) return;
  if (v.host === me) return listen(c);
  const p = { on: true, j: v.players?.[me]?.j || Math.round(now()) };
  code = c;
  await set(at('players/' + me), p);
  await onDisconnect(at(`players/${me}/on`)).set(false);   // dopo: le regole vogliono che il giocatore esista già
  ls.set('last-' + GAME, c); flash(); listen(c);
};
const parsePairs = t => t.split(/\r?\n/).map(l => l.split(/\s*[|;]\s*/).map(x => x.trim().slice(0, 24)).filter(Boolean)).filter(p => p.length === 2);
const twoTeams = () => {
  const all = parsePairs($('tTeams').value), fresh = all.filter(p => p[0] !== R?.teams.a && p[0] !== R?.teams.b);
  const [a, b] = shuffle((fresh.length ? fresh : all.length ? all : parsePairs(TEAMS))[Math.floor(Math.random() * (fresh.length || all.length || 1))]);
  return { a, b };
};
const create = async () => {
  for (let i = 0; i < 6; i++) {
    const c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVZ'[Math.floor(Math.random() * 21)]).join('');
    if ((await get(ref(db, 'rooms/' + c))).exists()) continue;
    await set(ref(db, 'rooms/' + c), { host: me, game: GAME, at: serverTimestamp(), teams: twoTeams(), ...(GAME === 'intesa' && { slots: slotsFor() }), pub: { g: 'lobby', score: { a: 0, b: 0 } } });
    ls.set('last-' + GAME, c); flash(); return listen(c);
  }
  throw new Error('codici');
};

/* ---------- presentatore: scritture ---------- */
const fail = e => { console.error(e); $('status').textContent = 'Non salvato: controlla la connessione e riprova.' };
// Stato pubblico, prenotazione e parola segreta cambiano insieme, in un'unica scrittura.
const push = (pub, w) => {
  ls.set('game-' + GAME, H);
  const u = { [`rooms/${code}/pub`]: { ...pub, k: (R.pub.k || 0) + 1 }, [`rooms/${code}/buzz`]: null };
  if (w !== undefined) u['words/' + code] = w;
  return update(ref(db), u).catch(fail);
};
const toLobby = () => { H = null; view = 'lobby'; push({ g: 'lobby', score: score() }, null) };

/* le parole mancanti: una lettera ogni LETTER ms dall'ultima, oppure dopo ERRORS errori di fila */
const letterLeft = () => { const p = R.pub; return p.next ? Math.max(0, Math.min(LETTER, p.next - (R.buzz ? R.buzz.t : now()))) : p.lf ?? LETTER };
const storyPub = (sc, run = false, ms = LETTER) => {
  const done = H.i >= H.items.length;
  const s = H.items.slice(0, H.i).map((x, i) => ({ t: x.t, w: x.w, by: H.by[i] }));
  const p = { g: 'story', score: sc, open: !done, s, n: H.items.length };
  if (done) p.tail = H.tail;
  else { p.cur = { t: H.items[H.i].t, m: mask(H.items[H.i].w, H.r) }; p.err = H.err; if (run) p.next = Math.round(now() + ms); else p.lf = ms }
  return p;
};
// Ritocchi che non devono cancellare una prenotazione in arrivo.
const patch = o => { ls.set('game-' + GAME, H); return update(at('pub'), o).catch(fail) };
const story = {
  start() {
    const p = parseStory($('tStory').value);
    if (!p.items.length) { view = 'editStory'; return render() }
    H = { code, g: 'story', ...p, i: 0, r: 0, err: 0, by: [], hist: [] }; push(storyPub(score()), null);
  },
  save() { H.hist = [...H.hist.slice(-19), { i: H.i, r: H.r, err: H.err, by: [...H.by], sc: score() }] },
  nextWord(by) { H.by[H.i] = by; H.i++; H.r = H.err = 0 },
  ok() {
    const t = teamOf(R.buzz?.u); if (!t) return story.reopen();
    story.save(); const sc = score(); sc[t]++; story.nextWord(t); push(storyPub(sc));
  },
  no() {
    story.save();
    if (++H.err >= ERRORS) return story.reveal();
    push(storyPub(score(), !!R.pub.next, Math.max(300, letterLeft())));
  },
  letter() { story.save(); story.reveal() },
  reveal() {
    H.r++; H.err = 0;
    if (H.r >= letters(H.items[H.i].w)) { story.nextWord('-'); push(storyPub(score())) }   // uscita tutta: nessun punto
    else push(storyPub(score(), !!R.pub.next));
  },
  auto() {
    if (H.r + 1 >= letters(H.items[H.i].w)) return story.letter();
    H.r++; H.err = 0; patch({ 'cur/m': mask(H.items[H.i].w, H.r), err: 0, next: Math.round(now() + LETTER) });
  },
  go() { patch({ next: Math.round(now() + letterLeft()), lf: null }) },
  stop() { patch({ next: null, lf: letterLeft() }) },
  reopen() { push(storyPub(score(), !!R.pub.next, Math.max(300, letterLeft()))) },
  undo() { const h = H.hist.pop(); if (!h) return; H.i = h.i; H.r = h.r; H.err = h.err; H.by = h.by; push(storyPub(h.sc)) }
};

/* l'intesa vincente */
const draw = () => {
  if (!H.deck.length) H.deck = shuffle(parseWords($('tWords').value).good);
  H.card = H.deck.shift();
  ls.set('used', [...new Set([...ls.get('used', []), H.card.w])]);
};
const left = () => { const p = R.pub; return p.ph === 'run' ? Math.max(0, Math.min(p.left, p.end - (R.buzz ? R.buzz.t : now()))) : p.left };
const intesa = {
  start(team, roles, ms, pen) {
    const all = parseWords($('tWords').value).good, used = ls.get('used', []);
    let deck = all.filter(x => !used.includes(x.w));
    if (!deck.length) { deck = all; ls.set('used', []) }
    H = { code, g: 'intesa', deck: shuffle(deck), pen }; draw();
    push({ g: 'intesa', ph: 'ready', open: false, team, roles, left: ms, pts: 0, pass: 0, fresh: true, score: score() }, null);
  },
  go() { const p = R.pub, l = left(); push({ ...p, ph: 'run', open: true, left: l, end: Math.round(now() + l), last: null, fresh: null }, H.card) },
  pause() { push({ ...R.pub, ph: 'stop', open: false, left: left(), end: null }) },
  judge(d, why) {
    const p = R.pub, l = left(), sc = score(), last = { w: H.card.w, r: why }; sc[p.team] += d; draw();
    push({ ...p, ph: l > 0 ? 'stop' : 'end', open: false, left: l, end: null, pts: p.pts + d, score: sc, last, fresh: true }, null);
  },
  pass() { const p = R.pub, l = left(), last = { w: H.card.w, r: 'pass' }; draw(); push({ ...p, left: l, pass: p.pass + 1, last }, H.card) },
  end() { return push({ ...R.pub, ph: 'end', open: false, left: 0, end: null, last: { w: H?.card?.w || '', r: 'time' } }, null) }
};

const acts = {
  sOk: story.ok, sNo: story.no, sGo: story.go, sStop: story.stop, sLetter: story.letter, sReopen: story.reopen, sUndo: story.undo,
  iGo: intesa.go, iPause: intesa.pause, iPass: intesa.pass,
  iOk: () => intesa.judge(1, 'ok'), iNo: () => intesa.judge(-H.pen, 'no'), iFoul: () => intesa.judge(-H.pen, 'foul'),
  next: () => { const t = other(R.pub.team); toLobby(); openSetup(t) }, lobby: toLobby
};
let lastAct = 0;
$('ctrl').onclick = e => {
  const a = e.target.closest('[data-a]')?.dataset.a;
  if (!a || performance.now() - lastAct < 250) return;   // evita il doppio tocco sul tasto che cambia sotto il dito
  lastAct = performance.now(); acts[a]();
};
$('score').onclick = e => {
  const b = e.target.closest('[data-d]'); if (!b || !isHost()) return;
  const t = b.dataset.t; set(at('pub/score/' + t), score()[t] + +b.dataset.d).catch(fail);
};

/* ---------- reazioni ai cambiamenti ---------- */
const react = old => {
  const p = R.pub, o = old?.pub;
  if (R.buzz && !old?.buzz) { if (R.buzz.u !== me || !pending) fx.buzz(); navigator.vibrate?.(80) }
  if (p.g === 'story' && o?.g === 'story' && p.cur && (p.s || []).length === (o.s || []).length) {
    const was = [...(o.cur?.m || '')]; let n = 0;
    [...p.cur.m].forEach((c, i) => { if (was[i] === '_' && c !== '_') { spin.set(i, performance.now() + SPIN); n++ } });
    if (n) fx.shuffle();
  } else spin.clear();
  if (o && o.k !== p.k && p.g !== 'lobby' && o.g === p.g) {
    const d = p.score.a + p.score.b - o.score.a - o.score.b;
    if (p.ph === 'end' && p.last?.r === 'time') fx.end(); else if (d > 0) fx.ok(); else if (d < 0 || (old.buzz && !R.buzz && p.ph !== 'run')) fx.no();
  }
  if (role() === 's') { stopWord ??= onValue(ref(db, 'words/' + code), s => { word = s.val(); render() }, () => { stopWord = null }) }
  else if (stopWord) { stopWord(); stopWord = word = null }
  if (p.g !== 'lobby') lockScreen();
};
let lock = null;
const lockScreen = async () => { try { if (!lock || lock.released) { lock = 1; lock = await navigator.wakeLock.request('screen') } } catch { lock = null } };
document.addEventListener('visibilitychange', () => { if (!document.hidden && R && R.pub.g !== 'lobby') lockScreen() });

const buzz = async () => {
  if (pending || R?.buzz || !R?.pub.open || $('buzzer').disabled) return;
  pending = true; render();
  try { await set(at('buzz'), { u: me, s: mySeat(), t: serverTimestamp(), k: R.pub.k }); fx.buzz() } catch {}   // rifiutata: qualcuno è arrivato prima
  pending = false; render();
};
$('buzzer').addEventListener('pointerdown', e => { if (e.button === 0) buzz() });
$('buzzer').addEventListener('click', buzz);

/* effetto del programma: la lettera nuova scorre a caso prima di fermarsi */
const SPIN = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 750, spin = new Map(), ABC = 'ABCDEFGHILMNOPQRSTUVZ';
const rnd = () => ABC[Math.floor(Math.random() * ABC.length)];
setInterval(() => {
  for (const [i, end] of spin) {
    const e = document.querySelector(`.tiles i[data-p="${i}"]`), stop = performance.now() >= end;
    if (stop) spin.delete(i);
    if (e) { e.textContent = stop ? e.dataset.c : rnd(); e.classList.toggle('spin', !stop) }
  }
}, 60);
setInterval(() => {
  const p = R?.pub; if (p?.g !== 'story' || !p.cur) return;
  const f = document.querySelector('.fuse i'); if (f) f.style.width = letterLeft() / LETTER * 100 + '%';
  if (isHost() && H && p.next && !R.buzz && now() >= p.next) story.auto();
}, 100);

let sec = -1, closing = false;
setInterval(() => {
  if (R?.pub.g !== 'intesa') return;
  const l = left(), s = Math.ceil(l / 1000), run = R.pub.ph === 'run' && !R.buzz;
  $('clock').textContent = s; $('clock').className = 'big' + (R.buzz ? ' ice' : s <= 10 ? ' low' : '');
  if (s !== sec) { if (run && s <= 10 && s > 0) fx.tick(); sec = s }
  // mezzo secondo di margine per una prenotazione partita in tempo e ancora in viaggio
  if (isHost() && H && run && now() > R.pub.end + 500 && !closing) { closing = true; intesa.end().finally(() => closing = false) }
}, 100);

/* ---------- disegno ---------- */
const btn = (a, t, c = '', dis = false) => `<button data-a="${a}" class="${c}"${dis ? ' disabled' : ''}>${t}</button>`;
const tiles = m => `<div class="tiles">${[...m].map((c, i) => c === '_' ? '<i class="h"></i>' : isLetter(c) ? `<i data-p="${i}" data-c="${esc(c)}"${spin.has(i) ? ' class="spin"' : ''}>${spin.has(i) ? rnd() : esc(c)}</i>` : `<i class="sp">${esc(c)}</i>`).join('')}</div><div class="fuse"><i style="width:${letterLeft() / LETTER * 100}%"></i></div><p class="errs">${'●'.repeat(R.pub.err || 0)}${'○'.repeat(ERRORS - (R.pub.err || 0))} errori di fila</p>`;
const br = t => esc(t).replace(/\n/g, '<br>');

function render() {
  const g = R?.pub?.g, screen = !R ? 'home' : g !== 'lobby' ? 'game' : isHost() ? view : 'lobby';
  for (const i of ['home', 'lobby', 'editTeams', 'editStory', 'editWords', 'setup', 'game']) $(i).hidden = i !== screen;
  document.body.classList.toggle('ishost', isHost());
  document.body.classList.toggle('solo', screen === 'game' && role() === 'i' && R.pub.ph !== 'end');
  if (screen === 'lobby') drawLobby();
  if (screen === 'setup') drawSetup();
  if (screen === 'game') { drawScore(); g === 'story' ? drawStory() : drawIntesa() }
}

let qrFor = '';
const drawQR = async () => {
  if (qrFor === code || !isHost()) return; qrFor = code;
  try {
    const q = (await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm')).default(0, 'M'); q.addData(link()); q.make();
    const n = q.getModuleCount(), c = $('qr'), x = c.getContext('2d'); c.width = c.height = n; x.fillStyle = '#fff'; x.fillRect(0, 0, n, n); x.fillStyle = '#1d1442';
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect(j, i, 1, 1);
    c.hidden = false;
  } catch { qrFor = '' }
};
const link = () => location.origin + location.pathname + location.search + '#' + code;

const drawLobby = () => {
  $('lCode').textContent = code; $('qr').hidden = !isHost() || qrFor !== code; drawQR();
  const ps = players(), sc = score(), h = isHost();
  const seat = mySeat();
  $('lMsg').textContent = h ? (ps.length ? `${ps.length === 1 ? 'Un telefono' : ps.length + ' telefoni'} in sala.` : 'Condividi il codice: chi entra compare qui.')
    : !teamSize() ? 'Il presentatore sta decidendo quanti giocatori per squadra.' : seat ? `Il tuo ruolo: ${seatName(seat)}, ${R.teams[seat[0]]}. Per cambiarlo tocca un altro posto.` : GAME === 'story' ? 'Scegli la tua squadra: tocca un posto libero.' : 'Tocca il tuo ruolo.';
  const off = id => R.players?.[id]?.on === false;
  const list = t => `<div class="seats">${seatList().map(([k, n]) => { const id = R.seats?.[`${t}_${k}`], mine = id === me;
    return `<button data-seat="${t}_${k}" class="${id ? mine ? 'mine' : 'taken' : ''}"${(h ? !id : id && !mine) ? ' disabled' : ''}><b>${n}</b><small>${!id ? 'libero' : mine ? 'sei tu' : off(id) ? 'scollegato' : 'occupato'}${h && id ? ', tocca per liberare' : ''}</small></button>` }).join('')}</div>`;
  $('teams').innerHTML = ['a', 'b'].map(t => `<div class="team ${t}"><h2>${esc(R.teams[t])}</h2><div class="pt">${esc(sc[t])}</div>${list(t)}</div>`).join('');
  if (h) {
    for (const [i, t] of [['nA', 'a'], ['nB', 'b']]) if (document.activeElement !== $(i)) $(i).value = R.teams[t];
    if (GAME === 'story') {
      const s = parseStory($('tStory').value).items.length;
      const n = teamSize(), a = seatedIn('a'), b = seatedIn('b');
      $('sInfo').textContent = !s ? 'Non ci sono ancora parole da scoprire.' : !n ? 'Prima scegli quanti giocatori per squadra.' : !a && !b ? `${s} parole da scoprire. Aspetta che scelgano la squadra.` : a !== b ? `Squadre non bilanciate: ${a} contro ${b}.` : `${s} parole da scoprire, ${a} contro ${b}. Si può partire.`;
      $('startStory').disabled = !s || !a || a !== b;
      for (const x of $('size').children) x.setAttribute('aria-pressed', +x.dataset.n === n);
    } else {
      const w = parseWords($('tWords').value).good.length;
      $('wInfo').textContent = `${w} parole pronte. Due danno gli indizi, uno indovina.`;
      $('prepTurn').disabled = !w || !Object.keys(R.seats || {}).length;
    }
  }
  $('leave').textContent = h ? 'Chiudi la sala' : 'Esci'; delete $('leave').dataset.sure;
};

const drawScore = () => {
  const sc = score(), h = isHost();
  $('score').innerHTML = ['a', 'b'].map(t => `<div class="${t}"><span class="nm">${esc(R.teams[t])}</span><span class="pt">${esc(sc[t])}</span>${h ? `<button data-t="${t}" data-d="-1" aria-label="Togli un punto">−</button><button data-t="${t}" data-d="1" aria-label="Aggiungi un punto">+</button>` : ''}</div>`).join('');
};
const verdict = () => { const s = score(); return s.a === s.b ? 'Parità!' : `In testa: ${R.teams[s.a > s.b ? 'a' : 'b']}!` };
const whoBox = () => { const t = teamOf(R.buzz.u) || 'a'; return `<div class="who ${t}">Prenotato: ${esc(GAME === 'intesa' ? 'Intenditore, ' + R.teams[t] : roleName(R.buzz.u))}</div>` };
const setBuzzer = (show, can) => {
  const b = $('buzzer'), mine = R.buzz?.u === me && !pending;
  b.hidden = !show; b.disabled = !can || pending || !!R.buzz; b.classList.toggle('mine', mine);
  b.textContent = mine ? 'Rispondi!' : 'Prenota';
};
const noHost = () => `<p>Questa partita è stata avviata da un'altra scheda o i dati del browser sono stati cancellati.</p>${btn('lobby', 'Torna alla sala', 'go')}`;

let seen = '';
const drawStory = () => {
  const p = R.pub, h = isHost(), done = !p.cur; $('clock').hidden = true;
  const by = x => x === 'a' || x === 'b' ? x : '';
  const txt = (p.s || []).map(x => `${br(x.t)}<mark class="${by(x.by)}">${esc(x.w)}</mark>`).join('');
  let html = `${h && H && !done ? tiles(p.cur.m) : ''}<div class="story">${txt}`;
  if (done) html += br(p.tail) + '</div>';
  else if (h && H) html += `${br(p.cur.t)}<mark id="cur">${esc(H.items[H.i]?.w)}</mark><span class="next">${H.items.slice(H.i + 1).map(x => `${br(x.t)}<b>${esc(x.w)}</b>`).join('')}${br(H.tail)}</span></div>`;
  else html += `${br(p.cur.t)}<span id="cur">…</span>${tiles(p.cur.m)}</div>`;
  $('stage').innerHTML = html;
  $('status').textContent = done ? `Finita! ${verdict()}` : R.buzz && !pending ? (R.buzz.u === me ? 'Hai prenotato tu: di\' la parola!' : `Risponde: ${roleName(R.buzz.u)}`) : h ? p.next ? 'Le lettere stanno uscendo.' : 'Leggi fino alla parola evidenziata, poi dai il via.' : `Parola ${(p.s || []).length + 1} di ${p.n}`;
  setBuzzer(!h && !done && !!mySeat(), p.open);
  const key = `${(p.s || []).length}${done}`; if (key !== seen) { seen = key; ($('cur') || $('stage')).scrollIntoView({ block: done ? 'start' : 'center' }) }
  if (h) $('ctrl').innerHTML = done ? `<div class="row">${H ? btn('sUndo', 'Annulla') : ''}${btn('lobby', 'Torna alla sala', 'go')}</div>` : !H ? noHost() : R.buzz
    ? `${whoBox()}<div class="row main">${btn('sNo', (p.err || 0) + 1 >= ERRORS ? 'Sbagliata: esce una lettera' : 'Sbagliata', 'no')}${btn('sOk', 'Giusta', 'ok')}</div><div class="row">${btn('sReopen', 'Annulla la prenotazione')}</div>`
    : `<div class="row main">${p.next ? btn('sStop', 'Ferma le lettere') : btn('sGo', 'Via alle lettere', 'go')}</div><div class="row">${btn('sLetter', '+1 lettera')}${btn('sUndo', 'Annulla', '', !H.hist.length)}${btn('lobby', 'Termina')}</div>`;
};

const RES = { ok: 'giusta!', no: 'sbagliata', foul: 'infrazione', pass: 'passata', time: 'tempo scaduto' };
const drawIntesa = () => {
  const p = R.pub, h = isHost(), r = role(), end = p.ph === 'end';
  $('clock').hidden = end;
  const last = p.last?.w ? `${p.last.w}: ${RES[p.last.r] || ''}` : '';
  $('status').textContent = end ? 'Tempo scaduto!' : R.buzz && !pending ? "Tempo fermo: risponde l'Intenditore" : p.ph === 'ready' ? 'Pronti a partire' : p.ph === 'stop' ? 'Tempo fermo' : `Gioca la squadra ${R.teams[p.team]}`;
  const card = c => `<div class="word"><div class="big">${esc(c.w)}</div><p class="lead">Parole proibite</p><ul>${(c.f || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  const idle = t => `<div class="word"><p class="lead">${esc(t)}</p>${last ? `<p>${esc(last)}</p>` : ''}</div>`;
  $('stage').innerHTML = end ? `<div class="word"><div class="big">${p.pts} ${Math.abs(p.pts) === 1 ? 'punto' : 'punti'}</div><p class="lead">${esc(R.teams[p.team])}</p>${last ? `<p>${esc(last)}</p>` : ''}<p>${esc(verdict())}</p></div>`
    : h ? (H?.card ? (last && !p.fresh ? `<p style="text-align:center">${esc(last)}</p>` : '') + (p.fresh ? idle(p.ph === 'ready' ? 'La prima parola compare quando avvii il tempo.' : 'La prossima parola compare quando riavvii il tempo.') : card(H.card)) : '')
    : r === 's' ? (word ? card(word) : idle('La parola compare appena parte il tempo.'))
    : idle('Stai guardando il turno.');
  setBuzzer(r === 'i' && !end, p.ph === 'run');
  if (h) $('ctrl').innerHTML = end ? `<div class="row">${btn('lobby', 'Torna alla sala')}${btn('next', 'Turno dell\'altra squadra', 'go')}</div>` : !H?.card ? noHost()
    : p.ph !== 'run' ? `<div class="row main">${btn('iGo', p.ph === 'ready' ? 'Avvia il tempo' : p.fresh ? 'Riavvia con la prossima parola' : 'Riavvia il tempo', 'go')}</div><div class="row">${btn('lobby', 'Termina il turno')}</div>`
    : R.buzz ? `${whoBox()}<div class="row main">${btn('iNo', 'Sbagliata', 'no')}${btn('iOk', 'Giusta', 'ok')}</div><div class="row">${btn('iGo', 'Riparti con la stessa parola')}</div>`
    : `<div class="row">${btn('iPass', `Passo (${Math.max(0, PASSES - p.pass)})`, '', p.pass >= PASSES)}${btn('iFoul', 'Detta una proibita', 'no')}${btn('iPause', 'Ferma il tempo', 'go')}</div>`;
};

/* preparazione del turno */
let S = { team: 'a' };
const openSetup = t => { S = { team: t }; view = 'setup'; render() };
const seated = k => { const id = R.seats?.[`${S.team}_${k}`]; return id && R.players?.[id] ? id : null };
const drawSetup = () => {
  $('pickTeam').innerHTML = ['a', 'b'].map(t => `<button class="${t}" data-t="${t}" aria-pressed="${S.team === t}">${esc(R.teams[t])}</button>`).join('');
  $('roles').innerHTML = seatList().map(([k, n]) => `<p><b>${n}</b><span>${seated(k) ? R.players[seated(k)].on === false ? 'scollegato' : 'pronto' : 'manca'}</span></p>`).join('');
  const m = !seated('i') ? "Manca l'Intenditore: deve toccare il suo posto nella sala." : !seated('s1') && !seated('s2') ? 'Manca almeno uno Scambista.' : '';
  $('rMsg').textContent = m; $('rMsg').hidden = !m; $('startTurn').disabled = !!m;
};
$('pickTeam').onclick = e => { const t = e.target.closest('[data-t]')?.dataset.t; if (t) openSetup(t) };
$('rotate').onclick = () => {
  const s = k => R.seats?.[`${S.team}_${k}`] || null, p = 'seats/' + S.team + '_';
  update(ref(db, 'rooms/' + code), { [p + 'i']: s('s1'), [p + 's1']: s('s2'), [p + 's2']: s('i') }).catch(fail);
};
$('startTurn').onclick = () => {
  const ok = Object.fromEntries(seatList().map(([k]) => [seated(k), k[0]]).filter(x => x[0]));
  ls.set('cfg2', { ...(+$('secs').value !== SECS && { secs: $('secs').value }), ...(+$('pen').value !== PEN && { pen: $('pen').value }) });
  intesa.start(S.team, ok, +$('secs').value * 1000, +$('pen').value);
};
if (GAME === 'story') $('startStory').onclick = story.start; else $('prepTurn').onclick = () => openSetup('a');

/* sala */
$('teams').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const seat = b.dataset.seat;
  if (seat) {
    if (isHost()) return remove(at('seats/' + seat)).catch(fail);
    const cur = mySeat(), u = {}; if (cur) u[cur] = null; if (cur !== seat) u[seat] = me;
    return update(at('seats'), u).catch(() => {});   // rifiutata: posto già preso
  }
};
if (GAME === 'story') $('size').onclick = e => {
  const n = +e.target.dataset.n; if (!n) return;
  const slots = slotsFor(n), seats = Object.fromEntries(Object.entries(R.seats || {}).filter(([k]) => slots[k]));
  update(ref(db, 'rooms/' + code), { slots, seats }).catch(fail);
};
// I nomi scritti dal presentatore arrivano a tutti mentre li digita.
const typed = () => ({ a: $('nA').value.trim().slice(0, 24) || 'Rossi', b: $('nB').value.trim().slice(0, 24) || 'Blu' });
let nameT = 0;
const saveNames = () => { clearTimeout(nameT); if (R && isHost()) { const t = typed(); if (t.a !== R.teams.a || t.b !== R.teams.b) set(at('teams'), t).catch(fail) } };
for (const i of ['nA', 'nB']) { $(i).oninput = () => { clearTimeout(nameT); nameT = setTimeout(saveNames, 400) }; $(i).onchange = saveNames }
$('reroll').onclick = () => { clearTimeout(nameT); set(at('teams'), twoTeams()).catch(fail) };
$('zero').onclick = () => set(at('pub/score'), { a: 0, b: 0 }).catch(fail);
$('share').onclick = async () => {
  let t = 'Link copiato'; try { await navigator.clipboard.writeText(link()) } catch { t = 'Usa il codice ' + code }
  $('share').textContent = t; setTimeout(() => $('share').textContent = 'Copia il link', 2000);
};
$('leave').onclick = async () => {
  const b = $('leave');
  if (isHost()) {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tocca ancora per chiudere'; return }
    const c = code; close(); ls.set('last-' + GAME, null);
    try { await remove(ref(db, 'words/' + c)); await remove(ref(db, 'rooms/' + c)) } catch (e) { console.error(e) }
  } else {
    const c = code, seat = mySeat(); close(); ls.set('last-' + GAME, null);
    try { await onDisconnect(ref(db, `rooms/${c}/players/${me}/on`)).cancel(); await update(ref(db, 'rooms/' + c), { ...(seat && { ['seats/' + seat]: null }), ['players/' + me]: null }) } catch (e) { console.error(e) }
  }
};
document.addEventListener('click', e => { const g = e.target.closest('[data-go]')?.dataset.go; if (g) { view = g; render(); scrollTo(0, 0) } });

/* testi del presentatore: si salvano in questo browser solo se diversi da default.json, così le modifiche al file arrivano a tutti */
const hash = t => { let x = 5381; for (const c of t) x = (x * 33 ^ c.codePointAt(0)) >>> 0; return x };
const OLD = [3749182220,3068835847,2254192968];   // testi di partenza che le prime versioni salvavano sempre
const keep = (k, v, def) => ls.set(k, v === def ? null : v);
const saved = (k, def) => { const v = ls.get(k); return typeof v === 'string' && !OLD.includes(hash(v)) ? v : def };
const checkStory = () => {
  const { items, tail } = parseStory($('tStory').value), w = items.map(x => x.w), caps = [...items.map(x => x.t), tail].join(' ').match(/(?<!\p{L})\p{Lu}{4,}(?!\p{L})/gu);
  $('sWords').textContent = (w.length ? `Da scoprire (${w.length}): ${w.join(', ')}.` : 'Nessuna parola tra asterischi.') + (caps ? ` In maiuscolo ma senza asterischi, quindi visibili: ${[...new Set(caps)].join(', ')}.` : '');
  keep('story', $('tStory').value, STORY);
};
$('sLoad').onclick = () => $('sFile').click();
$('sFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const b = await f.arrayBuffer(); let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { t = new TextDecoder('windows-1252').decode(b) }   // file salvati dal vecchio Blocco note
  $('tStory').value = t.replace(/\r\n?/g, '\n').trim(); checkStory();
};
const checkWords = () => { const { good, bad } = parseWords($('tWords').value); $('wCheck').textContent = `${good.length} parole pronte.` + (bad.length ? ` Mancano le proibite alla riga ${bad.join(', ')}.` : ''); keep('words', $('tWords').value, WORDS) };
const checkPairs = () => { const n = parsePairs($('tTeams').value).length; $('pCheck').textContent = `${n} coppie. Una per riga, con | in mezzo: Pandoro | Panettone.`; keep('teams', $('tTeams').value, TEAMS) };
$('tTeams').value = saved('teams', TEAMS); checkPairs(); $('tTeams').oninput = checkPairs;
$('pReset').onclick = () => { $('tTeams').value = TEAMS; checkPairs() };
$('tStory').value = saved('story', STORY); $('tWords').value = saved('words', WORDS); checkStory(); checkWords();
$('tStory').oninput = checkStory; $('tWords').oninput = checkWords;
$('sReset').onclick = () => { $('tStory').value = STORY; checkStory() };
$('wReset').onclick = () => { $('tWords').value = WORDS; checkWords() };
$('wrap').onclick = () => {
  const t = $('tStory'); let { selectionStart: a, selectionEnd: b, value: v } = t;
  if (a === b) { while (a > 0 && isLetter(v[a - 1])) a--; while (b < v.length && isLetter(v[b])) b++ }   // solo il cursore: prende la parola
  while (a < b && /\s/.test(v[a])) a++; while (b > a && /\s/.test(v[b - 1])) b--;
  if (a === b || /[*\n]/.test(v.slice(a, b)) || (v[a - 1] === '*' && v[b] === '*')) return t.focus();
  t.setRangeText(`*${v.slice(a, b).toUpperCase()}*`, a, b, 'end'); t.focus(); checkStory();
};
const pick = (id, v, label) => { if (![...$(id).options].some(o => o.value === String(v))) $(id).add(new Option(label, v), 0); $(id).value = v };
const cfg = ls.get('cfg2', {}); pick('secs', SECS, SECS + ' secondi'); pick('pen', PEN, `Perde ${PEN} punti`);
if (cfg.secs) $('secs').value = cfg.secs; if (cfg.pen) $('pen').value = cfg.pen;

/* ---------- avvio ---------- */
const busy = async (b, f) => { b.disabled = true; try { await f() } catch (e) { console.error(e); if (!R) code = null; flash('Non riesco a collegarmi. Controlla la connessione e riprova.') } b.disabled = false };
const login = async () => { me ??= (await signInAnonymously(auth)).user.uid };
$('fJoin').onsubmit = e => { e.preventDefault(); const c = $('code').value.trim().toUpperCase(); busy($('fJoin').querySelector('button'), async () => { await login(); await join(c) }) };
$('create').onclick = () => busy($('create'), async () => { await login(); await create() });
onValue(ref(db, '.info/serverTimeOffset'), s => offset = s.val() || 0);
let netT = 0; onValue(ref(db, '.info/connected'), s => { clearTimeout(netT); if (s.val()) $('net').hidden = true; else netT = setTimeout(() => $('net').hidden = !R, 2500) });
const fromHash = async () => {
  const h = location.hash.slice(1).toUpperCase(), c = /^[A-Z]{4}$/.test(h) ? h : ls.get('last-' + GAME);
  if (!c || c === code) return; if (R) return location.reload();
  $('code').value = c;
  try {   // con il link si entra subito, e chi era già in sala ritrova il suo ruolo
    await login(); const v = (await get(ref(db, 'rooms/' + c))).val();
    if (!v) { if (h) flash(`La sala ${c} non esiste più.`); $('code').value = ''; ls.set('last-' + GAME, null); return }
    if (R || !h || elsewhere(v, c)) return;
    await join(c);
  } catch (e) { console.error(e) }
};
addEventListener('hashchange', fromHash);
render(); if (badDefaults) flash(badDefaults); fromHash();
