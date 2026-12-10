'use strict';
/* Ejercicios de entrenamiento extra: Puntos al 19, Primeros 9, Catch 40 y JDC Challenge.
   Se cargan después de games.js (usan hitOf, codeOf, hitLabel, hitSpoken, hb, MISS)
   y antes de app.js, que los añade a DRILLS. */

// ---------- Puntos al 19 ----------
// Botones colocados como en la diana: el 19 está abajo, con el 7 a la izquierda y el 3
// a la derecha; de dentro afuera, triple, sencillo y doble.
const P19_BTNS = [[21, 'T7'], [57, 'T19', 'primary'], [9, 'T3'], [7, '7'], [19, '19'], [3, '3'], [14, 'D7'], [38, 'D19'], [6, 'D3']];
const P19_LABEL = Object.fromEntries([[0, '✘'], ...P19_BTNS.map(([v, l]) => [v, l])]);

// ---------- JDC Challenge ----------
// Shanghái 10→15, un dardo a cada doble (D1…D20 y Bull) y Shanghái 15→20.
const JDC = [
  ...[10, 11, 12, 13, 14, 15].flatMap((n) => [0, 1, 2].map((d) => ({ s: n, d }))),
  ...Array.from({ length: 20 }, (_, i) => ({ dbl: i + 1 })), { dbl: 25 },
  ...[15, 16, 17, 18, 19, 20].flatMap((n) => [0, 1, 2].map((d) => ({ s: n, d }))),
];
const jdcName = (slot) => (slot.s ? String(slot.s) : slot.dbl === 25 ? 'Bull' : 'D' + slot.dbl);

const TRAINING = {
  p19: {
    name: 'Puntos al 19', sub: '30 dardos al T19', skill: 'Scoring / plan B',
    better: 'high', levels: [430, 475, 520, 570, 630], unit: 'pts',
    how: 'Como Puntos al 20, pero al T19: es la alternativa cuando tus propios dardos tapan el T20, y hay mucha gente que agrupa mejor aquí. Cualquier número que no sea 19, 7 o 3 cuenta como Fuera (0). Compara tus marcas con las de Puntos al 20: si te salen parecidas o mejores, en partida cambia al 19 sin miedo cuando el 20 esté tapado.',
    compute(inp) {
      const total = sum(inp), n = inp.length;
      const in19 = inp.filter((v) => v === 19 || v === 38 || v === 57).length;
      return { done: n >= 30, score: total, n, in19, t19: inp.filter((v) => v === 57).length, avg: n ? (total / n) * 3 : 0, visit: visitOf(inp).map((v) => P19_LABEL[v]) };
    },
    view() { const [x, y] = Board.point(19, 0.72); return [x, y, 0.43]; },
    fromHit: (h) => ([19, 7, 3].includes(h.n) ? h.v : 0),
    preview(h) { const v = this.fromHit(h); return v ? `${h.label} · ${v}` : `${h.label} · Fuera (0)`; },
    render(st) {
      const info = `Dardo ${Math.min(st.n + 1, 30)}/30 · Media ${f1(st.avg)} · En el 19 ${pct(st.in19, st.n)} · T19: ${st.t19}`;
      if (boardMode()) {
        return `<div class="big-target compact">${st.score}</div>${slots(st.visit)}
          <p class="muted small" style="text-align:center">${info}</p>${boardBlock(this.view(), hb(0, 'Fuera / otro', 'danger'))}`;
      }
      return `<div class="big-target">${st.score}</div>${slots(st.visit)}<p class="muted" style="text-align:center">${info}</p>
        <div class="board3">${P19_BTNS.map(([v, l, c]) => hb(v, l, c)).join('')}</div>
        <button class="danger block" style="margin-top:6px" data-action="din" data-v="0">Fuera / otro número</button>${toBoardBtn}`;
    },
    detail: (st) => `media ${f1(st.avg)} · ${pct(st.in19, st.n)} en el 19 · ${st.t19} T19`,
    say(st, v) {
      const text = v ? spoken(P19_LABEL[v]) : 'fuera';
      const dart = v === 57 ? { text: `¡${text}!`, pitch: 1.25 } : !v ? { text, pitch: 0.8 } : [19, 38].includes(v) ? { text } : { text, pitch: 0.9 };
      if (st.done) return [dart, { text: `Terminado: ${st.score} puntos`, fx: 'win' }];
      if (st.n % 3) return dart;
      const total = sum(S.currentDrill.inputs.slice(-3));
      return [dart, { ...scoreCall(total), text: `Tirada de ${total}` }];
    },
  },

  first9: {
    name: 'Primeros 9', sub: '5 series de 9 dardos, como el arranque de un 501', skill: 'Scoring',
    better: 'high', levels: [40, 44, 48, 53, 58], unit: 'de media', keypad: true,
    how: 'Simula el arranque de un leg de 501: 3 tiradas (9 dardos) al T20 y una pausa corta, como si recogieras los dardos y empezara otro leg. Son 5 series. Apunta los puntos de cada tirada; la puntuación es tu media por tirada. A tu nivel la media de los primeros 9 dardos es la que más tira de la media total, y aquí la mides sin depender de cómo cierres.',
    compute(inp) {
      const n = inp.length, series = [];
      for (let i = 0; i < n; i += 3) series.push(sum(inp.slice(i, i + 3)));
      const full = series.filter((_, i) => i * 3 + 3 <= n);
      const avg = n ? sum(inp) / n : 0;
      return { done: n >= 15, score: Math.round(avg * 10) / 10, avg, n, series, best: full.length ? Math.max(...full) : 0 };
    },
    render(st) {
      const list = st.series.map((s, i) => `<span class="tag ${i * 3 + 3 <= st.n ? '' : 'warn'}">${s}</span>`).join(' ');
      return `<div class="big-target">${st.n ? f1(st.avg) : '–'}</div>
        <p class="muted" style="text-align:center">Serie ${Math.min(Math.floor(st.n / 3) + 1, 5)}/5 · Tirada ${(st.n % 3) + 1}/3${st.best ? ` · Mejor serie ${st.best}` : ''}</p>
        ${list ? `<p style="text-align:center">${list}</p>` : ''}
        ${keypad('Puntos de la tirada', [0, 26, 41, 45, 60, 81, 85, 100, 140, 180])}`;
    },
    detail: (st) => `mejor serie ${st.best} (${f1(st.best / 3)} de media)`,
    say(st, v) {
      if (st.done) return [scoreCall(v), { text: `Terminado. Media ${String(st.score).replace('.', ' coma ')}`, fx: 'win' }];
      if (st.n % 3) return scoreCall(v);
      const s = st.series[st.series.length - 1];
      return [scoreCall(v), { text: `Serie de ${s}. Descansa y empieza otra`, pitch: s >= 150 ? 1.2 : 1 }];
    },
  },

  catch40: {
    name: 'Catch 40', sub: 'Cierres del 61 al 100 · 6 dardos cada uno', skill: 'Cierres',
    better: 'high', levels: [25, 35, 45, 55, 70], unit: 'pts',
    how: 'Recorre los cierres del 61 al 100 con 6 dardos (2 tiradas) para cada uno. Cerrar en 2 dardos da 3 puntos, en 3 dardos 2 puntos y en 4, 5 o 6 dardos 1 punto. Con media ~38, la franja de 61 a 100 es la que más te vas a encontrar para cerrar en partida. Debajo del número sale la ruta recomendada. Al acabar cada número, marca con cuántos dardos cerraste o «No cerrado».',
    compute(inp) {
      const n = inp.length;
      const pts = sum(inp.map((d) => (d === 2 ? 3 : d === 3 ? 2 : d >= 4 ? 1 : 0)));
      return { done: n >= 40, score: pts, n, target: 61 + n, ok: inp.filter((d) => d > 0).length, two: inp.filter((d) => d === 2).length };
    },
    render(st) {
      const co = Checkout.suggest(st.target), min = Checkout.minDarts(st.target);
      return `<div class="big-target">${st.target}</div>
        <p style="text-align:center;color:var(--gold)">${co ? co.join(' · ') : '&nbsp;'}</p>
        <p class="muted" style="text-align:center">Cierre ${st.n + 1}/40 · ${st.score} pts · Cerrados ${st.ok}<br>¿Con cuántos dardos lo cerraste?</p>
        <div class="grid3">${[2, 3, 4, 5, 6].map((d) => `<button class="${d <= 3 ? 'primary' : ''}" data-action="din" data-v="${d}" ${d < min ? 'disabled' : ''}>${d}<small> ${d === 2 ? '+3' : d === 3 ? '+2' : '+1'}</small></button>`).join('')}${hb(0, 'No', 'danger')}</div>`;
    },
    detail: (st) => `${st.ok}/40 cerrados · ${st.two} en 2 dardos`,
    say(st, v) {
      const r = v ? { text: `Cerrado en ${v}`, pitch: v === 2 ? 1.3 : v === 3 ? 1.15 : 1, fx: v === 2 ? 'big' : v === 3 ? 'ton' : undefined } : { text: 'No cerrado', pitch: 0.85 };
      if (st.done) return [r, { text: `Terminado: ${st.score} puntos`, fx: 'win' }];
      const co = Checkout.suggest(st.target);
      return [r, `Ahora ${st.target}${co ? ': ' + co.map(spoken).join(', ') : ''}`];
    },
  },

  jdc: {
    name: 'JDC Challenge', sub: 'Shanghái 10→15 · los 21 dobles · Shanghái 15→20', skill: 'Completo',
    better: 'high', levels: [330, 420, 520, 620, 750], unit: 'pts',
    how: 'La prueba de nivel de la academia juvenil de la PDC (JDC), en tres partes. 1) Shanghái del 10 al 15: 3 dardos a cada número, cada dardo dentro suma su valor (S×1, D×2, T×3); sencillo, doble y triple del mismo número en una ronda es Shanghái y da 100 puntos extra. 2) Un dardo a cada doble, del D1 al D20 y el Bull: cada acierto vale 50. 3) Shanghái del 15 al 20, igual que la primera parte. Son 57 dardos (~15 minutos) y trabaja puntuación y dobles a la vez.',
    compute(inp) {
      let pts = 0, sh = 0, dh = 0, seen = new Set(), rp = 0, last = null;
      inp.forEach((c, k) => {
        const slot = JDC[k], { n, m } = hitOf(c);
        if (slot.s) {
          if (slot.d === 0) { seen = new Set(); rp = 0; }
          const ok = n === slot.s && m > 0;
          if (ok) { pts += n * m; rp += n * m; seen.add(m); }
          last = { ok, m, sh: false, rp, end: slot.d === 2 };
          if (slot.d === 2 && seen.size === 3) { pts += 100; sh++; last.sh = true; }
        } else {
          const ok = m === 2 && n === slot.dbl;
          if (ok) { pts += 50; dh++; }
          last = { ok, dbl: true };
        }
      });
      const k = inp.length, slot = JDC[Math.min(k, JDC.length - 1)];
      const part = k < 18 ? 1 : k < 39 ? 2 : 3;
      return { done: k >= JDC.length, score: pts, sh, dh, k, slot, part, last, visit: visitOf(inp).map(hitLabel) };
    },
    view(st) {
      const s = st.slot;
      if (s.dbl === 25) return [0, 0, 0.32];
      if (s.dbl) { const [x, y] = Board.point(s.dbl, 0.9); return [x, y, 0.4]; }
      const [x, y] = Board.point(s.s, 0.62); return [x, y, 0.46];
    },
    fromHit: codeOf,
    preview(h, st) {
      const s = st.slot;
      if (s.dbl) return h.ring === 'D' && h.n === s.dbl ? `${h.label} · +50` : `${h.label} · fuera`;
      return h.n === s.s ? `${h.label} · +${h.v}` : `${h.label} · no cuenta`;
    },
    render(st) {
      const s = st.slot;
      const btns = s.dbl
        ? `<div class="grid2">${hb(0, 'Fallo', 'danger')}${hb(s.dbl * 10 + 2, 'Dentro', 'primary')}</div>`
        : `<div class="grid3">${hb(s.s * 10 + 1, s.s)}${hb(s.s * 10 + 2, 'D' + s.s)}${hb(s.s * 10 + 3, 'T' + s.s, 'primary')}</div>`;
      const info = `<p class="muted small" style="text-align:center">Parte ${st.part}/3 · ${s.dbl ? `Doble ${st.k - 17}/21 · ${st.dh} dentro` : `Dardo ${s.d + 1}/3`} · ${st.score} pts${st.sh ? ` · ${st.sh}× Shanghái` : ''}</p>`;
      const body = boardMode() ? boardBlock(this.view(st), MISS)
        : s.dbl ? `${btns}${toBoardBtn}` : `${btns}<button class="danger block" style="margin-top:6px" data-action="din" data-v="0">Fallo</button>${toBoardBtn}`;
      return `<div class="big-target compact">${jdcName(s)}</div>${slots(st.visit)}${info}${body}`;
    },
    detail: (st) => `${st.dh}/21 dobles${st.sh ? ` · ${st.sh}× Shanghái` : ''}`,
    say(st, v) {
      const l = st.last;
      const dart = l.dbl ? { text: l.ok ? '¡Dentro!' : 'Fuera', pitch: l.ok ? 1.25 : 0.85, fx: l.ok ? 'ton' : undefined }
        : { text: l.ok ? hitSpoken(v) : 'nada', pitch: !l.ok ? 0.85 : l.m === 3 ? 1.25 : 1.08 };
      const next = st.done ? { text: `Terminado: ${st.score} puntos`, fx: 'win' }
        : st.k === 18 ? 'Segunda parte: dobles. Doble 1'
        : st.k === 39 ? 'Tercera parte: el 15'
        : st.slot.dbl ? spoken(jdcName(st.slot))
        : l.end ? `Ahora el ${st.slot.s}` : null;
      return [dart, l.sh && { text: '¡Shang... hái! Cien puntos', pitch: 1.45, rate: 0.8, fx: 'max' }, l.end && !l.sh && !l.dbl && { ...scoreCall(l.rp), text: `Ronda de ${l.rp}` }, next];
    },
  },
};
