'use strict';
/* Juegos de dardos «de pub» (Cricket, Shanghái, Burma Road, Killer).
   Funcionan en solitario (como ejercicio, con niveles) y con varios jugadores
   (desde la pestaña Partida). Se cargan antes de app.js y se añaden a DRILLS;
   usan sus utilidades (S, say, slots, boardBlock…) solo al ejecutarse.

   Cada dardo se guarda como un código numérico: número × 10 + multiplicador
   (0 fuera, 1 sencillo, 2 doble, 3 triple). 25 → 251, Bull → 252, T20 → 203.
   Los turnos son siempre de 3 dardos por jugador, en orden. */

const hitOf = (c) => ({ n: Math.floor(c / 10), m: c % 10 });
const codeOf = (h) => (h.n ? h.n * 10 + { S: 1, D: 2, T: 3 }[h.ring] : 0);
function hitLabel(c) {
  const { n, m } = hitOf(c);
  if (!n || !m) return '✘';
  if (n === 25) return m === 2 ? 'Bull' : '25';
  return ['', '', 'D', 'T'][m] + n;
}
const hitSpoken = (c) => (c ? spoken(hitLabel(c)) : 'fuera');
const turnOf = (k, np) => { const t = Math.floor(k / 3); return { pi: t % np, round: Math.floor(t / np), dart: k % 3 }; };
const gPlayers = () => S.currentDrill.players || [S.currentDrill.pid];
const gName = (pi) => pname(gPlayers()[pi]);
const FULL = [0, 0, 1.22];
const hb = (code, label, cls = '') => `<button class="${cls}" data-action="din" data-v="${code}">${label}</button>`;
const MISS = hb(0, 'Fallo / fuera', 'danger');
// Diana táctil o botones, según la preferencia.
function gameInput(view, buttons) {
  return boardMode() ? boardBlock(view, MISS) : `${buttons}<button class="danger block" style="margin-top:6px" data-action="din" data-v="0">Fallo / fuera</button>${toBoardBtn}`;
}
// Marcador: una ficha por jugador; con un jugador, solo su cifra.
function gameCards(st, main, meta = () => '') {
  if (st.np === 1) return '';
  return `<div class="gcards">${st.P.map((p, i) => `<div class="gc ${i === st.cur && !st.done ? 'on' : ''} ${st.done && i === st.winner ? 'win' : ''}">
    <span class="name">${esc(gName(i))}</span><b>${main(p, i)}</b><span class="meta">${meta(p, i)}</span></div>`).join('')}</div>`;
}
const turnLine = (st, extra = '') => `<p class="muted small" style="text-align:center">${st.np > 1 ? `Turno de <b style="color:var(--text)">${esc(gName(st.cur))}</b> · ` : ''}Dardo ${st.dart + 1}/3${extra}</p>`;
// Mejor puntuación; empate → null.
function leader(P, key = 'pts') {
  const max = Math.max(...P.map((p) => p[key]));
  const top = P.map((p, i) => (p[key] === max ? i : -1)).filter((i) => i >= 0);
  return top.length === 1 ? top[0] : null;
}
const turnEnd = (st) => st.np > 1 && st.dart === 0 && !st.done;
const nextTurn = (st) => (turnEnd(st) ? `Turno de ${gName(st.cur)}` : null);
const winCall = (st, solo) => (st.np === 1 ? { text: solo, pitch: 1.2, fx: 'win' }
  : { text: st.winner == null ? '¡Empate!' : `¡Juego! Gana ${gName(st.winner)}`, pitch: 1.3, rate: 0.9, fx: 'win' });

// ---------- Cricket ----------
const CR_NUMS = [20, 19, 18, 17, 16, 15, 25];
const crMark = (m) => ['', '/', '✕', 'Ⓧ'][Math.min(m, 3)];

// ---------- Burma Road ----------
const BURMA = [15, 16, 'D', 17, 18, 'T', 19, 20, 'B'];
const burmaName = (t) => ({ D: 'Doble', T: 'Triple', B: 'Bull' }[t] ?? String(t));
const burmaCounts = (t, n, m) => (!m ? false : typeof t === 'number' ? n === t : t === 'D' ? m === 2 : t === 'T' ? m === 3 : n === 25);

const GAMES = {
  cricket: {
    name: 'Cricket', sub: 'Cierra 20, 19, 18, 17, 16, 15 y Bull', skill: 'Triples / táctica', party: true,
    better: 'low', levels: [80, 65, 55, 47, 40], unit: 'dardos',
    how: 'Hay que «cerrar» el 15, 16, 17, 18, 19, 20 y el Bull, en el orden que quieras: cada número necesita 3 marcas (sencillo 1, doble 2, triple 3; el 25 es 1 marca y el Bull 2). Con amigos: si cierras un número que el rival aún tiene abierto, cada marca extra te da sus puntos. Gana quien lo cierra todo con más puntos (o los mismos). En «Cut-throat» los puntos se los comen los rivales y gana quien menos tiene. En solitario cuenta los dardos que necesitas para cerrarlo todo: entrena los triples 20, 19 y 18, justo los que te hacen falta para subir la media.',
    compute(inp, cfg) {
      const np = cfg.np || 1, cut = !!cfg.cut;
      const P = Array.from({ length: np }, () => ({ marks: Object.fromEntries(CR_NUMS.map((n) => [n, 0])), pts: 0, darts: 0, useful: 0 }));
      const all = (p) => CR_NUMS.every((n) => p.marks[n] >= 3);
      let winner = null, k = 0, last = null;
      for (; k < inp.length; k++) {
        const { pi } = turnOf(k, np), p = P[pi], { n, m } = hitOf(inp[k]);
        p.darts++;
        last = { pi, m: CR_NUMS.includes(n) ? m : 0, closed: null, pts: 0 };
        if (last.m) {
          const use = Math.min(3 - p.marks[n], m), extra = m - use;
          p.marks[n] += use; p.useful += use;
          if (use && p.marks[n] === 3) last.closed = n;
          const open = P.filter((q, j) => j !== pi && q.marks[n] < 3);
          if (extra && open.length) {
            p.useful += extra;
            if (cut) open.forEach((q) => (q.pts += extra * n)); else p.pts += extra * n;
            last.pts = extra * n;
          }
          if (!use && !(extra && open.length)) last.m = 0; // número ya cerrado por todos: no cuenta
        }
        if (all(p) && P.every((q, j) => j === pi || (cut ? p.pts <= q.pts : p.pts >= q.pts))) { winner = pi; k++; break; }
      }
      const t = turnOf(k, np), me = P[0];
      return { done: winner != null, winner, P, np, cut, cur: t.pi, dart: t.dart, last, score: me.darts, mpr: me.darts ? (me.useful / me.darts) * 3 : 0, visit: visitOf(inp.slice(0, k)).map(hitLabel) };
    },
    view: () => FULL,
    fromHit: codeOf,
    preview(h, st) {
      if (!CR_NUMS.includes(h.n)) return `${h.label} · no cuenta`;
      const m = { S: 1, D: 2, T: 3 }[h.ring], left = 3 - st.P[st.cur].marks[h.n];
      return `${h.label} · ${m} marca${m > 1 ? 's' : ''}${left > 0 && m >= left ? ' · ¡cierras!' : ''}`;
    },
    board(st) {
      const head = st.np > 1 ? `<tr><th></th>${st.P.map((p, i) => `<th class="${i === st.cur && !st.done ? 'on' : ''}">${esc(gName(i))}<br><b>${p.pts}</b></th>`).join('')}</tr>` : '';
      const rows = CR_NUMS.map((n) => {
        const dead = st.P.every((p) => p.marks[n] >= 3);
        return `<tr class="${dead ? 'dead' : ''}"><td class="crn">${n === 25 ? 'Bull' : n}</td>${st.P.map((p, i) => `<td class="crm ${i === st.cur && !st.done ? 'on' : ''}">${crMark(p.marks[n])}</td>`).join('')}</tr>`;
      }).join('');
      return `<table class="crtable">${head}${rows}</table>`;
    },
    render(st) {
      const btns = `<div class="grid3">${CR_NUMS.slice(0, 6).map((n) => hb(n * 10 + 1, n) + hb(n * 10 + 2, 'D' + n) + hb(n * 10 + 3, 'T' + n, 'primary')).join('')}${hb(251, '25')}${hb(252, 'Bull', 'primary')}</div>`;
      return `${this.board(st)}${slots(st.visit)}${turnLine(st, st.np === 1 ? ` · ${st.score} dardos · MPR ${f1(st.mpr)}` : '')}${gameInput(FULL, btns)}`;
    },
    detail: (st) => `${f1(st.mpr)} marcas por tirada`,
    say(st, v) {
      if (st.done) return winCall(st, `¡Todo cerrado! ${st.score} dardos`);
      const l = st.last;
      return [
        { text: hitSpoken(v), pitch: !l.m ? 0.85 : l.m === 3 ? 1.25 : 1.08, fx: l.m === 3 ? 'ton' : undefined },
        l.closed && { text: `Cerrado el ${l.closed === 25 ? 'bull' : l.closed}`, pitch: 1.15 },
        l.pts && { text: `${l.pts} puntos`, pitch: 1.1 },
        nextTurn(st),
      ];
    },
  },

  shanghai: {
    name: 'Shanghái', sub: 'Ronda 1 al 1… ronda 20 al 20', skill: 'Precisión / triples', party: true,
    better: 'high', levels: [170, 220, 270, 330, 400], unit: 'pts', cfg: { rounds: 20 },
    how: 'En la ronda 1 se tira al 1, en la 2 al 2… Cada dardo que entra en el número de la ronda suma su valor (sencillo ×1, doble ×2, triple ×3). Si en una misma ronda metes sencillo, doble y triple del número es un «Shanghái»: con amigos ganas en el acto. Si no, gana quien más puntos tenga al final. En solitario recorre los 20 números: es un reloj que premia apuntar al triple.',
    compute(inp, cfg) {
      const np = cfg.np || 1, R = cfg.rounds || 20;
      const P = Array.from({ length: np }, () => ({ pts: 0, hits: 0, darts: 0, sh: 0 }));
      let winner = null, k = 0, seen = new Set(), rp = 0, last = null;
      for (; k < inp.length; k++) {
        const { pi, round, dart } = turnOf(k, np), p = P[pi], { n, m } = hitOf(inp[k]);
        if (dart === 0) { seen = new Set(); rp = 0; }
        p.darts++;
        const ok = n === round + 1 && m > 0;
        if (ok) { p.pts += n * m; p.hits++; seen.add(m); rp += n * m; }
        last = { ok, m, sh: false, rp };
        if (dart === 2 && seen.size === 3) { p.sh++; last.sh = true; if (np > 1) { winner = pi; k++; break; } }
      }
      const t = turnOf(k, np);
      const done = winner != null || t.round >= R;
      if (done && winner == null) winner = leader(P);
      return { done, winner, P, np, R, cur: t.pi, dart: t.dart, round: t.round, target: Math.min(t.round + 1, R), last, score: P[0].pts, visit: visitOf(inp.slice(0, k)).map(hitLabel) };
    },
    view(st) { const [x, y] = Board.point(st.target, 0.62); return [x, y, 0.46]; },
    fromHit: codeOf,
    preview: (h, st) => (h.n === st.target ? `${h.label} · +${h.v}` : `${h.label} · no cuenta`),
    board: (st) => gameCards(st, (p) => p.pts, (p) => (p.sh ? `${p.sh}× Shanghái` : `${pct(p.hits, p.darts)} acierto`)),
    render(st) {
      const t = st.target;
      return `${this.board(st)}<div class="big-target compact">${t}</div>${slots(st.visit)}
        ${turnLine(st, ` · Ronda ${st.round + 1}/${st.R}${st.np === 1 ? ` · ${st.score} pts` : ''}`)}
        ${gameInput(this.view(st), `<div class="grid3">${hb(t * 10 + 1, t)}${hb(t * 10 + 2, 'D' + t)}${hb(t * 10 + 3, 'T' + t, 'primary')}</div>`)}`;
    },
    detail: (st) => `${pct(st.P[0].hits, st.P[0].darts)} acierto${st.P[0].sh ? ` · ${st.P[0].sh}× Shanghái` : ''}`,
    say(st, v) {
      const l = st.last;
      const dart = { text: l.ok ? hitSpoken(v) : 'nada', pitch: !l.ok ? 0.85 : l.m === 3 ? 1.25 : 1.08, fx: l.ok && l.m === 3 ? 'ton' : undefined };
      if (l.sh) return [dart, { text: '¡Shang... hái!', pitch: 1.45, rate: 0.8, fx: 'max' }, st.done ? winCall(st, `Terminado: ${st.score} puntos`) : nextTurn(st)];
      if (st.done) return [dart, winCall(st, `Terminado: ${st.score} puntos`)];
      if (st.dart !== 0) return dart;
      return [dart, { ...scoreCall(l.rp), text: `Ronda de ${l.rp}` }, st.np > 1 ? nextTurn(st) : `Ahora el ${st.target}`];
    },
  },

  burma: {
    name: 'Burma Road', sub: '15 · 16 · doble · 17 · 18 · triple · 19 · 20 · Bull', skill: 'Constancia', party: true,
    better: 'high', levels: [90, 130, 180, 230, 290], unit: 'pts',
    how: 'Nueve rondas, cada una con su objetivo: 15, 16, cualquier doble, 17, 18, cualquier triple, 19, 20 y Bull. Sumas el valor de los dardos que entran en el objetivo. Si en una ronda no metes ninguno, tu puntuación se queda en la MITAD. Castiga mucho los fallos: enseña a asegurar la zona en vez de jugártela, que es lo que más sube la media a tu nivel.',
    compute(inp, cfg) {
      const np = cfg.np || 1;
      const P = Array.from({ length: np }, () => ({ pts: 0, halves: 0, hits: 0, darts: 0, rp: 0 }));
      let k = 0, last = null;
      for (; k < inp.length; k++) {
        const { pi, round, dart } = turnOf(k, np), p = P[pi], { n, m } = hitOf(inp[k]), t = BURMA[round];
        if (dart === 0) p.rp = 0;
        p.darts++;
        const ok = burmaCounts(t, n, m);
        if (ok) { p.rp += n * m; p.hits++; }
        last = { ok, m, half: false, rp: p.rp, pts: 0 };
        if (dart === 2) {
          if (p.rp) p.pts += p.rp; else { p.pts = Math.floor(p.pts / 2); p.halves++; last.half = true; }
          p.rp = 0; last.pts = p.pts;
        }
      }
      const t = turnOf(k, np), done = t.round >= BURMA.length;
      return { done, winner: done ? leader(P) : null, P, np, cur: t.pi, dart: t.dart, round: t.round, target: BURMA[Math.min(t.round, BURMA.length - 1)], last, score: P[0].pts, visit: visitOf(inp).map(hitLabel) };
    },
    view(st) {
      const t = st.target;
      if (t === 'B') return [0, 0, 0.32];
      if (typeof t !== 'number') return FULL;
      const [x, y] = Board.point(t, 0.62); return [x, y, 0.46];
    },
    fromHit: codeOf,
    preview(h, st) { const m = { S: 1, D: 2, T: 3 }[h.ring]; return burmaCounts(st.target, h.n, h.n ? m : 0) ? `${h.label} · +${h.v}` : `${h.label} · no cuenta`; },
    board: (st) => gameCards(st, (p) => p.pts, (p, i) => (i === st.cur && p.rp ? `+${p.rp} en esta ronda` : p.halves ? `${p.halves}× mitad` : '')),
    render(st) {
      const t = st.target, me = st.P[st.cur];
      let btns;
      if (typeof t === 'number') btns = `<div class="grid3">${hb(t * 10 + 1, t)}${hb(t * 10 + 2, 'D' + t)}${hb(t * 10 + 3, 'T' + t, 'primary')}</div>`;
      else if (t === 'B') btns = `<div class="grid2">${hb(251, '25')}${hb(252, 'Bull', 'primary')}</div>`;
      else btns = `<div class="grid5">${Array.from({ length: 20 }, (_, i) => hb((i + 1) * 10 + (t === 'D' ? 2 : 3), t + (i + 1))).join('')}${t === 'D' ? hb(252, 'Bull') : ''}</div>`;
      return `${this.board(st)}<div class="big-target compact">${burmaName(t)}</div>${slots(st.visit)}
        ${turnLine(st, ` · Ronda ${st.round + 1}/${BURMA.length}${st.np === 1 ? ` · ${st.score} pts${me.rp ? ` (+${me.rp})` : ''}` : ''}`)}
        ${gameInput(this.view(st), btns)}`;
    },
    detail: (st) => `${st.P[0].halves}× mitad · ${pct(st.P[0].hits, st.P[0].darts)} acierto`,
    say(st, v) {
      const l = st.last;
      const dart = { text: l.ok ? hitSpoken(v) : 'nada', pitch: l.ok ? 1.12 : 0.85 };
      const end = l.half ? { text: `¡Mitad! Se queda en ${l.pts}`, pitch: 0.75, rate: 0.9, fx: 'bust' } : st.dart === 0 && { ...scoreCall(l.rp), text: `Ronda de ${l.rp}` };
      if (st.done) return [dart, end, winCall(st, `Terminado: ${st.score} puntos`)];
      if (st.dart !== 0) return dart;
      return [dart, end, st.np > 1 ? nextTurn(st) : `Ahora ${burmaName(st.target).toLowerCase()}`];
    },
  },

  killer: {
    name: 'Killer', sub: 'De 2 en adelante · dobles', skill: 'Dobles', party: true, partyOnly: true, min: 2,
    how: 'A cada jugador le toca un número al azar. Primero tienes que meter el doble de tu número para convertirte en «killer» 🔪. A partir de ahí, cada doble que metas en el número de un rival le quita una vida. Todos empiezan con 3 vidas; quien se queda sin vidas está fuera y gana el último que quede. Buen juego de dobles bajo presión con amigos.',
    init(np) {
      const nums = [];
      while (nums.length < np) { const n = 1 + Math.floor(Math.random() * 20); if (!nums.includes(n)) nums.push(n); }
      return { nums, lives: 3 };
    },
    compute(inp, cfg) {
      const np = cfg.np, nums = cfg.nums;
      const P = nums.map(() => ({ lives: cfg.lives, killer: false, darts: 0, hits: 0 }));
      let cur = 0, dart = 0, winner = null, last = null;
      const alive = () => P.map((p, i) => (p.lives > 0 ? i : -1)).filter((i) => i >= 0);
      for (const c of inp) {
        const p = P[cur], { n, m } = hitOf(c);
        p.darts++;
        last = { pi: cur, killer: false, victim: null, out: false };
        if (m === 2 && n <= 20) {
          const j = nums.indexOf(n);
          if (j === cur && !p.killer) { p.killer = true; last.killer = true; p.hits++; }
          else if (j >= 0 && j !== cur && p.killer && P[j].lives > 0) { P[j].lives--; last.victim = j; last.out = !P[j].lives; p.hits++; }
        }
        if (alive().length === 1) { winner = cur; break; }
        if (++dart === 3) { dart = 0; do cur = (cur + 1) % np; while (P[cur].lives <= 0); }
      }
      return { done: winner != null, winner, P, np, nums, cur, dart, last, score: 0, visit: visitOf(inp).map(hitLabel) };
    },
    view: () => FULL,
    fromHit: codeOf,
    preview(h, st) {
      const j = st.nums.indexOf(h.n);
      if (h.ring !== 'D' || j < 0) return `${h.label} · nada`;
      if (j === st.cur) return `${h.label} · ${st.P[j].killer ? 'tu número' : '¡te haces killer!'}`;
      return `${h.label} · ${st.P[st.cur].killer ? `vida a ${gName(j)}` : `de ${gName(j)} (aún no eres killer)`}`;
    },
    board: (st) => gameCards(st, (p, i) => `${st.nums[i]}`, (p) => (p.lives ? `${'❤'.repeat(p.lives)}${p.killer ? ' 🔪' : ''}` : 'Fuera')),
    render(st) {
      const btns = `<div class="grid3">${st.nums.map((n, i) => (st.P[i].lives ? hb(n * 10 + 2, `D${n}<small> ${esc(gName(i)).slice(0, 6)}</small>`, i === st.cur ? 'primary' : '') : '')).join('')}</div>`;
      const me = st.P[st.cur];
      return `${this.board(st)}${slots(st.visit)}${turnLine(st, ` · ${me.killer ? '🔪 a por los dobles rivales' : `busca el D${st.nums[st.cur]}`}`)}${gameInput(FULL, btns)}`;
    },
    say(st, v) {
      if (st.done) return winCall(st, '');
      const l = st.last;
      return [
        { text: hitSpoken(v), pitch: l.killer || l.victim != null ? 1.15 : 0.95 },
        l.killer && { text: `¡${gName(l.pi)} es killer!`, pitch: 1.3, fx: 'ton' },
        l.victim != null && (l.out ? { text: `¡${gName(l.victim)}, eliminado!`, pitch: 0.8, fx: 'bust' } : { text: `${gName(l.victim)} pierde una vida`, pitch: 1.1, fx: 'ton' }),
        nextTurn(st),
      ];
    },
  },
};
