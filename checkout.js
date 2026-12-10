// Calculadora de cierres (double-out). Prioriza: menos dardos, preparar con
// sencillos antes que triples (más asequible con media ~40) y dobles "buenos"
// (D20, D16, D8...) que dejan margen si caes en el sencillo.
(function () {
  const THROWS = [];
  for (let n = 1; n <= 20; n++) {
    THROWS.push({ label: String(n), v: n, cost: 1 });
    THROWS.push({ label: 'T' + n, v: 3 * n, cost: n >= 18 ? 2.5 : 3.5 });
    THROWS.push({ label: 'D' + n, v: 2 * n, cost: 4.5 });
  }
  THROWS.push({ label: '25', v: 25, cost: 3 });
  THROWS.push({ label: 'Bull', v: 50, cost: 4 });

  const GOOD = { 20: 0, 16: 0, 8: 0.5, 18: 0.8, 10: 0.8, 12: 0.8, 4: 1, 14: 1.2, 6: 1.5, 2: 1.5 };
  const FINISHES = [];
  for (let n = 1; n <= 20; n++) FINISHES.push({ label: 'D' + n, v: 2 * n, cost: GOOD[n] ?? 2 });
  FINISHES.push({ label: 'Bull', v: 50, cost: 3 });

  const BASE = FINISHES.map((f) => f.cost);
  let memo = {};

  function checkout(rem, maxDarts = 3) {
    const key = rem + ':' + maxDarts;
    if (key in memo) return memo[key];
    let best = null;
    const consider = (path, cost) => {
      if (!best || path.length < best.path.length || (path.length === best.path.length && cost < best.cost)) {
        best = { path, cost };
      }
    };
    for (const f of FINISHES) {
      if (f.v === rem) consider([f.label], f.cost);
    }
    if (!best && maxDarts >= 2) {
      for (const a of THROWS) for (const f of FINISHES) {
        if (a.v + f.v === rem) consider([a.label, f.label], a.cost + f.cost);
      }
    }
    if (!best && maxDarts >= 3) {
      for (const a of THROWS) for (const b of THROWS) {
        if (b.v > a.v) continue; // evita duplicados, el más gordo primero
        for (const f of FINISHES) {
          if (a.v + b.v + f.v === rem) consider([a.label, b.label, f.label], a.cost + b.cost + f.cost);
        }
      }
    }
    memo[key] = best ? best.path : null;
    return memo[key];
  }

  window.Checkout = {
    // Ajusta qué dobles se prefieren según tu porcentaje real ({D16: 0.3, …}):
    // 10 puntos por encima de tu media restan 1 al coste del doble (máx. ±1.5).
    personal(rates) {
      const vals = Object.values(rates), mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      FINISHES.forEach((f, i) => {
        const r = rates[f.label];
        f.cost = BASE[i] + (r == null ? 0 : Math.max(-1.5, Math.min(1.5, (mean - r) * 10)));
      });
      memo = {};
    },
    suggest: (rem, darts = 3) => (rem >= 2 && rem <= 170 ? checkout(rem, darts) : null),
    // Mínimo de dardos para cerrar exactamente `score` (null si imposible).
    minDarts: (score) => {
      for (let d = 1; d <= 3; d++) if (score <= 170 && checkout(score, d)) return d;
      return null;
    },
  };
})();
