'use strict';
/* Dartónico — entrenamiento de dardos, estadísticas y marcador local.
   Todo se guarda en localStorage del dispositivo (exportable desde Ajustes). */

const KEY = 'dartonico.v1';
const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);

// ---------- Utilidades ----------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const f1 = (n) => (n == null || !isFinite(n) ? '–' : (Math.round(n * 10) / 10).toFixed(1));
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '–');
const fdate = (t) => new Date(t).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
const $ = (sel) => document.querySelector(sel);

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.players)) {
      // Bob's 27 antiguos: una eliminación se guardaba con puntos negativos; ahora cuenta el doble alcanzado.
      for (const x of d.drills || []) {
        const m = x.key === 'bob27' && x.reach == null && x.score <= 0 && /ronda (\d+)/.exec(x.detail || '');
        if (m) { x.reach = Number(m[1]); x.score = 0; x.detail = `eliminado en D${x.reach > 20 ? '-Bull' : x.reach} (cuenta 0 para la media)`.replace('D-Bull', 'Bull'); }
      }
      return { sets: [], activeSet: {}, prefs: { input: 'board' }, party: [], ...d };
    }
  } catch (e) { /* datos corruptos o vacíos */ }
  const me = { id: uid(), name: 'Yo' };
  return { v: 1, players: [me], me: me.id, games: [], drills: [], party: [], sets: [], activeSet: {}, prefs: { input: 'board' }, currentMatch: null, currentDrill: null };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { alert('No se pudo guardar: ' + e.message); }
}

let S = load();
const ui = {
  tab: 'home',
  screen: S.currentMatch ? 'match' : S.currentDrill ? 'drill' : null,
  kp: '',
  pid: S.me,
  setup: { game: 'x01', players: [S.me], start: 501, legs: 1, doubleOut: true, cut: false, rounds: 7, cpu: 0 },
};
// ---------- Juegos de dardos ----------
// Cada jugador puede tener varios juegos. El activo se apunta en cada ejercicio y partida.
const setsOf = (pid, all = false) => S.sets.filter((x) => x.pid === pid && (all || !x.archived));
const setName = (id) => S.sets.find((x) => x.id === id)?.name ?? 'Sin indicar';
function activeSet(pid) {
  const id = S.activeSet[pid];
  return setsOf(pid).some((x) => x.id === id) ? id : null;
}
// ctx: dónde está el selector ('' = juego activo, 'drill' = ejercicio en curso, 'match' = jugador i de la partida).
function setSelect(pid, cur = activeSet(pid), ctx = '', i = '') {
  const sets = setsOf(pid);
  if (!sets.length) return '';
  return `<select class="setsel" data-change="set" data-pid="${pid}" data-ctx="${ctx}" data-i="${i}"><option value="">🎯 Sin indicar</option>${sets.map((x) => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>🎯 ${esc(x.name)}</option>`).join('')}<option value="__new">＋ Añadir juego…</option></select>`;
}
// El juego solo se puede cambiar antes del primer dardo, para no mezclar datos de dos juegos.
const matchUntouched = (m) => m.legs.length === 1 && !m.legs[0].visits.length;
const CPU = 'cpu'; // jugador virtual del rival CPU (su nivel va en la partida: m.cpu)
const pname = (id) => (id === CPU ? '🤖 CPU' : S.players.find((p) => p.id === id)?.name ?? '¿?');
const mName = (m, id) => (id === CPU ? `🤖 CPU ${m.cpu}` : pname(id));

function spark(vals, target) {
  if (vals.length < 2) return '';
  const w = 300, h = 60, p = 5;
  const all = target != null ? [...vals, target] : vals;
  const mn = Math.min(...all), mx = Math.max(...all);
  const sy = (v) => h - p - (mx === mn ? 0.5 : (v - mn) / (mx - mn)) * (h - 2 * p);
  const sx = (i) => p + (i * (w - 2 * p)) / (vals.length - 1);
  const pts = vals.map((v, i) => sx(i).toFixed(1) + ',' + sy(v).toFixed(1)).join(' ');
  const tl = target != null
    ? `<line x1="0" x2="${w}" y1="${sy(target)}" y2="${sy(target)}" stroke="#f2b134" stroke-dasharray="5 5" stroke-width="1" vector-effect="non-scaling-stroke"/>`
    : '';
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${tl}<polyline points="${pts}" fill="none" stroke="#2fbf71" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
}

function modal(html) { const m = $('#modal'); m.innerHTML = `<div class="box">${html}</div>`; m.hidden = false; }
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }

// ---------- Ejercicios ----------
// Cada ejercicio guarda una lista de entradas (inputs) y compute() deriva el estado:
// así deshacer es simplemente quitar la última entrada.

// Dardos de la tirada en curso; tras el 3.º devuelve la tirada completa y slots()
// la enseña como «Tirada anterior» con las casillas ya vacías para la siguiente.
function visitOf(arr) {
  const k = arr.length;
  if (!k) return [];
  return arr.slice(k % 3 === 0 ? k - 3 : k - (k % 3));
}
// keep: dejar las 3 casillas llenas (la CPU enseña así su tirada antes de anotarla).
function slots(labels, keep = false, prev = null) {
  const done = labels.length === 3 && !keep, cur = done ? [] : labels;
  if (done) prev = labels;
  const boxes = `<div class="slots ${cur.length === 3 ? 'full' : ''}">${[0, 1, 2].map((i) => `<span class="${cur[i] != null ? 'on' : ''}${i === cur.length - 1 ? ' new' : ''}">${cur[i] ?? ''}</span>`).join('')}</div>`;
  return keep ? boxes : `${boxes}<div class="prevvisit">${prev?.length ? `Tirada anterior: <b>${prev.join(' · ')}</b>` : '&nbsp;'}</div>`;
}

// ---------- Voz (síntesis de voz del propio móvil) ----------
const voicePrefs = () => ({ on: true, rate: 1.1, voice: '', emph: true, ...(S.prefs?.voice || {}) });
const canSpeak = () => 'speechSynthesis' in window;
function spanishVoices() {
  if (!canSpeak()) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('es'))
    .sort((a, b) => (b.lang === 'es-ES') - (a.lang === 'es-ES') || a.name.localeCompare(b.name));
}
// Una frase es un texto o una parte {text, pitch, rate, fx}; varias partes se dicen
// seguidas, cada una con su tono (así «¡140!» suena eufórico y «te quedan 40», normal).
function say(parts, { force = false } = {}) {
  const vp = voicePrefs();
  if (!parts || !canSpeak() || (!vp.on && !force)) return;
  parts = (Array.isArray(parts) ? parts : [parts]).filter(Boolean).map((p) => (typeof p === 'string' ? { text: p } : p));
  speechSynthesis.cancel(); // la frase nueva corta la anterior: nunca se acumulan
  const v = spanishVoices().find((x) => x.voiceURI === vp.voice) || spanishVoices()[0];
  for (const p of parts) {
    if (vp.emph && p.fx) sfx(p.fx);
    const u = new SpeechSynthesisUtterance(vp.emph ? p.text : p.text.replace(/\.\.\./g, ''));
    if (v) u.voice = v;
    u.lang = v?.lang || 'es-ES';
    u.rate = Math.min(2, vp.rate * (vp.emph ? p.rate ?? 1 : 1));
    u.pitch = vp.emph ? p.pitch ?? 1 : 1;
    speechSynthesis.speak(u);
  }
}
// Cómo canta cada puntuación: más tono y más lento cuanto mejor es la tirada.
function scoreCall(s, bust = false) {
  if (bust) return { text: 'Bust', pitch: 0.75, rate: 0.9, fx: 'bust' };
  if (s === 180) return { text: '¡Ciento... ochenta!', pitch: 1.45, rate: 0.78, fx: 'max' };
  if (s >= 140) return { text: `¡${s}!`, pitch: 1.3, rate: 0.9, fx: 'big' };
  if (s >= 100) return { text: `¡${s}!`, pitch: 1.18, rate: 0.95, fx: 'ton' };
  if (s === 0) return { text: 'Cero', pitch: 0.8, rate: 0.9 };
  if (s < 30) return { text: String(s), pitch: 0.9 };
  return { text: String(s) };
}
// Efectos de sonido sintetizados al momento (Web Audio): no hay archivos de audio.
let audioCtx = null;
function sfx(kind) {
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const seq = {
    ton: { notes: [659, 988], type: 'triangle', step: 0.08 },
    big: { notes: [523, 784, 1047], type: 'triangle', step: 0.08 },
    max: { notes: [523, 659, 784, 1047, 784, 1047, 1319], type: 'square', step: 0.09 },
    win: { notes: [392, 523, 659, 784, 1047], type: 'triangle', step: 0.1 },
    bust: { notes: [196, 147], type: 'sawtooth', step: 0.16 },
  }[kind];
  if (!seq) return;
  const t0 = audioCtx.currentTime + 0.01;
  seq.notes.forEach((f, i) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = t0 + i * seq.step;
    o.type = seq.type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(seq.type === 'square' ? 0.08 : 0.18, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seq.step + 0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + seq.step + 0.2);
  });
}
if (canSpeak()) speechSynthesis.onvoiceschanged = () => { if (ui.tab === 'settings' && !ui.screen) render(); };
// Cómo se pronuncia un objetivo o un dardo: «T20» → «triple 20».
function spoken(label) {
  if (label == null) return '';
  if (/bull/i.test(label)) return label.startsWith('D') ? 'bull' : label === '25' ? '25' : 'bull';
  return String(label).replace(/^T(\d+)/, 'triple $1').replace(/^D(\d+)/, 'doble $1');
}
const voiceBtn = () => (canSpeak() ? `<button class="ghost" data-action="voicetoggle" aria-label="Voz">${voicePrefs().on ? '🔊' : '🔇'}</button>` : '');

// ---------- Entrada tocando la diana ----------
const boardMode = () => (S.prefs?.input ?? 'board') === 'board';
// Posiciones de los dardos de la tirada (mismo criterio que visitOf).
function visitPos() {
  const c = S.currentDrill, k = c.inputs.length;
  if (!k || k % 3 === 0) return []; // tirada completa: la diana queda limpia para la siguiente
  return (c.pos || []).slice(k - (k % 3), k).filter(Boolean);
}
function boardBlock(view, missBtn) {
  return `<div id="taplabel" class="muted">Toca dónde cayó: número, triple o doble</div>
    <div class="boardwrap">${Board.svg(view, { darts: visitPos(), tap: true })}</div>
    <div class="grid2" style="margin-top:6px">${missBtn}<button data-action="inputmode">⌨ Botones</button></div>`;
}
const toBoardBtn = '<button class="ghost block" style="margin-top:6px" data-action="inputmode">🎯 Marcar tocando la diana</button>';

// mode: S (sencillos), D (dobles), T (triples) o B (con premio: S avanza 1, D 2, T 3).
function atc(mode) {
  const targets = Array.from({ length: 20 }, (_, i) => (mode === 'D' || mode === 'T' ? mode : '') + (i + 1));
  if (mode === 'S' || mode === 'B') targets.push('Bull');
  if (mode === 'D') targets.push('D-Bull');
  const label = (h) => (mode === 'B' ? ['✘', 'S', 'D', 'T'][h] : h ? '✔' : '✘');
  return {
    compute(inp) {
      let i = 0;
      for (const h of inp) {
        if (!h) continue;
        i = mode === 'B' && i < 20 ? Math.min(i + h, 20) : i + 1;
      }
      const hits = inp.filter((h) => h > 0).length;
      return { done: i >= targets.length, score: inp.length, i, darts: inp.length, hits, target: targets[i], total: targets.length, visit: visitOf(inp).map(label) };
    },
    // Zona de la diana que se enseña: centrada en el número objetivo.
    view(st) {
      const n = st.i < 20 ? st.i + 1 : 25;
      if (n === 25) return [0, 0, 0.32];
      const [x, y] = Board.point(n, mode === 'D' ? 0.84 : 0.62);
      return [x, y, 0.46];
    },
    fromHit(h, st) {
      const tn = st.i < 20 ? st.i + 1 : 25;
      if (mode === 'S') return h.n === tn ? 1 : 0;
      if (mode === 'D') return tn === 25 ? (h.v === 50 ? 1 : 0) : h.n === tn && h.ring === 'D' ? 1 : 0;
      if (mode === 'T') return h.n === tn && h.ring === 'T' ? 1 : 0;
      if (tn === 25) return h.v === 50 ? 2 : h.n === 25 ? 1 : 0;
      return h.n === tn ? { S: 1, D: 2, T: 3 }[h.ring] : 0;
    },
    preview(h, st) {
      const v = this.fromHit(h, st);
      return `${h.label} · ${!v ? '✘ Fallo' : mode === 'B' ? `✔ avanza ${v}` : '✔ Acierto'}`;
    },
    render(st) {
      const b = (v, l, c = '') => `<button class="${c}" data-action="din" data-v="${v}">${l}</button>`;
      if (boardMode()) {
        return `<div class="big-target compact">${st.target}</div>${slots(st.visit)}
          <p class="muted small" style="text-align:center">Objetivo ${st.i + 1}/${st.total} · ${st.darts} dardos · Acierto ${pct(st.hits, st.darts)}</p>
          ${boardBlock(this.view(st), b(0, 'Fallo / fuera', 'danger'))}`;
      }
      let btns;
      if (mode !== 'B') btns = `<div class="grid2">${b(0, 'Fallo', 'danger')}${b(1, 'Acierto', 'primary')}</div>`;
      else if (st.i < 20) btns = `<div class="grid4">${b(0, 'Fallo', 'danger')}${b(1, 'S<small>+1</small>')}${b(2, 'D<small>+2</small>', 'primary')}${b(3, 'T<small>+3</small>', 'primary')}</div>`;
      else btns = `<div class="grid3">${b(0, 'Fallo', 'danger')}${b(1, '25', 'primary')}${b(2, 'Bull', 'primary')}</div>`;
      return `<div class="big-target">${st.target}</div>
        ${slots(st.visit)}
        <p class="muted" style="text-align:center">Objetivo ${st.i + 1}/${st.total} · ${st.darts} dardos · Acierto ${pct(st.hits, st.darts)}</p>
        ${btns}${toBoardBtn}`;
    },
    detail: (st) => `${pct(st.hits, st.darts)} de acierto`,
    say(st, v) {
      if (st.done) return { text: `¡Terminado! ${st.darts} dardos`, pitch: 1.2, fx: 'win' };
      if (!v) return { text: 'Fallo', pitch: 0.85 };
      const extra = mode === 'B' && v > 1 && st.target !== 'Bull' ? `¡${v === 3 ? 'Triple' : 'Doble'}! ` : '';
      return { text: `${extra}${spoken(st.target)}`, pitch: extra ? 1.25 : 1.08, fx: v === 3 && mode === 'B' ? 'ton' : undefined };
    },
  };
}

const P20_LABEL = { 0: '✘', 1: '1', 2: 'D1', 3: 'T1', 5: '5', 10: 'D5', 15: 'T5', 20: '20', 40: 'D20', 60: 'T20' };
const bobLabel = (reach) => (BOB[reach - 1]?.l === 'D-Bull' ? 'Bull' : BOB[reach - 1]?.l ?? '?');
const BOB = Array.from({ length: 20 }, (_, i) => ({ l: 'D' + (i + 1), v: 2 * (i + 1) })).concat({ l: 'D-Bull', v: 50 });

const DRILLS = {
  atc_s: {
    name: 'Alrededor del reloj', sub: 'Sencillos 1→20→Bull', skill: 'Precisión / calentamiento',
    better: 'low', levels: [50, 45, 40, 35, 30], unit: 'dardos', ...atc('S'),
    how: 'Ve del 1 al 20 y termina en el Bull. Vale cualquier parte del número (sencillo, doble o triple). Marca cada dardo como acierto o fallo; cuenta cuántos dardos necesitas.',
  },
  atc_b: {
    name: 'Reloj con premio', sub: '1→20→Bull · el doble salta 1, el triple salta 2', skill: 'Precisión / triples',
    better: 'low', levels: [40, 35, 30, 25], unit: 'dardos', ...atc('B'),
    how: 'Como el reloj, pero apuntando al triple: un sencillo avanza 1 número, un doble avanza 2 y un triple avanza 3 (salta dos números). Al final, Bull. Úsalo cuando el reloj normal te salga por debajo de 50 dardos; no sustituye al normal como calentamiento.',
  },
  p20: {
    name: 'Puntos al 20', sub: '30 dardos al T20', skill: 'Scoring / agrupación',
    better: 'high', levels: [450, 500, 550, 600, 660], unit: 'pts',
    how: 'Apunta siempre al T20 durante 10 tiradas (30 dardos) y anota dónde cae cada dardo. Toca en la diana el punto donde ha caído (o usa los botones, colocados como en la diana). Cualquier otro número cuenta como Fuera (0): el objetivo es que el grupo no se salga del 20. 450 puntos equivalen a una media de 45 por tirada.',
    compute(inp) {
      const total = sum(inp), n = inp.length;
      const in20 = inp.filter((v) => v === 20 || v === 40 || v === 60).length;
      return { done: n >= 30, score: total, n, in20, t20: inp.filter((v) => v === 60).length, avg: n ? (total / n) * 3 : 0, visit: visitOf(inp).map((v) => P20_LABEL[v]) };
    },
    view: () => [0, -0.72, 0.43],
    fromHit: (h) => ([20, 1, 5].includes(h.n) ? h.v : 0),
    preview(h) { const v = this.fromHit(h); return v ? `${h.label} · ${v}` : `${h.label} · Fuera (0)`; },
    render(st) {
      const b = (v, l, c = '') => `<button class="${c}" data-action="din" data-v="${v}">${l}</button>`;
      if (boardMode()) {
        return `<div class="big-target compact">${st.score}</div>${slots(st.visit)}
          <p class="muted small" style="text-align:center">Dardo ${Math.min(st.n + 1, 30)}/30 · Media ${f1(st.avg)} · En el 20 ${pct(st.in20, st.n)} · T20: ${st.t20}</p>
          ${boardBlock(this.view(), b(0, 'Fuera / otro', 'danger'))}`;
      }
      return `<div class="big-target">${st.score}</div>
        ${slots(st.visit)}
        <p class="muted" style="text-align:center">Dardo ${Math.min(st.n + 1, 30)}/30 · Media ${f1(st.avg)} · En el 20 ${pct(st.in20, st.n)} · T20: ${st.t20}</p>
        <div class="board3">
          ${b(10, 'D5')}${b(40, 'D20')}${b(2, 'D1')}
          ${b(5, '5')}${b(20, '20')}${b(1, '1')}
          ${b(15, 'T5')}${b(60, 'T20', 'primary')}${b(3, 'T1')}
        </div>
        <button class="danger block" style="margin-top:6px" data-action="din" data-v="0">Fuera / otro número</button>${toBoardBtn}`;
    },
    detail: (st) => `media ${f1(st.avg)} · ${pct(st.in20, st.n)} en el 20 · ${st.t20} T20`,
    say(st, v) {
      const text = spoken(P20_LABEL[v]).replace('✘', 'fuera');
      const dart = v === 60 ? { text: `¡${text}!`, pitch: 1.25 } : v === 0 ? { text, pitch: 0.8 } : [20, 40].includes(v) ? { text } : { text, pitch: 0.9 };
      if (st.done) return [dart, { text: `Terminado: ${st.score} puntos`, fx: 'win' }];
      if (st.n % 3) return dart;
      const total = sum(S.currentDrill.inputs.slice(-3));
      return [dart, { ...scoreCall(total), text: `Tirada de ${total === 180 ? '¡ciento... ochenta!' : total}` }];
    },
  },
  bob27: {
    name: "Bob's 27", sub: 'Dobles D1→D20→Bull', skill: 'Dobles',
    better: 'high', levels: [100, 200, 350, 500, 700], unit: 'pts',
    how: 'Empiezas con 27 puntos. Tiras 3 dardos a cada doble (D1, D2… D20, Bull). Cada acierto suma el valor del doble; si fallas los 3, restas el valor del doble. Si llegas a 0 o menos, se acaba.',
    compute(inp) {
      let s = 27, r = 0, dead = false;
      for (const h of inp) {
        const t = BOB[r];
        s += h ? t.v * h : -t.v;
        r++;
        if (s <= 0) { dead = true; break; }
      }
      // Eliminado: lo que cuenta es hasta qué doble llegaste (reach); para la media vale 0.
      return { done: dead || r >= BOB.length, score: dead ? 0 : s, pts: s, reach: dead ? r : undefined, r, dead, target: BOB[r]?.l, hits: sum(inp) };
    },
    render(st) {
      return `<div class="big-target">${st.target}</div>
        <p class="muted" style="text-align:center">Puntos: <b style="color:var(--text)">${st.pts}</b> · Ronda ${st.r + 1}/21 · Dobles ${st.hits}/${st.r * 3}<br>¿Cuántos dardos entraron en el doble?</p>
        <div class="grid4">${[0, 1, 2, 3].map((n) => `<button class="${n ? 'primary' : 'danger'}" data-action="din" data-v="${n}">${n}</button>`).join('')}</div>`;
    },
    detail: (st) => (st.dead ? `eliminado en ${bobLabel(st.reach)} (cuenta 0 para la media)` : `completado · ${pct(st.hits, st.r * 3)} dobles`),
    // Completar siempre es mejor que caer; entre eliminaciones, mejor cuanto más lejos.
    rank: (d) => (d.reach != null ? d.reach - 100 : d.score),
    fmt: (d) => (d.reach != null ? `✗ ${bobLabel(d.reach)}` : d.score),
    // Para «Tus dobles»: 3 dardos a cada doble jugado.
    dbl: (inp) => Object.fromEntries(inp.map((h, r) => [BOB[r].l, [3, h]])),
    say: (st, v) => (st.dead ? { text: `Eliminado en ${spoken(bobLabel(st.reach))}`, pitch: 0.8, fx: 'bust' }
      : st.done ? { text: `¡Terminado! ${st.score} puntos`, pitch: 1.2, fx: 'win' }
      : [{ text: v ? `¡${st.pts}!` : String(st.pts), pitch: v >= 2 ? 1.25 : v ? 1.1 : 0.85, fx: v === 3 ? 'big' : v === 2 ? 'ton' : undefined }, spoken(st.target)]),
  },
  ladder: {
    name: 'Escalera de cierres', sub: 'Desde 41, 9 dardos por cierre', skill: 'Cierres',
    better: 'high', levels: [55, 65, 80, 100], unit: 'máx.', keypad: true, cfg: { start: 41, attempts: 10 },
    how: 'Tienes 3 tiradas (9 dardos) para cerrar el número con doble. Si cierras, subes uno; si no, bajas uno (mínimo 41). 10 intentos. Puntuación: el cierre más alto conseguido.',
    compute(inp, cfg) {
      let target = cfg.start, rem = target, visits = 0, attempt = 0, ok = 0, best = 0;
      for (const s of inp) {
        visits++;
        const left = rem - s;
        if (!(left < 0 || left === 1)) rem = left; // si no es bust, descuenta
        if (rem === 0) { ok++; best = Math.max(best, target); target++; rem = target; visits = 0; attempt++; }
        else if (visits === 3) { target = Math.max(cfg.start, target - 1); rem = target; visits = 0; attempt++; }
        if (attempt >= cfg.attempts) break;
      }
      return { done: attempt >= cfg.attempts, score: best, target, rem, visits, attempt, ok, total: cfg.attempts };
    },
    validate(st, s) {
      if (s === st.rem && !Checkout.minDarts(s)) return `${s} no se puede cerrar con doble.`;
      return null;
    },
    render(st) {
      const co = Checkout.suggest(st.rem);
      return `<div class="big-target">${st.rem}</div>
        <p class="muted" style="text-align:center">Cierre de ${st.target} · Intento ${st.attempt + 1}/${st.total} · Tirada ${st.visits + 1}/3 · Cerrados ${st.ok}</p>
        <p style="text-align:center;color:var(--gold)">${co ? co.join(' · ') : '&nbsp;'}</p>
        ${keypad(`Puntos de la tirada`, [0, ['✔ Cerrado', st.rem]])}`;
    },
    detail: (st) => `${st.ok}/${st.total} cierres`,
    say: (st) => (st.done ? { text: `Terminado. Cierre máximo ${st.score}`, fx: 'win' }
      : st.visits === 0 ? (st.target > (S.currentDrill.lastTarget ?? st.target - 1) ? { text: `¡Cerrado! Ahora ${st.target}`, pitch: 1.25, fx: 'big' } : { text: `Nuevo cierre: ${st.target}`, pitch: 0.9 })
      : `Quedan ${st.rem}`),
  },
  atc_d: {
    name: 'Reloj de dobles', sub: 'D1→D20→Bull', skill: 'Dobles',
    better: 'low', levels: [130, 100, 80, 60, 45], unit: 'dardos', ...atc('D'),
    dbl(inp) {
      const r = {};
      let i = 0;
      for (const h of inp) { const l = i < 20 ? 'D' + (i + 1) : 'Bull'; const x = (r[l] = r[l] || [0, 0]); x[0]++; if (h) { x[1]++; i++; } }
      return r;
    },
    how: 'Como el reloj, pero solo valen los dobles: D1, D2… D20 y Bull. Cuenta los dardos que necesitas.',
  },
  atc_t: {
    name: 'Reloj de triples', sub: 'T1→T20', skill: 'Precisión',
    better: 'low', levels: [150, 120, 90, 70], unit: 'dardos', ...atc('T'),
    how: 'Del T1 al T20, solo valen los triples. Más difícil: úsalo cuando el reloj normal te salga por debajo de 45 dardos.',
  },
  quiz: {
    timed: true,
    name: 'Quiz de cierres', sub: '20 preguntas · sin diana', skill: 'Sin diana',
    better: 'high', levels: [18, 19, 20], unit: 'aciertos',
    how: 'Para practicar sin diana: sale una puntuación y eliges el mejor cierre entre 4 opciones. Las incorrectas no suman bien, no terminan en doble o gastan más dardos de los necesarios. Las rutas buenas preparan con sencillos cuando se puede y buscan dobles «cómodos» (D20, D16, D8): si caes en el sencillo, te sigue quedando doble.',
    init: () => ({ qs: Array.from({ length: 20 }, quizQuestion) }),
    compute(inp, cfg) {
      const qs = cfg.qs, n = inp.length;
      const ok = inp.filter((a, i) => a === qs[i].ok).length;
      return { done: n >= qs.length, score: ok, n, ok, total: qs.length, q: qs[n], prev: n ? { q: qs[n - 1], a: inp[n - 1] } : null };
    },
    feedback(st) {
      if (!st.prev) return '';
      const { q, a } = st.prev;
      const t = S.currentDrill?.times?.[st.n - 1], ts = t != null ? ` <span class="muted small">· ${f1(t)} s</span>` : '';
      return a === q.ok
        ? `<p class="quiz-fb ok">✔ ${q.n}: ${q.opts[q.ok]}${ts}</p>`
        : `<p class="quiz-fb ko">✘ ${q.n}: era <b>${q.opts[q.ok]}</b><br><span class="small">${q.opts[a]}: ${quizWhy(q.n, q.opts[a])}</span></p>`;
    },
    render(st) {
      return `${this.feedback(st)}<div class="big-target">${st.q.n}</div>
        <p class="muted" style="text-align:center">Pregunta ${st.n + 1}/${st.total} · Aciertos ${st.ok}${quizAvg(S.currentDrill.times) != null ? ` · ${f1(quizAvg(S.currentDrill.times))} s de media` : ''}</p>
        <div class="quiz-opts">${st.q.opts.map((o, i) => `<button data-action="din" data-v="${i}">${o}</button>`).join('')}</div>`;
    },
    detail: (st) => `${st.ok}/${st.total} aciertos${quizAvg(S.currentDrill?.times) != null ? ` · ${f1(quizAvg(S.currentDrill.times))} s por respuesta` : ''}`,
    // Evolución del tiempo de respuesta en Stats (menos es mejor).
    extra(list) {
      const secs = list.map((d) => d.sec).filter((x) => x != null);
      if (!secs.length) return '';
      const last5 = secs.slice(-5);
      return `<div class="row spread small" style="margin-top:8px"><span>⏱ Tiempo por respuesta</span><span>Últ. <b>${f1(secs[secs.length - 1])} s</b> · Mejor <b>${f1(Math.min(...secs))} s</b> · Media 5 <b>${f1(sum(last5) / last5.length)} s</b></span></div>
        ${spark(secs.slice(-30), null)}<p class="muted small" style="margin:2px 0 0">Cuanto más baja la línea, más rápido decides el cierre.</p>`;
    },
    say: (st) => (st.prev.a === st.prev.q.ok ? 'Correcto' : `No. Era ${st.prev.q.opts[st.prev.q.ok].split(' ').map(spoken).join(', ')}`) + (st.done ? `. Terminado: ${st.ok} de ${st.total}` : ''),
  },
};

Object.assign(DRILLS, TRAINING, GAMES); // training.js y games.js
// Orden en Entrenar: agrupados por lo que trabajan.
['atc_s', 'atc_b', 'p20', 'p19', 'first9', 'bob27', 'atc_d', 'ladder', 'catch40', 'jdc', 'atc_t', 'cricket', 'shanghai', 'burma', 'quiz', 'killer']
  .forEach((k) => { const D = DRILLS[k]; delete DRILLS[k]; DRILLS[k] = D; });

// ---------- Quiz de cierres ----------
// Tiempo de respuesta: desde que se ve la pregunta hasta que se toca una opción.
// Más de 60 s cuenta como pausa y no entra en la media.
const QUIZ_PAUSE = 60;
function quizAvg(times) {
  const t = (times || []).filter((x) => x != null);
  return t.length ? sum(t) / t.length : null;
}
const SEGMENTS = Array.from({ length: 20 }, (_, i) => [String(i + 1), 'D' + (i + 1), 'T' + (i + 1)]).flat().concat('25', 'Bull');
function segVal(l) {
  if (l === 'Bull') return 50;
  const m = /^([DT]?)(\d+)$/.exec(l);
  return (m[1] === 'T' ? 3 : m[1] === 'D' ? 2 : 1) * Number(m[2]);
}
const isDouble = (l) => l === 'Bull' || l[0] === 'D';
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// Una ruta "también válida" (suma bien, acaba en doble, mínimo de dardos) nunca se usa como opción falsa.
const routeValid = (n, r) => sum(r.map(segVal)) === n && isDouble(r[r.length - 1]) && r.length === Checkout.minDarts(n);
function quizWhy(n, opt) {
  const r = opt.split(' '), s = sum(r.map(segVal));
  if (s !== n) return `suma ${s}, no ${n}`;
  if (!isDouble(r[r.length - 1])) return 'no termina en doble';
  return 'usa más dardos de los necesarios';
}
function quizQuestion() {
  // 65 % entre 2 y 100 (los cierres que más vas a tener), 35 % entre 101 y 170.
  let n, best;
  do {
    n = Math.random() < 0.65 ? 2 + Math.floor(Math.random() * 99) : 101 + Math.floor(Math.random() * 70);
    best = Checkout.suggest(n);
  } while (!best);
  const correct = best.join(' ');
  const wrong = new Set();
  for (let k = 0; k < 300 && wrong.size < 3; k++) {
    let r = [...best];
    const type = k % 3;
    if (type === 0) {
      // Cambia un dardo por uno cercano: la suma deja de cuadrar.
      const i = Math.floor(Math.random() * r.length), v = segVal(r[i]);
      const near = SEGMENTS.filter((l) => { const d = Math.abs(segVal(l) - v); return d > 0 && d <= 4 && isDouble(l) === isDouble(r[i]); });
      if (!near.length) continue;
      r[i] = pick(near);
    } else if (type === 1) {
      // Mismo valor final pero sin doble.
      const v = segVal(r[r.length - 1]);
      const same = SEGMENTS.filter((l) => !isDouble(l) && segVal(l) === v);
      if (same.length) r[r.length - 1] = pick(same);
      else {
        if (r.length >= 3) continue;
        const a = pick(SEGMENTS.filter((l) => !isDouble(l) && segVal(l) < v));
        const b = SEGMENTS.find((l) => !isDouble(l) && segVal(l) === v - segVal(a));
        if (!a || !b) continue;
        r = [...r.slice(0, -1), a, b];
      }
    } else {
      // Ruta válida pero con un dardo de más.
      if (r.length >= 3) continue;
      const s = 1 + Math.floor(Math.random() * 20);
      const rest = n - s >= 2 ? Checkout.suggest(n - s, best.length) : null;
      if (!rest) continue;
      r = [String(s), ...rest];
    }
    const txt = r.join(' ');
    if (r.length <= 3 && txt !== correct && !routeValid(n, r)) wrong.add(txt);
  }
  if (wrong.size < 3) return quizQuestion();
  const opts = [correct, ...wrong].sort(() => Math.random() - 0.5);
  return { n, opts, ok: opts.indexOf(correct) };
}

function drillHistory(key, pid) {
  return S.drills.filter((d) => d.key === key && d.pid === pid).sort((a, b) => a.t - b.t);
}
// Objetivos por niveles: se sube de nivel cuando la media de las 5 últimas sesiones
// jugadas EN ESE NIVEL alcanza su objetivo. Se calcula siempre desde el historial,
// así que no hay estado que se pueda desincronizar (y funciona al importar datos).
const LEVEL_WINDOW = 5;
const X01_LEVELS = [45, 50, 55, 60, 70];
function levelState(scores, levels, better) {
  const meets = (v, t) => (better === 'high' ? v >= t : v <= t);
  let lvl = 0, win = [];
  const ups = []; // índice de la sesión en la que se subió cada nivel
  scores.forEach((s, i) => {
    win.push(s);
    const last = win.slice(-LEVEL_WINDOW);
    if (lvl < levels.length && last.length >= LEVEL_WINDOW && meets(sum(last) / last.length, levels[lvl])) {
      lvl++; win = []; ups.push(i);
    }
  });
  const max = lvl >= levels.length;
  const target = levels[Math.min(lvl, levels.length - 1)];
  const recent = win.slice(-LEVEL_WINDOW);
  const avg = recent.length ? sum(recent) / recent.length : null;
  let progress = 0;
  if (max) progress = 1;
  else if (avg != null) progress = better === 'high' ? Math.max(0, avg) / target : target / Math.max(avg, 1);
  return { level: Math.min(lvl + 1, levels.length), lvl, max, target, total: levels.length, winN: win.length, avg, progress: Math.min(progress, 1), ups };
}
const cmp = (D) => (D.better === 'high' ? '≥' : '≤');
function levelLabel(ls) { return ls.max ? `Nivel máx. (${ls.total})` : `Nivel ${ls.level}/${ls.total}`; }

function drillSummary(key, pid) {
  const D = DRILLS[key], list = drillHistory(key, pid), sc = list.map((d) => d.score);
  const ls = levelState(sc, D.levels, D.better);
  if (!sc.length) return { n: 0, list, sc, ls, target: ls.target, progress: 0 };
  const rank = D.rank || ((d) => d.score), fmt = D.fmt || ((d) => d.score);
  const bestRec = list.reduce((a, d) => ((D.better === 'high' ? rank(d) > rank(a) : rank(d) < rank(a)) ? d : a));
  const last5 = sc.slice(-5), avg5 = sum(last5) / last5.length;
  return { n: sc.length, list, sc, ls, target: ls.target, last: fmt(list[list.length - 1]), best: fmt(bestRec), bestRank: rank(bestRec), avg5, progress: ls.max ? 1.5 : ls.progress };
}

// ---------- Teclado numérico (X01 y escalera) ----------
function keypad(hint, quick) {
  const q = quick.map((x) => (Array.isArray(x) ? `<button data-action="kpq" data-v="${x[1]}" class="primary">${x[0]}</button>` : `<button data-action="kpq" data-v="${x}">${x}</button>`)).join('');
  return `<div class="display"><span class="hint">${hint}</span><span id="kpv">${ui.kp || '&nbsp;'}</span></div>
    <div class="quick">${q}</div>
    <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-action="kp" data-v="${n}">${n}</button>`).join('')}
      <button data-action="kpdel">⌫</button><button data-action="kp" data-v="0">0</button><button class="primary" data-action="kpok">OK</button></div>`;
}
function validVisit(s) {
  if (!Number.isInteger(s) || s < 0 || s > 180) return 'Puntuación entre 0 y 180.';
  if (IMPOSSIBLE.has(s)) return `${s} no es posible con 3 dardos.`;
  return null;
}
function submitScore(s) {
  const err = validVisit(s);
  if (err) { ui.kp = ''; toast(err); render(); return; }
  ui.kp = '';
  if (ui.screen === 'match') { if (cpuTurn()) return; x01Submit(s); }
  else if (ui.screen === 'drill') drillInput(s);
}
function toast(msg) {
  modal(`<p>${esc(msg)}</p><button class="primary block" data-action="close">Vale</button>`);
}

// ---------- Sesión de ejercicio ----------
function drillState() {
  const c = S.currentDrill;
  return DRILLS[c.key].compute(c.inputs, c.cfg);
}
function drillInput(v, pos = null) {
  const c = S.currentDrill, D = DRILLS[c.key];
  const st = drillState();
  if (st.done) return;
  const err = D.validate?.(st, v);
  if (err) { toast(err); return; }
  c.pos = c.pos || [];
  while (c.pos.length < c.inputs.length) c.pos.push(null);
  c.pos.length = c.inputs.length;
  if (D.timed) {
    c.times = (c.times || []).slice(0, c.inputs.length);
    while (c.times.length < c.inputs.length) c.times.push(null);
    const secs = ui.shownAt ? (Date.now() - ui.shownAt) / 1000 : null;
    c.times.push(secs != null && secs <= QUIZ_PAUSE ? Math.round(secs * 10) / 10 : null);
  }
  c.inputs.push(v);
  c.pos.push(pos);
  save();
  const nst = drillState();
  say(D.say?.(nst, v));
  if (nst.target !== undefined) c.lastTarget = nst.target;
  render();
}
function drillView() {
  const c = S.currentDrill, D = DRILLS[c.key], st = drillState();
  const head = `<div class="row spread"><div><h1 style="margin:0">${D.name}</h1><span class="muted small">${planTag(c)}${c.players ? c.players.map(pname).map(esc).join(' · ') : esc(pname(c.pid)) + (c.set ? ' · 🎯 ' + esc(setName(c.set)) : '')} · ${D.skill}</span></div>
    <span class="row">${voiceBtn()}<button class="ghost" data-action="drillquit">✕</button></span></div>
    ${!c.inputs.length && !c.players && setsOf(c.pid).length ? `<div class="row spread" style="margin-top:8px"><span class="muted small">Juegas con</span>${setSelect(c.pid, c.set ?? null, 'drill')}</div>` : ''}
    <details><summary>Cómo se juega</summary><p class="small">${D.how}</p></details>`;
  if (st.done && c.players) {
    return `${head}<div class="card" style="text-align:center"><p class="muted">Resultado</p>
      <div class="big-target compact">${st.winner == null ? 'Empate' : '🏆 ' + esc(gName(st.winner))}</div></div>${D.board(st)}
      <div class="grid2" style="margin-top:8px"><button data-action="dundo">Deshacer último</button><button class="primary" data-action="drillsave">Guardar</button></div>
      <button class="block" style="margin-top:8px" data-action="partyrematch">Guardar y revancha</button>`;
  }
  if (st.done) {
    const sm = drillSummary(c.key, c.pid);
    const rec = { score: st.score, reach: st.reach }, r = (D.rank || ((d) => d.score))(rec);
    const better = sm.n && (D.better === 'high' ? r > sm.bestRank : r < sm.bestRank);
    return `${head}${D.feedback ? D.feedback(st) : ''}<div class="card" style="text-align:center">
      <p class="muted">Resultado</p><div class="big-target">${D.fmt ? D.fmt(rec) : st.score}</div><p>${st.reach != null ? '' : D.unit + ' · '}${D.detail ? D.detail(st) : ''}</p>
      <p>${!sm.n ? '¡Primera marca registrada!' : better ? '🔥 ¡Nuevo récord!' : `Récord: ${sm.best} · Media últimas 5: ${f1(sm.avg5)}`}</p>
      <p class="muted small">${levelLabel(sm.ls)} · objetivo ${cmp(D)} ${sm.target} ${D.unit} de media en ${LEVEL_WINDOW} sesiones (llevas ${Math.min(sm.ls.winN, LEVEL_WINDOW)} en este nivel)</p></div>
      <div class="grid2"><button data-action="dundo">Deshacer último</button><button class="primary" data-action="drillsave">Guardar</button></div>`;
  }
  if (D.timed) { // el reloj arranca cuando aparece cada pregunta nueva
    const key = `${c.t}:${c.inputs.length}`;
    if (ui.shownKey !== key) { ui.shownKey = key; ui.shownAt = Date.now(); }
  }
  return `${head}<div style="margin-top:8px">${D.render(st)}</div>
    <div class="row" style="margin-top:10px"><button class="grow" data-action="dundo" ${c.inputs.length ? '' : 'disabled'}>↶ Deshacer</button></div>`;
}

// ---------- X01 ----------
function legOf(m) { return m.legs[m.legs.length - 1]; }
function curPi(m) { const l = legOf(m); return (l.starter + l.visits.length) % m.players.length; }
function remaining(m, leg, pi) { return m.start - sum(leg.visits.filter((v) => v.pi === pi && !v.bust).map((v) => v.s)); }

function x01Stats(pid, games) {
  const r = { games: 0, won: 0, legs: 0, legsWon: 0, pts: 0, darts: 0, f9p: 0, f9d: 0, high: 0, t60: 0, t100: 0, t140: 0, t180: 0, coOpp: 0, co: 0, hiCo: 0, bestLeg: null, avgs: [] };
  for (const g of games) {
    const pi = g.players.indexOf(pid);
    if (pi < 0) continue;
    r.games++;
    if (g.winner === pi) r.won++;
    let gp = 0, gd = 0;
    for (const leg of g.legs) {
      if (!leg.visits.length) continue;
      r.legs++;
      let k = 0, legDarts = 0;
      for (const v of leg.visits) {
        if (v.pi !== pi) continue;
        k++;
        const pts = v.bust ? 0 : v.s;
        r.pts += pts; r.darts += v.d; gp += pts; gd += v.d; legDarts += v.d;
        if (k <= 3) { r.f9p += pts; r.f9d += v.d; }
        if (pts > r.high) r.high = pts;
        if (pts === 180) r.t180++; else if (pts >= 140) r.t140++; else if (pts >= 100) r.t100++; else if (pts >= 60) r.t60++;
        if (v.rem <= 50 && v.rem > 1) r.coOpp++;
        if (v.win) { r.co++; r.hiCo = Math.max(r.hiCo, v.s); }
      }
      if (leg.winner === pi) {
        r.legsWon++;
        if (r.bestLeg == null || legDarts < r.bestLeg) r.bestLeg = legDarts;
      }
    }
    if (gd) r.avgs.push((gp / gd) * 3);
  }
  r.avg = r.darts ? (r.pts / r.darts) * 3 : null;
  r.f9 = r.f9d ? (r.f9p / r.f9d) * 3 : null;
  return r;
}

function x01Submit(s) {
  const m = S.currentMatch;
  if (m.finished) return;
  const leg = legOf(m), pi = curPi(m), rem = remaining(m, leg, pi);
  const left = rem - s;
  const bust = left < 0 || (m.doubleOut && left === 1);
  if (left === 0) {
    const min = m.doubleOut ? Checkout.minDarts(s) : Math.ceil(s / 60);
    if (!min) { toast(`${s} no se puede cerrar${m.doubleOut ? ' con doble' : ''}.`); return; }
    if (min === 3) return x01Finish(s, 3);
    const opts = [1, 2, 3].filter((d) => d >= min);
    modal(`<h3>🎯 ¡Cierre de ${s}!</h3><p class="muted">¿Con cuántos dardos?</p>
      <div class="grid3">${opts.map((d) => `<button class="primary" data-action="x01fin" data-s="${s}" data-d="${d}">${d}</button>`).join('')}</div>
      <button class="ghost block" style="margin-top:8px" data-action="close">Cancelar</button>`);
    return;
  }
  x01Push({ pi, s, bust, d: 3, rem });
}
function x01Push(v) {
  const m = S.currentMatch, leg = legOf(m);
  leg.visits.push(v);
  save();
  // Como un árbitro: la puntuación y, si el siguiente está en zona de cierre, lo que le queda
  // (a la CPU no se le canta: ella ya sabe lo que le queda).
  const nxt = curPi(m), nrem = remaining(m, leg, nxt);
  const humans = m.players.filter((pid) => pid !== CPU).length;
  const who = humans > 1 ? `${pname(m.players[nxt])}, te quedan` : 'Te quedan';
  const onFinish = m.players[nxt] !== CPU && nrem <= 170 && (!m.doubleOut || Checkout.suggest(nrem));
  say([scoreCall(v.s, v.bust), onFinish && `${who} ${nrem}`]);
  render();
}
function x01Finish(s, d, extra = {}) {
  closeModal();
  const m = S.currentMatch, leg = legOf(m), pi = curPi(m), rem = remaining(m, leg, pi);
  leg.visits.push({ pi, s, bust: false, d, rem, win: true, ...extra });
  leg.winner = pi;
  m.legsWon[pi]++;
  if (m.legsWon[pi] >= m.legsToWin) { m.finished = true; m.winner = pi; }
  else m.legs.push({ starter: (leg.starter + 1) % m.players.length, visits: [], winner: null });
  save();
  const legDarts = sum(leg.visits.filter((v) => v.pi === pi).map((v) => v.d));
  const name = m.players[pi] === CPU ? 'la CPU' : pname(m.players[pi]);
  say({ text: m.players.length === 1 ? `¡Juego! ${legDarts} dardos` : m.finished ? `¡Juego y partida! Gana ${name}` : `¡Juego! Leg para ${name}`, pitch: 1.3, rate: 0.9, fx: 'win' });
  render();
}
// ---------- Zona de cierre dardo a dardo ----------
// Con 50 o menos se marca cada dardo en la diana: así se sabe a qué doble tirabas
// y si entró (estadística de dobles). Los dardos van en m.pend hasta cerrar la tirada.
const DART_ZONE = 50;
const pendSum = (m) => sum((m.pend || []).map((d) => d.v));
// Doble al que se tira con `rem`: solo si se puede cerrar con un dardo.
const dblFor = (rem) => (rem === 50 ? 'Bull' : rem >= 2 && rem <= 40 && rem % 2 === 0 ? 'D' + rem / 2 : null);
function dartZone(m) {
  const pi = curPi(m);
  return m.doubleOut && m.players[pi] !== CPU && boardMode() && (m.pend?.length || remaining(m, legOf(m), pi) <= DART_ZONE);
}
function x01Preview(h) {
  const m = S.currentMatch, rem = remaining(m, legOf(m), curPi(m)) - pendSum(m), left = rem - h.v;
  if (left === 0 && h.ring === 'D') return `${h.label} · ✔ ¡Cierre!`;
  if (left < 0 || left === 1 || left === 0) return `${h.label} · ✘ Bust`;
  return `${h.label} · quedan ${left}`;
}
function x01Dart(h, pos) {
  const m = S.currentMatch;
  if (!m || m.finished || cpuTurn()) return;
  const leg = legOf(m), pi = curPi(m), rem0 = remaining(m, leg, pi);
  const pend = (m.pend = m.pend || []);
  const rem = rem0 - pendSum(m), t = dblFor(rem);
  const left = rem - h.v, win = left === 0 && h.ring === 'D';
  const bust = !win && (left < 0 || left === 1 || left === 0);
  pend.push({ l: h.label, v: h.v, p: pos && [+pos[0].toFixed(4), +pos[1].toFixed(4)], t, hit: win });
  if (!win && !bust && pend.length < 3) { save(); render(); return; }
  const v = { darts: pend.map((d) => d.l), dbl: pend.filter((d) => d.t).map((d) => [d.t, d.hit ? 1 : 0]) };
  const s = sum(pend.map((d) => d.v)), n = pend.length;
  delete m.pend;
  if (win) x01Finish(s, n, v);
  else x01Push({ pi, s, bust, d: 3, rem: rem0, ...v });
}
function dartPanel(m) {
  const pend = m.pend || [], rem = remaining(m, legOf(m), curPi(m)) - pendSum(m);
  const route = Checkout.suggest(rem, 3 - pend.length);
  const aim = route?.[0] ?? (rem > 40 ? 'T20' : '20');
  const n = aim === 'Bull' || aim === '25' ? 25 : Number(aim.replace(/^[TD]/, ''));
  const view = n === 25 ? [0, 0, 0.32] : [...Board.point(n, aim[0] === 'D' ? 0.84 : aim[0] === 'T' ? 0.6 : 0.7), 0.46];
  return `<div class="row spread"><span class="muted small">Turno de <b>${esc(pname(m.players[curPi(m)]))}</b> · dardo a dardo</span><span style="color:var(--gold)">${route ? route.join(' · ') : 'Sin cierre: prepara'}</span></div>
    ${slots(pend.map((d) => d.l), false, pend.length ? null : [...legOf(m).visits].reverse().find((v) => v.pi === curPi(m))?.darts)}
    <div id="taplabel" class="muted">Toca dónde cayó: número, triple o doble</div>
    <div class="boardwrap">${Board.svg(view, { darts: pend.map((d) => d.p).filter(Boolean), tap: true })}</div>
    <div class="grid2" style="margin-top:6px"><button class="danger" data-action="x01miss">Fuera (0)</button><button data-action="inputmode" ${pend.length ? 'disabled' : ''}>⌨ Teclado</button></div>
    <button class="block" style="margin-top:6px" data-action="x01undo">↶ Deshacer</button>
    <p class="small muted" style="margin-top:6px">En zona de cierre se marca cada dardo para medir tus dobles (Stats → Tus dobles).</p>`;
}

function x01Undo() {
  const m = S.currentMatch;
  ui.cpu = null; // si la CPU estaba tirando, se cancela
  if (m.pend?.length) { m.pend.pop(); save(); render(); return; }
  const popOne = () => {
    let leg = legOf(m);
    if (!leg.visits.length) {
      if (m.legs.length < 2) return false;
      m.legs.pop();
      leg = legOf(m);
    }
    const v = leg.visits.pop();
    if (v?.win) { m.legsWon[v.pi]--; leg.winner = null; m.finished = false; m.winner = null; }
    return !!v;
  };
  // Contra la CPU, deshacer devuelve el turno a la persona: se quitan también las tiradas de la CPU.
  if (popOne()) while (m.players[curPi(m)] === CPU && popOne());
  save();
  render();
}

// ---------- Rival CPU ----------
// La CPU tira sola cuando le toca: enseña sus dardos uno a uno y luego anota la tirada.
const cpuTurn = () => { const m = S.currentMatch; return !!m && !m.finished && m.players[curPi(m)] === CPU; };
function cpuTick() {
  if (ui.screen !== 'match' || !cpuTurn() || ui.cpu) return;
  const m = S.currentMatch, leg = legOf(m), pi = curPi(m);
  const key = `${m.id}:${m.legs.length}:${leg.visits.length}`;
  const c = (ui.cpu = { r: Cpu.visit(m.cpu, remaining(m, leg, pi), m.doubleOut), shown: 0, key });
  const step = () => {
    const m2 = S.currentMatch;
    if (ui.cpu !== c) return;
    if (ui.screen !== 'match' || !m2 || `${m2.id}:${m2.legs.length}:${legOf(m2).visits.length}` !== key) { ui.cpu = null; return; }
    if (c.shown < c.r.darts.length) { c.shown++; render(); setTimeout(step, c.shown < c.r.darts.length ? 650 : 900); return; }
    ui.cpu = null;
    const darts = c.r.darts.map((d) => d.label);
    if (c.r.win) x01Finish(c.r.s, c.r.d, { darts });
    else x01Push({ pi, s: c.r.s, bust: c.r.bust, d: 3, rem: remaining(m2, legOf(m2), pi), darts });
  };
  setTimeout(step, 800);
}
// Balance de un jugador contra la CPU, por nivel.
function cpuRecord(pid) {
  const r = {};
  for (const g of S.games) {
    if (!g.players.includes(CPU) || !g.players.includes(pid)) continue;
    const x = (r[g.cpu] = r[g.cpu] || { w: 0, l: 0, last: [] });
    const won = g.players[g.winner] === pid;
    if (won) x.w++; else x.l++;
    x.last.push(won);
  }
  return r;
}

function matchView() {
  const m = S.currentMatch;
  if (m.finished) return matchSummary(m);
  const leg = legOf(m), cur = curPi(m);
  const stats = m.players.map((pid) => x01Stats(pid, [m]));
  const untouched = matchUntouched(m);
  const cards = m.players.map((pid, pi) => {
    const rem = remaining(m, leg, pi) - (pi === cur ? pendSum(m) : 0);
    const co = Checkout.suggest(rem);
    const last = [...leg.visits].reverse().find((v) => v.pi === pi);
    return `<div class="pl ${pi === cur ? 'on' : ''}">
      <div class="row spread"><span class="name">${pi === leg.starter ? '● ' : ''}${esc(mName(m, pid))}</span><span class="legs">${m.legsWon[pi]}</span></div>
      <div class="rem">${rem}</div>
      <div class="co">${co && m.doubleOut ? co.join(' ') : ''}</div>
      <div class="meta">${untouched && setsOf(pid).length ? setSelect(pid, m.sets?.[pi] ?? null, 'match', pi) : `Media ${f1(stats[pi].avg)} · Últ. ${last ? (last.bust ? 'BUST' : last.s) : '–'}${pid === CPU && last?.darts ? ` <span class="muted">(${last.darts.join(' ')})</span>` : ''}`}</div></div>`;
  }).join('');
  const curRem = remaining(m, leg, cur);
  return `<div class="row spread"><span class="muted small">${m.start} · ${m.doubleOut ? 'Double out' : 'Straight out'} · Al mejor de ${m.legsToWin * 2 - 1} · Leg ${m.legs.length}</span>
      <span class="row">${voiceBtn()}<button class="ghost" data-action="matchexit">Menú</button></span></div>
    <div class="players">${cards}</div>
    ${m.players[cur] === CPU ? cpuPanel(m) : dartZone(m) ? dartPanel(m) : `${keypad(`Turno de ${esc(pname(m.players[cur]))}`, [0, 26, 41, 45, 60, 81, 85, 100, 140, 180])}
    <div class="grid2" style="margin-top:8px"><button data-action="x01undo">↶ Deshacer</button>
      <button class="primary" data-action="kpq" data-v="${curRem}" ${curRem <= 170 ? '' : 'disabled'}>✔ Cierre (${curRem})</button></div>
    ${m.doubleOut && curRem <= DART_ZONE && !boardMode() ? toBoardBtn.replace('Marcar tocando la diana', 'Dardo a dardo (mide tus dobles)') : ''}`}`;
}
function cpuPanel(m) {
  const c = ui.cpu, shown = c ? c.r.darts.slice(0, c.shown) : [];
  const pts = shown.map((d) => [d.x.toFixed(4), d.y.toFixed(4)]);
  return `<div class="card cputurn"><div class="row spread"><b>🤖 Tira la CPU…</b><span class="muted small">nivel ${m.cpu}</span></div>
      ${slots(shown.map((d) => d.label), true)}
      <div class="boardwrap">${Board.svg([0, 0, 1.22], { darts: pts, square: true })}</div></div>
    <button class="block" data-action="x01undo">↶ Deshacer mi última tirada</button>`;
}

function matchSummary(m) {
  const rows = m.players.map((pid, pi) => {
    const r = x01Stats(pid, [m]);
    return `<tr><td>${pi === m.winner ? '🏆 ' : ''}${esc(mName(m, pid))}</td><td class="num">${m.legsWon[pi]}</td><td class="num">${f1(r.avg)}</td><td class="num">${f1(r.f9)}</td><td class="num">${r.high}</td><td class="num">${r.hiCo || '–'}</td></tr>`;
  }).join('');
  return `<h1>🏆 ${esc(mName(m, m.players[m.winner]))} gana</h1>${cpuVerdict(m)}
    <div class="card"><table><tr><th>Jugador</th><th class="num">Legs</th><th class="num">Media</th><th class="num">1ª 9</th><th class="num">Máx</th><th class="num">Cierre</th></tr>${rows}</table></div>
    <div class="grid2"><button data-action="x01undo">↶ Deshacer último</button><button class="primary" data-action="matchsave">Guardar partida</button></div>
    <button class="block" style="margin-top:8px" data-action="rematch">Guardar y revancha</button>`;
}

function startMatch(cfg) {
  const players = cfg.cpu && !cfg.players.includes(CPU) ? [...cfg.players, CPU] : [...cfg.players];
  const n = players.length;
  ui.cpu = null;
  S.currentMatch = {
    id: uid(), t: Date.now(), start: cfg.start, doubleOut: cfg.doubleOut, legsToWin: cfg.legs, cpu: players.includes(CPU) ? cfg.cpu : undefined,
    players, sets: cfg.players.map((pid) => activeSet(pid)), legsWon: Array(n).fill(0), legs: [{ starter: 0, visits: [], winner: null }], finished: false, winner: null,
  };
  ui.screen = 'match';
  ui.kp = '';
  save();
  render();
}
function saveMatch() {
  const m = S.currentMatch;
  const humans = m.players.filter((pid) => pid !== CPU);
  setTimeout(applyDoubles);
  const before = humans.map((pid) => levelState(x01Stats(pid, S.games).avgs, X01_LEVELS, 'high').lvl);
  S.games.push(m);
  S.currentMatch = null;
  ui.screen = null;
  ui.tab = 'match';
  save();
  const ups = humans.filter((pid, i) => levelState(x01Stats(pid, S.games).avgs, X01_LEVELS, 'high').lvl > before[i]);
  if (ups.length) {
    modal(`<h3>🏆 ¡Subida de nivel!</h3>${ups.map((pid) => {
      const ls = levelState(x01Stats(pid, S.games).avgs, X01_LEVELS, 'high');
      return `<p><b>${esc(pname(pid))}</b>: ${ls.max ? 'nivel máximo de media alcanzado' : `nivel ${ls.level}, nuevo objetivo de media ≥ ${ls.target}`}.</p>`;
    }).join('')}<button class="primary block" data-action="close">¡Vamos!</button>`);
  }
  return m;
}

// ---------- Vistas de pestañas ----------
function playerSelect(action, current) {
  return `<select data-change="${action}" style="font:inherit;background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:8px">
    ${S.players.map((p) => `<option value="${p.id}" ${p.id === current ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
}

function focusDrill(pid) {
  // El ejercicio más flojo respecto a su objetivo (o sin medir aún) es el foco.
  const order = ['p20', 'first9', 'bob27', 'catch40', 'ladder', 'atc_s', 'atc_d'];
  let pick = null;
  for (const k of order) {
    const sm = drillSummary(k, pid);
    if (!pick || sm.progress < pick.sm.progress) pick = { k, sm };
  }
  return pick;
}

// ---------- Sesión guiada ----------
// Calentamiento, el foco, scoring, dobles y cierres; una vez por semana, además, Primeros 9
// para medirte. Al guardar un ejercicio de la sesión arranca el siguiente.
const today = () => new Date().toDateString();
function buildPlan(pid) {
  const lad = drillSummary('ladder', pid);
  const keys = ['atc_s', focusDrill(pid).k, 'p20', 'bob27', lad.n && lad.avg5 >= 60 ? 'catch40' : 'ladder'];
  const week = Date.now() - 7 * 864e5;
  if (!S.drills.some((d) => d.pid === pid && ['first9', 'jdc'].includes(d.key) && d.t > week)) keys.push('first9');
  return [...new Set(keys)];
}
const planOn = (pid) => S.plan && S.plan.pid === pid && S.plan.day === today() && S.plan.i < S.plan.keys.length;
const planTag = (c) => (planOn(c.pid) && S.plan.keys[S.plan.i] === c.key ? `<span class="tag ok">Sesión ${S.plan.i + 1}/${S.plan.keys.length}</span> ` : '');
function planCard(pid) {
  const p = S.plan;
  const items = p.keys.map((k, i) => {
    const done = p.scores[i];
    return `<li class="${i === p.i ? 'now' : done ? 'done' : ''}">${done ? '✔' : i === p.i ? '▶' : '·'} ${DRILLS[k].name}${done ? ` <span class="muted">— ${done.show ?? done.score} ${DRILLS[k].unit}</span>` : ''}</li>`;
  }).join('');
  const cur = p.keys[p.i], resumeIt = S.currentDrill?.key === cur && S.currentDrill.pid === pid;
  return `<div class="card" style="border-left-color:var(--red)">
    <div class="row spread"><span class="tag warn">Sesión de hoy</span><span class="muted small">${p.i}/${p.keys.length} hechos</span></div>
    <ul class="plan">${items}</ul>
    <button class="primary block" ${resumeIt ? 'data-action="resume" data-s="drill"' : 'data-action="plannext"'}>▶ ${resumeIt ? 'Continuar' : 'Empezar'}: ${DRILLS[cur].name}</button>
    <button class="ghost block" style="margin-top:6px" data-action="planend">Terminar la sesión</button></div>`;
}

function homeView() {
  const pid = ui.pid;
  const resume = S.currentDrill && !(planOn(pid) && S.currentDrill.key === S.plan.keys[S.plan.i])
    ? `<div class="card tap" data-action="resume" data-s="drill"><b>▶ Continuar: ${DRILLS[S.currentDrill.key].name}</b></div>` : '';
  const f = focusDrill(pid);
  const fD = DRILLS[f.k];
  const why = !f.sm.n ? 'Aún no tienes marca: haz uno para medir tu punto de partida.'
    : f.sm.ls.avg == null ? `Acabas de subir al ${levelLabel(f.sm.ls).toLowerCase()}: haz sesiones para medirte con el nuevo objetivo (${f.sm.target}).`
    : `${levelLabel(f.sm.ls)}: tu media en este nivel (${f1(f.sm.ls.avg)}) es la más lejana a su objetivo (${f.sm.target}).`;
  const cards = Object.entries(DRILLS).filter(([, D]) => !D.partyOnly).map(([k, D]) => {
    const sm = drillSummary(k, pid);
    const reached = sm.n && sm.progress >= 1;
    return `<div class="card tap" data-action="drillstart" data-k="${k}">
      <div class="row spread"><h3>${D.name}</h3><span class="tag ${reached ? 'ok' : sm.n ? 'warn' : ''}">${D.skill}</span></div>
      <div class="muted small">${D.sub}</div>
      <div class="row spread small" style="margin-top:6px"><span>${sm.n ? `Últ. <b>${sm.last}</b> · Récord <b>${sm.best}</b> · ${sm.n} sesiones` : 'Sin datos'}</span>
      <span class="muted">${sm.n ? (sm.ls.max ? 'Nv. máx.' : `Nv. ${sm.ls.level}`) + ' · ' : ''}Obj. ${cmp(D)}${sm.target}</span></div>
      ${sm.n ? `<div class="bar"><i style="width:${Math.min(100, sm.progress * 100)}%"></i></div>` : ''}</div>`;
  }).join('');
  const setBar = setsOf(pid).length
    ? `<div class="row spread" style="margin:-4px 0 12px"><span class="muted small">Entrenas con</span>${setSelect(pid)}</div>`
    : `<p class="small muted" style="margin:-4px 0 12px">¿Tienes varios juegos de dardos? Añádelos en Ajustes y la app te dirá con cuál rindes mejor.</p>`;
  return `<div class="row spread"><h1>Entrenar</h1>${playerSelect('pid', pid)}</div>${setBar}
    ${resume}
    ${planOn(pid) ? planCard(pid) : `<div class="card" style="border-left-color:var(--red)">
      <span class="tag warn">Foco de hoy</span><h3 style="margin-top:6px">${fD.name}</h3><p class="small muted">${why}</p>
      <button class="primary block" data-action="planstart">▶ Sesión guiada · ${buildPlan(pid).length} ejercicios</button>
      <p class="small muted" style="margin:6px 0">${buildPlan(pid).map((k) => DRILLS[k].name).join(' → ')}</p>
      <button class="block" data-action="drillstart" data-k="${f.k}">Solo el foco</button></div>`}
    <details class="card"><summary><b>Sesión recomendada (~35 min) para media ~38</b></summary>
      <ul class="tips small">
        <li><b>5′ Alrededor del reloj</b> — calentamiento y ritmo de lanzamiento.</li>
        <li><b>10′ Puntos al 20 ×2</b> — a tu nivel, el mayor salto de media viene de agrupar en el 20 (y no irte al 1/5).</li>
        <li><b>10′ Bob's 27</b> — dobles; es lo que te hace ganar legs.</li>
        <li><b>10′ Escalera de cierres</b> — aprender rutas de cierre bajo presión.</li>
        <li><b>Cuando la escalera pase de 60:</b> cámbiala por Catch 40, que practica los cierres de 61 a 100.</li>
        <li><b>Para medirte (1 vez por semana):</b> JDC Challenge, que mezcla puntuación y dobles; y Primeros 9 para ver tu media de arranque.</li>
        <li><b>Para variar:</b> Cricket o Shanghái en solitario en lugar del reloj, y Burma Road en lugar de un Puntos al 20.</li>
        <li><b>1 vez/semana: 501 en solitario</b> (pestaña Partida con un jugador) para medir tu media real.</li>
      </ul>
      <p class="small muted">Los objetivos suben solos: cuando la media de 5 sesiones en un nivel lo alcanza, pasas al siguiente y el objetivo se endurece. Cuando domines el reloj normal y Bob's 27, añade el reloj de dobles, el de triples y el reloj con premio.</p>
    </details>
    <h2>Ejercicios</h2>${cards}`;
}

// Rival CPU en la configuración de X01: nivel sugerido según tu media y tu balance.
function cpuSetup(st, opt) {
  const pid = st.players[0] || S.me;
  const avgs = x01Stats(pid, S.games).avgs.slice(-5);
  const sug = Cpu.suggest(avgs.length ? sum(avgs) / avgs.length : null);
  const rec = cpuRecord(pid);
  const lv = (l) => { const r = rec[l]; return r ? ` <small>${r.w}-${r.l}</small>` : ''; };
  const body = st.cpu ? `<div class="grid4" style="margin-top:6px">${Cpu.LEVELS.map((l) => `<button class="${st.cpu === l ? 'sel' : ''}" data-action="setup" data-f="cpu" data-v="${l}">${l}${lv(l)}</button>`).join('')}</div>
      <p class="small muted">El número es la media por tirada de la CPU (y tu balance contra ese nivel: ganadas-perdidas). ${avgs.length ? `Con tu media actual te toca el <b>${sug}</b>.` : 'Empieza por el 40.'} Cuando le ganes 3 de las 5 últimas, sube al siguiente nivel.</p>` : '';
  return `<h2>Rival</h2><div class="grid2"><button class="${st.cpu ? '' : 'sel'}" data-action="setup" data-f="cpu" data-v="0">Sin CPU</button>
    <button class="${st.cpu ? 'sel' : ''}" data-action="setup" data-f="cpu" data-v="${st.cpu || sug}">🤖 Contra la CPU</button></div>${body}`;
}
// Al acabar contra la CPU: si le has ganado 3 de las 5 últimas a este nivel, toca subir.
function cpuVerdict(m) {
  const humans = m.players.filter((pid) => pid !== CPU);
  if (!m.cpu || humans.length !== 1) return '';
  const pid = humans[0];
  const games = [...S.games, m].filter((g) => g.cpu === m.cpu && g.players.includes(pid) && g.players.includes(CPU)).slice(-5);
  const wins = games.filter((g) => g.players[g.winner] === pid).length;
  const next = Cpu.LEVELS.find((l) => l > m.cpu);
  if (wins >= 3 && games.length >= 3 && next) return `<div class="card"><b>📈 Le has ganado ${wins} de las ${games.length} últimas a la CPU ${m.cpu}.</b><p class="small muted">Es hora de subir: la próxima, contra la CPU ${next}.</p></div>`;
  return `<p class="muted small">Contra la CPU ${m.cpu}: ${wins} de las ${games.length} últimas ganadas. Con 3 de 5, toca subir de nivel.</p>`;
}

function matchTabView() {
  const st = ui.setup;
  if (S.currentMatch) {
    return `<h1>Partida</h1><div class="card tap" data-action="resume" data-s="match"><b>▶ Continuar partida en curso</b>
      <div class="muted small">${S.currentMatch.players.map((pid) => mName(S.currentMatch, pid)).map(esc).join(' vs ')} · ${S.currentMatch.start}</div></div>
      <button class="danger block" data-action="matchdiscard">Descartar partida en curso</button>`;
  }
  const opt = (field, val, label) => `<button class="${st[field] === val ? 'sel' : ''}" data-action="setup" data-f="${field}" data-v="${val}">${label}</button>`;
  const recent = [...S.games].reverse().slice(0, 8).map((g) => {
    const avgs = g.players.map((pid) => f1(x01Stats(pid, [g]).avg));
    return `<tr><td>${fdate(g.t)}</td><td>${g.players.map((pid, i) => (i === g.winner ? '<b>' + esc(mName(g, pid)) + '</b>' : esc(mName(g, pid)))).join(' – ')}</td><td class="num">${g.legsWon.join('-')}</td><td class="num">${avgs.join(' / ')}</td></tr>`;
  }).join('');
  const party = S.currentDrill?.players
    ? `<div class="card tap" data-action="resume" data-s="drill"><b>▶ Continuar: ${DRILLS[S.currentDrill.key].name}</b><div class="muted small">${S.currentDrill.players.map(pname).map(esc).join(' vs ')}</div></div>` : '';
  const games = [['x01', 'X01'], ['cricket', 'Cricket'], ['shanghai', 'Shanghái'], ['burma', 'Burma Road'], ['killer', 'Killer']];
  const gsel = `<div class="grid3 gsel">${games.map(([k, l]) => `<button class="${st.game === k ? 'sel' : ''}" data-action="setup" data-f="game" data-v="${k}">${l}</button>`).join('')}</div>`;
  const pickPlayers = `<h2>Jugadores (en orden de tiro)</h2>
    <div class="row wrap">${S.players.map((p) => {
      const i = st.players.indexOf(p.id);
      return `<button class="${i >= 0 ? 'sel' : ''}" data-action="setupPlayer" data-id="${p.id}">${i >= 0 ? i + 1 + '. ' : ''}${esc(p.name)}</button>`;
    }).join('')}<button data-action="addPlayer">＋ Añadir</button></div>`;
  const setLines = st.players.filter((pid) => setsOf(pid).length).map((pid) => `<div class="row spread small" style="margin-top:6px"><span>${esc(pname(pid))} juega con</span>${setSelect(pid)}</div>`).join('');
  if (st.game !== 'x01') {
    const D = DRILLS[st.game], np = st.players.length, few = np < (D.min || 1);
    const recentP = [...S.party].reverse().slice(0, 8).map((g) => `<tr><td>${fdate(g.t)}</td><td>${DRILLS[g.key]?.name ?? g.key}</td><td>${g.players.map((pid) => (pid === g.winner ? '<b>🏆 ' + esc(pname(pid)) + '</b>' : esc(pname(pid)))).join(' – ')}</td></tr>`).join('');
    return `${party}<h1>Nueva partida</h1>${gsel}
      <p class="small muted">${D.sub}</p><details><summary>Cómo se juega</summary><p class="small">${D.how}</p></details>
      ${pickPlayers}${setLines}
      ${st.game === 'cricket' && np > 1 ? `<h2>Modalidad</h2><div class="grid2">${opt('cut', false, 'Normal')}${opt('cut', true, 'Cut-throat')}</div>` : ''}
      ${st.game === 'shanghai' && np > 1 ? `<h2>Rondas</h2><div class="grid3">${opt('rounds', 7, '1 → 7')}${opt('rounds', 10, '1 → 10')}${opt('rounds', 20, '1 → 20')}</div>` : ''}
      <button class="primary block" style="margin-top:16px" data-action="partystart" ${few || !np ? 'disabled' : ''}>${few ? `Hacen falta ${D.min} jugadores` : np === 1 ? 'Empezar (solo, cuenta como entrenamiento)' : 'Empezar'}</button>
      ${recentP ? `<h2>Últimos juegos</h2><div class="card"><table><tr><th>Fecha</th><th>Juego</th><th>Jugadores</th></tr>${recentP}</table></div>` : ''}`;
  }
  return `${party}<h1>Nueva partida</h1>${gsel}
    ${pickPlayers}
    ${setLines}
    ${cpuSetup(st, opt)}
    <h2>Puntos</h2><div class="grid3">${opt('start', 301, '301')}${opt('start', 501, '501')}${opt('start', 701, '701')}</div>
    <h2>Legs</h2><div class="grid4">${opt('legs', 1, '1')}${opt('legs', 2, 'Mejor 3')}${opt('legs', 3, 'Mejor 5')}${opt('legs', 4, 'Mejor 7')}</div>
    <h2>Salida</h2><div class="grid2">${opt('doubleOut', true, 'Double out')}${opt('doubleOut', false, 'Straight out')}</div>
    <button class="primary block" style="margin-top:16px" data-action="matchstart" ${st.players.length ? '' : 'disabled'}>Empezar ${st.cpu ? `contra la CPU ${st.cpu}` : st.players.length === 1 ? '(solo, mide tu media)' : ''}</button>
    ${recent ? `<h2>Últimas partidas</h2><div class="card"><table><tr><th>Fecha</th><th>Jugadores</th><th class="num">Legs</th><th class="num">Medias</th></tr>${recent}</table></div>` : ''}`;
}

// ---------- Dónde caen tus dardos (Puntos al 20 / al 19) ----------
// Solo se usa el segmento tocado (número y anillo), no el punto exacto: al marcar
// se toca el número, así que la posición fina no es fiable y no se usa.
const SEG_DRILLS = [
  { key: 'p20', n: 20, right: 1, left: 5 },
  { key: 'p19', n: 19, right: 3, left: 7 },
];
function segCount(pts, g) {
  const c = { T: 0, S: 0, R: 0, L: 0, O: 0, n: pts.length };
  for (const [x, y] of pts) {
    const h = Board.hitAt(x, y);
    if (h.n === g.n) c[h.ring === 'T' ? 'T' : 'S']++;
    else if (h.n === g.right) c.R++;
    else if (h.n === g.left) c.L++;
    else c.O++;
  }
  return c;
}
// Sesgo lateral: si caen claramente más dardos a un lado que al otro.
function sideText(c, g) {
  const miss = c.R + c.L;
  if (c.n < 30 || miss < 8) return 'Aún pocos fallos laterales para ver un patrón.';
  const share = c.R / miss;
  if (share >= 0.65) return `Te vas más al <b>${g.right}</b> (derecha): ${Math.round(share * 100)} % de tus fallos laterales.`;
  if (share <= 0.35) return `Te vas más al <b>${g.left}</b> (izquierda): ${Math.round((1 - share) * 100)} % de tus fallos laterales.`;
  return `Fallas a los dos lados por igual (${g.right}: ${c.R}, ${g.left}: ${c.L}): no hay un vicio lateral.`;
}
function heatView(pid) {
  const blocks = SEG_DRILLS.map((g) => {
    const all = drillHistory(g.key, pid).filter((d) => d.pos?.some(Boolean));
    if (!all.length) return '';
    const used = [...new Set(all.map((d) => d.set ?? null))].filter(Boolean);
    const sel = ui.heatSet && used.includes(ui.heatSet) ? ui.heatSet : '';
    const pick = all.filter((d) => !sel || d.set === sel).slice(-10);
    const c = segCount(pick.flatMap((d) => d.pos.filter(Boolean)), g);
    const bar = (v, l, color) => `<div class="row spread small" style="margin-top:4px"><span style="width:34%">${l}</span>
      <div class="bar" style="flex:1;margin:0 8px"><i style="width:${c.n ? Math.round((100 * v) / c.n) : 0}%;${color ? `background:${color}` : ''}"></i></div><b style="width:42px;text-align:right">${pct(v, c.n)}</b></div>`;
    const filter = used.length
      ? `<div class="row wrap" style="margin:6px 0">${[['', 'Todos'], ...used.map((id) => [id, '🎯 ' + setName(id)])].map(([id, l]) => `<button class="${id === sel ? 'sel' : ''}" style="min-height:36px;padding:6px 10px" data-action="heatset" data-id="${id}">${esc(l)}</button>`).join('')}</div>`
      : '';
    const bySet = used.map((id) => {
      const cs = segCount(all.filter((d) => d.set === id).flatMap((d) => d.pos.filter(Boolean)), g);
      return cs.n < 30 ? `<li>🎯 ${esc(setName(id))}: faltan datos (${cs.n}/30 dardos)</li>`
        : `<li>🎯 ${esc(setName(id))}: T${g.n} <b>${pct(cs.T, cs.n)}</b> · en el ${g.n} <b>${pct(cs.T + cs.S, cs.n)}</b> · fuera del ${g.n} ${pct(cs.R + cs.L + cs.O, cs.n)}</li>`;
    }).join('');
    return `<div class="card"><div class="row spread"><b>${DRILLS[g.key].name}</b><span class="muted small">últimas ${pick.length} sesiones · ${c.n} dardos</span></div>${filter}
      ${bar(c.T, `T${g.n}`)}${bar(c.S, `${g.n} sencillo`)}${bar(c.R, `${g.right} (derecha)`, '#7a8796')}${bar(c.L, `${g.left} (izquierda)`, '#7a8796')}${bar(c.O, 'Otro / fuera', '#4a5563')}
      <p class="small" style="margin-top:8px">En el ${g.n}: <b>${pct(c.T + c.S, c.n)}</b>. ${sideText(c, g)}</p>
      ${bySet ? `<p class="small muted" style="margin-top:6px">Por juego de dardos:</p><ul class="tips small">${bySet}</ul>` : ''}</div>`;
  }).join('');
  if (!blocks) return '';
  return `<h2>Dónde caen tus dardos</h2>${blocks}
    <details><summary class="small">Cómo leerlo</summary><ul class="tips small">
      <li>Lo importante es que el grupo no se salga del número: con media ~40, meter el 85–90 % en el 20 ya da medias de 45+ aunque el triple entre poco.</li>
      <li>Si los fallos se van casi siempre al mismo lado, es un vicio de técnica (codo, alineación del pie o suelta), no mala suerte: corrige eso antes que nada.</li>
      <li>Si fallas a los dos lados por igual, toca trabajar la repetición: mismo ritmo y misma postura en cada dardo.</li></ul></details>`;
}

function meanVar(v) {
  const n = v.length, m = sum(v) / n;
  return { n, m, v: n > 1 ? sum(v.map((x) => (x - m) ** 2)) / (n - 1) : 0 };
}
// Compara el mejor juego con el segundo. Prueba t de Welch aproximada: con |t| ≥ 2
// la diferencia difícilmente es casualidad.
function setVerdict(a, b, better, unit) {
  const MIN = 5;
  if (a.n < MIN || b.n < MIN) return `<span class="muted">Faltan datos: mínimo ${MIN} sesiones con cada juego (llevas ${a.n} y ${b.n}).</span>`;
  const diff = Math.abs(a.m - b.m), se = Math.sqrt(a.v / a.n + b.v / b.n);
  const t = se ? diff / se : diff ? Infinity : 0;
  const worse = Math.abs(b.m) || 1;
  const p = Math.round((100 * diff) / worse);
  return t >= 2
    ? `<b style="color:var(--green-text)">✔ Rindes mejor con ${esc(setName(a.id))}</b> <span class="muted">(${better === 'high' ? '+' : '−'}${f1(diff)} ${unit}, ${p}%)</span>`
    : `<span class="muted">Sin diferencia clara todavía (${f1(diff)} ${unit}). Sigue alternando.</span>`;
}
function setsCompareView(pid) {
  const sets = setsOf(pid, true);
  if (!sets.length) return '';
  const ids = [...sets.map((x) => x.id), null];
  const rows = [{
    name: 'Partidas X01', sub: 'media por partida', better: 'high', unit: 'de media',
    data: ids.map((id) => ({ id, vals: x01Stats(pid, S.games.filter((g) => { const i = g.players.indexOf(pid); return i >= 0 && (g.sets?.[i] ?? null) === id; })).avgs })),
  }];
  for (const [k, D] of Object.entries(DRILLS)) {
    const hist = drillHistory(k, pid);
    rows.push({ name: D.name, sub: D.sub, better: D.better, unit: D.unit, data: ids.map((id) => ({ id, vals: hist.filter((d) => (d.set ?? null) === id).map((d) => d.score) })) });
  }
  const cards = rows.map((r) => {
    const ent = r.data.filter((d) => d.vals.length).map((d) => ({ id: d.id, ...meanVar(d.vals) }));
    if (!ent.some((e) => e.id)) return '';
    const named = ent.filter((e) => e.id).sort((a, b) => (r.better === 'high' ? b.m - a.m : a.m - b.m));
    const top = Math.max(...ent.map((e) => (r.better === 'high' ? Math.max(e.m, 0) : 1 / Math.max(e.m, 1))));
    const lines = [...named, ...ent.filter((e) => !e.id)].map((e) => {
      const w = top ? (100 * (r.better === 'high' ? Math.max(e.m, 0) : 1 / Math.max(e.m, 1))) / top : 0;
      return `<div class="setrow ${e.id ? '' : 'muted'}"><div class="row spread small"><span>${e.id ? '🎯 ' : ''}${esc(setName(e.id))}</span><span><b>${f1(e.m)}</b> <span class="muted">· ${e.n} ${r.name === 'Partidas X01' ? 'partidas' : 'sesiones'}</span></span></div>
        <div class="bar"><i style="width:${w}%"></i></div></div>`;
    }).join('');
    const verdict = named.length >= 2 ? `<p class="small" style="margin-top:8px">${setVerdict(named[0], named[1], r.better, r.unit)}</p>` : '';
    return `<div class="card"><h3>${r.name}</h3><div class="muted small">${r.sub} · ${r.better === 'high' ? 'más es mejor' : 'menos es mejor'}</div>${lines}${verdict}</div>`;
  }).join('');
  return `<h2>Comparativa de dardos</h2>
    <details class="card"><summary><b>Cómo comparar bien dos juegos</b></summary><ul class="tips small">
      <li>Usa el mismo ejercicio con los dos: <b>Puntos al 20</b> es el mejor para esto, o un 501 en solitario.</li>
      <li>Alterna el juego en cada sesión, el mismo día. Si un día juegas solo con uno, el cansancio o el día bueno cuentan como «mérito» del dardo.</li>
      <li>Haz al menos 5 sesiones con cada uno. Aquí verás si la diferencia es real o casualidad.</li>
      <li>Dale una o dos semanas a un juego nuevo: los primeros días suele rendir peor solo por la costumbre.</li></ul></details>
    ${cards || '<p class="muted">Aún no hay sesiones guardadas con un juego de dardos seleccionado.</p>'}`;
}

// ---------- Tus dobles ----------
// Por cada doble: dardos y aciertos en partida (zona de cierre dardo a dardo) y en
// entrenamiento (Bob's 27 y reloj de dobles).
const DOUBLES = Array.from({ length: 20 }, (_, i) => 'D' + (i + 1)).concat('Bull');
const DBL_MIN = 12; // dardos mínimos para fiarse del porcentaje de un doble
function doubleStats(pid) {
  const r = {};
  const add = (l, k, a, h) => {
    l = l === 'D-Bull' ? 'Bull' : l;
    const x = (r[l] = r[l] || { m: [0, 0], t: [0, 0] });
    x[k][0] += a; x[k][1] += h;
  };
  for (const g of S.games) {
    const pi = g.players.indexOf(pid);
    if (pi < 0) continue;
    for (const leg of g.legs) for (const v of leg.visits) if (v.pi === pi && v.dbl) for (const [l, h] of v.dbl) add(l, 'm', 1, h);
  }
  for (const d of S.drills) if (d.pid === pid && d.dbl) for (const [l, [a, h]] of Object.entries(d.dbl)) add(l, 't', a, h);
  for (const x of Object.values(r)) { x.a = x.m[0] + x.t[0]; x.h = x.m[1] + x.t[1]; x.rate = x.a ? x.h / x.a : 0; }
  return r;
}
// Las rutas de cierre se adaptan a tus dobles (los tuyos, no los de otros jugadores).
function applyDoubles() {
  const st = doubleStats(S.me), rates = {};
  for (const [l, x] of Object.entries(st)) if (x.a >= DBL_MIN) rates[l] = x.rate;
  Checkout.personal?.(rates);
  return rates;
}
function doublesView(pid) {
  const st = doubleStats(pid);
  const tot = (k) => Object.values(st).reduce((a, x) => [a[0] + x[k][0], a[1] + x[k][1]], [0, 0]);
  const m = tot('m'), t = tot('t');
  if (!m[0] && !t[0]) {
    return `<h2>Tus dobles</h2><p class="muted small">Aún no hay datos. Se miden en partida X01 cuando estás en zona de cierre (50 o menos) y marcas dardo a dardo en la diana, y en Bob's 27 y el reloj de dobles.</p>`;
  }
  const cell = ([a, h]) => (a ? `${pct(h, a)} <span class="muted">${h}/${a}</span>` : '<span class="muted">–</span>');
  const rows = DOUBLES.filter((l) => st[l]).sort((a, b) => st[b].a - st[a].a).map((l) => {
    const x = st[l], ok = x.a >= DBL_MIN;
    return `<tr><td><b>${l}</b></td><td class="num">${cell(x.m)}</td><td class="num">${cell(x.t)}</td>
      <td style="width:30%"><div class="bar" style="margin:0;opacity:${ok ? 1 : 0.45}"><i style="width:${Math.round(x.rate * 100)}%"></i></div></td></tr>`;
  }).join('');
  const solid = DOUBLES.filter((l) => st[l]?.a >= DBL_MIN).sort((a, b) => st[b].rate - st[a].rate);
  const mean = solid.length ? sum(solid.map((l) => st[l].rate)) / solid.length : 0;
  const best = solid.filter((l) => st[l].rate >= mean).slice(0, 3);
  const worst = solid.length >= 3 ? solid.filter((l) => st[l].rate < mean).slice(-2).reverse() : [];
  const advice = solid.length
    ? `<p class="small">💪 Tus mejores: ${best.map((l) => `<b>${l}</b> ${pct(st[l].h, st[l].a)}`).join(', ')}.${worst.length ? ` Te cuestan: ${worst.map((l) => `<b>${l}</b> ${pct(st[l].h, st[l].a)}`).join(', ')}.` : ''}</p>
       <p class="small muted">Las rutas de cierre que te sugiere la app ya tienen en cuenta tus dobles (solo los que llevan ${DBL_MIN} dardos o más).</p>`
    : `<p class="small muted">Cuando un doble lleve ${DBL_MIN} dardos, empezará a contar para tus rutas de cierre. Mientras tanto, las rutas buscan los cómodos: D20, D16 y D8.</p>`;
  return `<h2>Tus dobles</h2><div class="card">
    <div class="stats">${`<div class="stat"><b>${pct(m[1], m[0])}</b><span>En partida (${m[0]} dardos)</span></div><div class="stat"><b>${pct(t[1], t[0])}</b><span>Entreno (${t[0]} dardos)</span></div><div class="stat"><b>${pct(m[1] + t[1], m[0] + t[0])}</b><span>Total</span></div>`}</div>
    ${advice}
    <table class="small"><tr><th>Doble</th><th class="num">Partida</th><th class="num">Entreno</th><th></th></tr>${rows}</table>
    <p class="small muted" style="margin-top:6px">Partida: dardos tirados a un doble que cerraba. Entreno: Bob's 27 y reloj de dobles. Un profesional mete un 40 %; con media 40, un 15–20 % es normal.</p></div>`;
}

function statsView() {
  const pid = ui.pid;
  const r = x01Stats(pid, S.games);
  const s = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
  const drills = Object.entries(DRILLS).filter(([, D]) => !D.partyOnly).map(([k, D]) => {
    const sm = drillSummary(k, pid);
    if (!sm.n) return '';
    return `<div class="card"><div class="row spread"><h3>${D.name}</h3><span class="muted small">${sm.n} sesiones</span></div>
      <div class="row spread small"><span>Últ. <b>${sm.last}</b></span><span>Récord <b>${sm.best}</b></span><span>Media 5 <b>${f1(sm.avg5)}</b></span></div>
      <div class="row spread small" style="margin-top:4px"><span class="tag ${sm.ls.max ? 'ok' : 'warn'}">${levelLabel(sm.ls)}</span><span class="muted">Obj. ${cmp(D)}${sm.target} · ${Math.min(sm.ls.winN, LEVEL_WINDOW)}/${LEVEL_WINDOW} sesiones</span></div>
      <div class="bar"><i style="width:${Math.min(100, sm.ls.progress * 100)}%"></i></div>
      ${spark(sm.sc.slice(-30), sm.target)}${D.extra ? D.extra(sm.list) : ''}</div>`;
  }).join('');
  return `<div class="row spread"><h1>Estadísticas</h1>${playerSelect('pid', pid)}</div>
    <h2>Partidas X01</h2>
    ${r.games ? `<div class="stats">
      ${s(f1(r.avg), 'Media 3 dardos')}${s(f1(r.f9), 'Media 1ª 9')}${s(`${r.won}/${r.games}`, 'Partidas ganadas')}
      ${s(`${r.legsWon}/${r.legs}`, 'Legs ganados')}${s(pct(r.co, r.coOpp), 'Cierre (≤50)')}${s(r.hiCo || '–', 'Cierre máx.')}
      ${s(r.bestLeg ?? '–', 'Mejor leg (dardos)')}${s(r.high, 'Tirada máx.')}${s(`${r.t60}/${r.t100}`, '60+ / 100+')}
      ${s(r.t140, '140+')}${s(r.t180, '180')}${s(r.darts, 'Dardos')}</div>
      ${(() => {
        const ls = levelState(r.avgs, X01_LEVELS, 'high');
        return `<div class="card" style="margin-top:8px"><div class="row spread small"><span class="tag ${ls.max ? 'ok' : 'warn'}">${levelLabel(ls)}</span><span class="muted">Objetivo de media ≥${ls.target} · ${Math.min(ls.winN, LEVEL_WINDOW)}/${LEVEL_WINDOW} partidas</span></div>
          <div class="bar"><i style="width:${Math.min(100, ls.progress * 100)}%"></i></div>${spark(r.avgs.slice(-30), ls.target)}</div>`;
      })()}`
      : '<p class="muted">Aún no hay partidas guardadas.</p>'}
    ${doublesView(pid)}
    <h2>Entrenamiento</h2>${drills || '<p class="muted">Aún no hay ejercicios guardados.</p>'}
    ${heatView(pid)}
    ${setsCompareView(pid)}`;
}

function settingsView() {
  return `<h1>Ajustes</h1>
    <h2>Jugadores</h2>
    ${S.players.map((p) => `<div class="card row spread"><span>${esc(p.name)} ${p.id === S.me ? '<span class="tag ok">tú</span>' : ''}</span>
      <span class="row"><button data-action="renamePlayer" data-id="${p.id}">✎</button>${p.id === S.me ? '' : `<button data-action="setMe" data-id="${p.id}">Soy yo</button>`}</span></div>`).join('')}
    <button class="block" data-action="addPlayer">＋ Añadir jugador</button>
    <div class="row spread"><h2>Juegos de dardos</h2>${playerSelect('pid', ui.pid)}</div>
    <p class="small muted">Ponles un nombre que los distinga (marca, peso, punta…). Lo que juegues queda apuntado con el juego activo.</p>
    ${setsOf(ui.pid).map((x) => `<div class="card row spread"><span>🎯 ${esc(x.name)} ${x.id === activeSet(ui.pid) ? '<span class="tag ok">activo</span>' : ''}</span>
      <span class="row">${x.id === activeSet(ui.pid) ? '' : `<button data-action="useSet" data-id="${x.id}">Usar</button>`}<button data-action="renameSet" data-id="${x.id}">✎</button><button data-action="archiveSet" data-id="${x.id}">🗑</button></span></div>`).join('')}
    <button class="block" data-action="addSet">＋ Añadir juego de dardos</button>
    <h2>Voz</h2>
    ${canSpeak() ? (() => {
      const vp = voicePrefs(), voices = spanishVoices();
      return `<p class="small muted">Canta los puntos al marcar cada dardo o tirada. Usa la voz del propio móvil y funciona sin conexión.</p>
      <div class="grid2">${[[true, '🔊 Activada'], [false, '🔇 Desactivada']].map(([on, l]) => `<button class="${vp.on === on ? 'sel' : ''}" data-action="voiceset" data-f="on" data-v="${on}">${l}</button>`).join('')}</div>
      ${voices.length ? `<div class="row spread" style="margin-top:8px"><span class="small muted">Voz</span><select data-change="voice" style="max-width:70%">${voices.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === (vp.voice || voices[0].voiceURI) ? 'selected' : ''}>${esc(v.name)} (${v.lang})</option>`).join('')}</select></div>`
        : '<p class="small muted">Tu móvil no ofrece voces en español todavía; se usará la voz por defecto. En Android puedes instalarlas en Ajustes → Idioma → Síntesis de voz.</p>'}
      <div class="grid3" style="margin-top:8px">${[[0.9, 'Lenta'], [1.1, 'Normal'], [1.35, 'Rápida']].map(([r, l]) => `<button class="${vp.rate === r ? 'sel' : ''}" data-action="voiceset" data-f="rate" data-v="${r}">${l}</button>`).join('')}</div>
      <div class="row spread" style="margin-top:8px"><span class="small">Énfasis y efectos<br><span class="muted">más emoción en las tiradas buenas</span></span>
        <span class="row">${[[true, 'Sí'], [false, 'No']].map(([on, l]) => `<button class="${vp.emph === on ? 'sel' : ''}" data-action="voiceset" data-f="emph" data-v="${on}">${l}</button>`).join('')}</span></div>
      <button class="block" style="margin-top:8px" data-action="voicetest">▶ Probar: «Ciento ochenta»</button>`;
    })() : '<p class="small muted">Este navegador no permite voz.</p>'}
    <h2>Copia de seguridad</h2>
    <p class="small muted">Los datos se guardan solo en este dispositivo. Exporta de vez en cuando para no perderlos.</p>
    <div class="grid2"><button data-action="export">Exportar</button><button data-action="import">Importar</button></div>
    <input type="file" id="importFile" accept="application/json" hidden>
    <h2>Instalar en el móvil</h2>
    <p class="small muted">Android (Chrome): menú ⋮ → «Instalar aplicación». iPhone (Safari): Compartir → «Añadir a pantalla de inicio».</p>
    <h2>Zona peligrosa</h2><button class="danger block" data-action="reset">Borrar todos los datos</button>`;
}

// ---------- Render y eventos ----------
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* no soportado */ }
}

function render() {
  if (ui.screen === 'match' && !S.currentMatch) ui.screen = null;
  if (ui.screen === 'drill' && !S.currentDrill) ui.screen = null;
  const playing = !!ui.screen;
  document.body.classList.toggle('playing', playing);
  keepAwake(playing);
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  let html;
  if (ui.screen === 'match') html = matchView();
  else if (ui.screen === 'drill') html = drillView();
  else html = { home: homeView, match: matchTabView, stats: statsView, settings: settingsView }[ui.tab]();
  $('#app').innerHTML = html;
  if (ui.screen === 'match') cpuTick();
}

function askName(title, def = '') {
  const n = prompt(title, def);
  return n && n.trim() ? n.trim().slice(0, 24) : null;
}

const actions = {
  tab: (d) => { ui.tab = d.tab; window.scrollTo(0, 0); },
  close: () => closeModal(),
  resume: (d) => { ui.screen = d.s; },
  // ejercicios
  drillstart: (d) => {
    if (S.currentDrill && S.currentDrill.inputs.length && !confirm('Hay un ejercicio a medias. ¿Descartarlo y empezar otro?')) return;
    S.currentDrill = { key: d.k, pid: ui.pid, set: activeSet(ui.pid), cfg: DRILLS[d.k].init?.() ?? DRILLS[d.k].cfg ?? {}, inputs: [], t: Date.now() };
    ui.screen = 'drill'; ui.kp = ''; save(); window.scrollTo(0, 0);
  },
  din: (d) => drillInput(Number(d.v)),
  dundo: () => { const c = S.currentDrill; c.inputs.pop(); if (c.pos && c.pos.length > c.inputs.length) c.pos.length = c.inputs.length; if (c.times) c.times.length = Math.min(c.times.length, c.inputs.length); save(); },
  voicetoggle: () => { S.prefs = S.prefs || {}; S.prefs.voice = { ...voicePrefs(), on: !voicePrefs().on }; save(); if (!S.prefs.voice.on && canSpeak()) speechSynthesis.cancel(); },
  voiceset: (d) => { S.prefs = S.prefs || {}; S.prefs.voice = { ...voicePrefs(), [d.f]: ['on', 'emph'].includes(d.f) ? d.v === 'true' : Number(d.v) }; save(); },
  voicetest: () => { say([scoreCall(180), { text: 'Pepe, te quedan 40' }], { force: true }); return false; },
  heatset: (d) => { ui.heatSet = d.id || ''; },
  inputmode: () => { S.prefs = S.prefs || {}; S.prefs.input = boardMode() ? 'buttons' : 'board'; save(); },
  drillquit: () => {
    if (S.currentDrill.inputs.length && !confirm('¿Salir? El ejercicio queda a medias y podrás continuarlo.')) return;
    if (!S.currentDrill.inputs.length) S.currentDrill = null;
    ui.screen = null; save();
  },
  drillsave: () => {
    const c = S.currentDrill, st = drillState();
    if (c.players) {
      const r = { id: uid(), key: c.key, players: c.players, sets: c.sets, t: Date.now(), cfg: c.cfg, winner: st.winner == null ? null : c.players[st.winner], darts: c.inputs.length };
      S.party.push(r); S.currentDrill = null; ui.screen = null; ui.tab = 'match'; save();
      return r;
    }
    const before = drillSummary(c.key, c.pid).ls;
    S.drills.push({ id: uid(), key: c.key, pid: c.pid, set: c.set ?? null, t: Date.now(), score: st.score, darts: c.inputs.length, pos: c.pos?.some(Boolean) ? c.pos.map((p) => p && [+p[0].toFixed(4), +p[1].toFixed(4)]) : undefined, cfg: { ...c.cfg, qs: undefined }, detail: DRILLS[c.key].detail?.(st), sec: DRILLS[c.key].timed && quizAvg(c.times) != null ? Math.round(quizAvg(c.times) * 10) / 10 : undefined, dbl: DRILLS[c.key].dbl?.(c.inputs), reach: st.reach });
    applyDoubles();
    const inPlan = planOn(c.pid) && S.plan.keys[S.plan.i] === c.key;
    S.currentDrill = null; ui.screen = null; ui.tab = 'home'; save();
    const D = DRILLS[c.key], after = drillSummary(c.key, c.pid).ls;
    const up = after.lvl > before.lvl
      ? `<h3>🏆 ¡Subes de nivel!</h3><p><b>${D.name}</b>: ${after.max ? 'has completado todos los niveles. ¡Ejercicio dominado!' : `ahora estás en el nivel ${after.level} de ${after.total}.`}</p>
        <p class="muted">${after.max ? 'Dale más tiempo a los ejercicios donde vas más flojo.' : `Nuevo objetivo: ${cmp(D)} ${after.target} ${D.unit} de media en ${LEVEL_WINDOW} sesiones.`}</p>` : '';
    if (inPlan) {
      const p = S.plan;
      p.scores[p.i] = { score: st.score, show: String(DRILLS[c.key].fmt ? DRILLS[c.key].fmt({ score: st.score, reach: st.reach }) : st.score) };
      p.i++;
      save();
      if (p.i < p.keys.length) {
        const next = DRILLS[p.keys[p.i]];
        actions.drillstart({ k: p.keys[p.i] });
        say(`Siguiente: ${next.name}`);
        modal(`${up || `<h3>✔ ${D.name}: ${st.score} ${D.unit}</h3>`}<p>Siguiente (${p.i + 1}/${p.keys.length}): <b>${next.name}</b></p>
          <p class="small muted">${next.sub}</p>
          <button class="primary block" data-action="close">¡Vamos!</button>
          <button class="ghost block" style="margin-top:6px" data-action="planend">Terminar la sesión aquí</button>`);
        return;
      }
      const list = p.keys.map((k, i) => `<li>${DRILLS[k].name}: <b>${p.scores[i]?.show ?? p.scores[i]?.score ?? '–'}</b> ${DRILLS[k].unit}</li>`).join('');
      say({ text: '¡Sesión completada!', pitch: 1.25, fx: 'win' });
      modal(`${up}<h3>🎯 ¡Sesión completada!</h3><ul class="tips small">${list}</ul><button class="primary block" data-action="close">Hecho</button>`);
      return;
    }
    if (up) modal(`${up}<button class="primary block" data-action="close">¡Vamos!</button>`);
  },
  planstart: () => {
    if (S.currentDrill?.inputs.length && !confirm('Hay un ejercicio a medias. ¿Descartarlo y empezar la sesión?')) return;
    S.currentDrill = null;
    S.plan = { pid: ui.pid, day: today(), keys: buildPlan(ui.pid), i: 0, scores: [] };
    actions.drillstart({ k: S.plan.keys[0] });
  },
  plannext: () => {
    if (S.currentDrill?.inputs.length && !confirm('Hay otro ejercicio a medias. ¿Descartarlo?')) return;
    S.currentDrill = null;
    actions.drillstart({ k: S.plan.keys[S.plan.i] });
  },
  planend: () => {
    closeModal();
    if (S.currentDrill && !S.currentDrill.inputs.length) { S.currentDrill = null; ui.screen = null; }
    S.plan = null; save();
  },
  // teclado
  kp: (d) => { if (ui.kp.length < 3) ui.kp = (ui.kp === '0' ? '' : ui.kp) + d.v; const el = $('#kpv'); if (el) el.textContent = ui.kp; return false; },
  kpdel: () => { ui.kp = ui.kp.slice(0, -1); const el = $('#kpv'); if (el) el.innerHTML = ui.kp || '&nbsp;'; return false; },
  kpok: () => { if (ui.kp !== '') submitScore(Number(ui.kp)); return false; },
  kpq: (d) => { submitScore(Number(d.v)); return false; },
  // partida
  setup: (d) => { ui.setup[d.f] = d.f === 'game' ? d.v : ['doubleOut', 'cut'].includes(d.f) ? d.v === 'true' : Number(d.v); },
  setupPlayer: (d) => {
    const a = ui.setup.players, i = a.indexOf(d.id);
    if (i >= 0) a.splice(i, 1); else a.push(d.id);
  },
  addPlayer: () => {
    const n = askName('Nombre del jugador');
    if (!n) return;
    const p = { id: uid(), name: n };
    S.players.push(p);
    if (ui.tab === 'match') ui.setup.players.push(p.id);
    save();
  },
  matchstart: () => startMatch(ui.setup),
  partystart: () => {
    const st = ui.setup, D = DRILLS[st.game], np = st.players.length;
    if (S.currentDrill?.inputs.length && !confirm('Hay un ejercicio o juego a medias. ¿Descartarlo y empezar este?')) return;
    const cfg = { ...(D.init?.(np) ?? D.cfg ?? {}), np };
    if (st.game === 'cricket') cfg.cut = np > 1 && st.cut;
    if (st.game === 'shanghai') cfg.rounds = np > 1 ? st.rounds : 20; // en solitario, siempre 20 (para comparar marcas)
    S.currentDrill = { key: st.game, pid: st.players[0], players: np > 1 ? [...st.players] : undefined, sets: st.players.map(activeSet), set: activeSet(st.players[0]), cfg, inputs: [], t: Date.now() };
    ui.screen = 'drill'; save(); window.scrollTo(0, 0);
  },
  partyrematch: () => {
    const r = actions.drillsave();
    ui.setup = { ...ui.setup, game: r.key, players: [...r.players.slice(1), r.players[0]], cut: !!r.cfg.cut, rounds: r.cfg.rounds ?? ui.setup.rounds };
    actions.partystart();
  },
  x01fin: (d) => { x01Finish(Number(d.s), Number(d.d)); return false; },
  x01undo: () => { x01Undo(); return false; },
  x01miss: () => { x01Dart({ label: 'Fuera', v: 0, ring: 'O', n: 0 }, null); return false; },
  matchexit: () => { ui.screen = null; ui.tab = 'match'; },
  matchdiscard: () => { if (confirm('¿Descartar la partida en curso? No se guardará.')) { S.currentMatch = null; save(); } },
  matchsave: () => { saveMatch(); },
  rematch: () => {
    const m = saveMatch();
    // revancha: rota quién empieza
    startMatch({ players: [...m.players.slice(1), m.players[0]], start: m.start, legs: m.legsToWin, doubleOut: m.doubleOut, cpu: m.cpu });
    return false;
  },
  // ajustes
  renamePlayer: (d) => { const p = S.players.find((x) => x.id === d.id); const n = askName('Nuevo nombre', p.name); if (n) { p.name = n; save(); } },
  addSet: () => {
    const n = askName(`Nombre del juego de dardos de ${pname(ui.pid)} (p. ej. «Tungsteno 22 g»)`);
    if (!n) return;
    const x = { id: uid(), pid: ui.pid, name: n, t: Date.now() };
    S.sets.push(x);
    if (!activeSet(ui.pid)) S.activeSet[ui.pid] = x.id;
    save();
  },
  useSet: (d) => { S.activeSet[ui.pid] = d.id; save(); },
  renameSet: (d) => { const x = S.sets.find((y) => y.id === d.id); const n = askName('Nuevo nombre', x.name); if (n) { x.name = n; save(); } },
  archiveSet: (d) => {
    const x = S.sets.find((y) => y.id === d.id);
    if (!confirm(`¿Quitar «${x.name}» de la lista? Su historial se conserva en las estadísticas.`)) return;
    x.archived = true;
    if (S.activeSet[x.pid] === x.id) S.activeSet[x.pid] = null;
    save();
  },
  setMe: (d) => { S.me = d.id; ui.pid = d.id; save(); },
  export: () => {
    const blob = new Blob([JSON.stringify({ ...S, currentDrill: null }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dartonico-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return false;
  },
  import: () => { $('#importFile').click(); return false; },
  reset: () => {
    if (confirm('¿Borrar TODOS los datos (jugadores, partidas y entrenamientos)?') && confirm('Seguro? No se puede deshacer.')) {
      localStorage.removeItem(KEY); S = load(); ui.pid = S.me; ui.setup.players = [S.me]; ui.screen = null; save();
    }
  },
};

// Diana táctil: al tocar se ve qué hay debajo del dedo; se puede arrastrar para
// afinar y el dardo se apunta al levantar el dedo.
let tapState = null;
function tapMove(e) {
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(tapState.svg.getScreenCTM().inverse());
  tapState.p = [pt.x, pt.y];
  const mark = tapState.svg.querySelector('#tapmark');
  mark.setAttribute('cx', pt.x); mark.setAttribute('cy', pt.y); mark.setAttribute('visibility', 'visible');
  const h = Board.hitAt(pt.x, pt.y);
  const lab = $('#taplabel');
  lab.textContent = ui.screen === 'match' ? x01Preview(h) : DRILLS[S.currentDrill.key].preview(h, drillState());
  lab.classList.remove('muted');
}
document.addEventListener('pointerdown', (e) => {
  const svg = e.target.closest?.('svg[data-tap]');
  if (!svg || !(ui.screen === 'match' ? S.currentMatch : S.currentDrill)) return;
  e.preventDefault();
  try { svg.setPointerCapture(e.pointerId); } catch (err) { /* sin captura */ }
  tapState = { svg };
  tapMove(e);
}, { passive: false });
document.addEventListener('pointermove', (e) => { if (tapState) tapMove(e); });
document.addEventListener('pointerup', () => {
  if (!tapState) return;
  const p = tapState.p;
  tapState = null;
  if (navigator.vibrate && p) navigator.vibrate(15);
  if (p && ui.screen === 'match' && S.currentMatch) { x01Dart(Board.hitAt(p[0], p[1]), p); return; }
  if (!p || !S.currentDrill) return;
  const D = DRILLS[S.currentDrill.key];
  drillInput(D.fromHit(Board.hitAt(p[0], p[1]), drillState()), p);
});
document.addEventListener('pointercancel', () => { if (tapState) { tapState = null; render(); } });

// Respuesta inmediata al tocar: el botón se hunde (y vibra en Android) antes del click.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  b.classList.add('pressed');
  if (b.closest('#app') && navigator.vibrate) navigator.vibrate(12);
  setTimeout(() => b.classList.remove('pressed'), 160);
}, { passive: true });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b || b.disabled) return;
  const fn = actions[b.dataset.action];
  if (!fn) return;
  if (fn(b.dataset, b) !== false) render();
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.change === 'pid') { ui.pid = e.target.value; render(); }
  if (e.target.dataset.change === 'voice') { S.prefs = S.prefs || {}; S.prefs.voice = { ...voicePrefs(), voice: e.target.value }; save(); say('Hola, ¿echamos unos dardos?', { force: true }); }
  if (e.target.dataset.change === 'set') {
    const { pid, ctx, i } = e.target.dataset;
    let v = e.target.value || null;
    if (v === '__new') {
      const n = askName(`Nombre del juego de dardos de ${pname(pid)} (p. ej. «Tungsteno 22 g»)`);
      if (!n) { render(); return; }
      const x = { id: uid(), pid, name: n, t: Date.now() };
      S.sets.push(x);
      v = x.id;
    }
    S.activeSet[pid] = v;
    const c = S.currentDrill, m = S.currentMatch;
    if (ctx === 'drill' && c && !c.inputs.length) c.set = v;
    if (ctx === 'match' && m && matchUntouched(m)) { m.sets = m.sets || m.players.map(() => null); m.sets[Number(i)] = v; }
    save(); render();
  }
  if (e.target.id === 'importFile' && e.target.files[0]) {
    e.target.files[0].text().then((txt) => {
      try {
        const d = JSON.parse(txt);
        if (!Array.isArray(d.players) || !Array.isArray(d.games) || !Array.isArray(d.drills)) throw new Error('formato no válido');
        if (!confirm(`Importar ${d.games.length} partidas y ${d.drills.length} ejercicios? Sustituye los datos actuales.`)) return;
        S = { sets: [], activeSet: {}, prefs: { input: 'board' }, party: [], ...d, currentDrill: null, currentMatch: d.currentMatch ?? null };
        ui.pid = S.me; ui.setup.players = [S.me]; save(); render();
      } catch (err) { toast('No se pudo importar: ' + err.message); }
    });
  }
});
// Teclado físico (útil en tablet/PC)
document.addEventListener('keydown', (e) => {
  if (!$('#kpv') || !$('#modal').hidden) return;
  if (/^[0-9]$/.test(e.key)) actions.kp({ v: e.key });
  else if (e.key === 'Backspace') actions.kpdel();
  else if (e.key === 'Enter') actions.kpok();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ui.screen) { wakeLock = null; keepAwake(true); } });

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
applyDoubles();
render();
