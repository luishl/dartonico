// Rival CPU para X01: simula cada dardo sobre la geometría real de la diana.
// Apunta como un jugador (T20 para puntuar, la ruta de cierre al final, prepara
// con sencillos) y cada dardo cae con un error gaussiano: con más error, falla
// el triple hacia el 1 o el 5, se sale del doble, hace bust… igual que una persona.
(function () {
  const B = window.Board, C = window.Checkout;
  // Error (desviación típica en mm, en cada eje) para cada media objetivo.
  // Calibrado simulando miles de legs de 501 con double out (ver README).
  const SIGMA = { 30: 26.8, 35: 22.4, 40: 19.9, 45: 17.8, 50: 16, 55: 14.4, 60: 13.1, 65: 11.9, 70: 10.8, 80: 9.2, 90: 7.8 };
  const LEVELS = Object.keys(SIGMA).map(Number);

  const gauss = () => {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  // Punto al que se apunta para cada etiqueta: T20, D16, 7 (sencillo grande), 25, Bull.
  function aimAt(label) {
    const R = B.R;
    if (label === 'Bull' || label === '25') return [0, 0];
    const ring = /^[TD]/.test(label) ? label[0] : 'S';
    const n = Number(ring === 'S' ? label : label.slice(1));
    const r = ring === 'T' ? (R.tIn + R.tOut) / 2 : ring === 'D' ? (R.dIn + R.dOut) / 2 : (R.tOut + R.dIn) / 2;
    return B.point(n, r);
  }

  // Sin ruta de cierre con los dardos que quedan: deja el mejor resto posible
  // (un doble bueno mejor que uno malo, nunca 1 ni bust).
  const NICE = { 32: 0, 40: 0, 16: 0.2, 36: 0.4, 24: 0.4, 20: 0.5, 8: 0.6, 12: 0.7, 28: 0.8, 18: 0.9, 4: 1 };
  function setupAim(rem, dartsLeft) {
    if (rem > 100 || (dartsLeft >= 2 && rem > 62)) return 'T20';
    let best = null;
    const cands = [];
    for (let n = 1; n <= 20; n++) cands.push([String(n), n, 0], ['T' + n, 3 * n, 0.6]);
    cands.push(['25', 25, 0.5]);
    for (const [label, v, risk] of cands) {
      const r = rem - v;
      if (r < 2) continue;
      const left = C.minDarts(r);
      const cost = (left ?? 4) + (left === 1 ? (NICE[r] ?? 1.5) * 0.5 : 0) + risk;
      if (!best || cost < best.cost) best = { label, cost };
    }
    return best ? best.label : 'T20';
  }

  function pickAim(rem, dartsLeft, doubleOut) {
    if (!doubleOut) return rem >= 60 ? 'T20' : rem > 20 ? setupStraight(rem) : String(rem);
    if (rem <= 170) {
      const route = C.suggest(rem, dartsLeft);
      if (route) return route[0];
    }
    if (rem > 170) return rem - 60 >= 2 ? 'T20' : '20';
    return setupAim(rem, dartsLeft);
  }
  function setupStraight(rem) {
    for (let n = 20; n >= 1; n--) if (3 * n === rem || 2 * n === rem) return (3 * n === rem ? 'T' : 'D') + n;
    return rem > 25 ? 'T' + Math.min(20, Math.floor(rem / 3)) : '25';
  }

  // Una tirada completa. Devuelve los dardos ({label, v, x, y}) y el resultado.
  function visit(level, rem, doubleOut = true) {
    const sig = (SIGMA[level] ?? SIGMA[40]) / B.MM;
    const form = Math.exp(gauss() * 0.15); // hay tiradas mejores y peores
    const darts = [];
    let left = rem;
    for (let i = 0; i < 3; i++) {
      const aim = pickAim(left, 3 - i, doubleOut);
      const [ax, ay] = aimAt(aim);
      const x = ax + gauss() * sig * form, y = ay + gauss() * sig * form;
      const h = B.hitAt(x, y);
      darts.push({ aim, label: h.label, v: h.v, x, y });
      const after = left - h.v;
      if (after < 0 || (doubleOut && after === 1) || (after === 0 && doubleOut && h.ring !== 'D')) {
        return { darts, s: rem - left + h.v, bust: true, win: false, d: 3 };
      }
      left = after;
      if (left === 0) return { darts, s: rem, bust: false, win: true, d: i + 1 };
    }
    return { darts, s: rem - left, bust: false, win: false, d: 3 };
  }

  // Nivel sugerido: tu media en X01 redondeada al nivel más cercano.
  function suggest(avg) {
    if (avg == null) return 40;
    return LEVELS.reduce((a, b) => (Math.abs(b - avg) < Math.abs(a - avg) ? b : a));
  }

  window.Cpu = { visit, suggest, LEVELS, SIGMA, pickAim };
})();
