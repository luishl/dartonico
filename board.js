// Diana táctil: geometría real de una diana de competición (medidas en mm,
// normalizadas al radio exterior del doble = 1) y dibujo en SVG.
(function () {
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const MM = 170; // radio exterior del doble
  const R = { bull: 6.35 / MM, outer: 15.9 / MM, tIn: 99 / MM, tOut: 107 / MM, dIn: 162 / MM, dOut: 1 };
  const rad = (deg) => (deg * Math.PI) / 180;

  // Qué hay en el punto (x, y). y crece hacia abajo; el 20 está arriba.
  function hitAt(x, y) {
    const r = Math.hypot(x, y);
    if (r > R.dOut) return { n: 0, ring: 'O', v: 0, label: 'Fuera' };
    if (r <= R.bull) return { n: 25, ring: 'D', v: 50, label: 'Bull' };
    if (r <= R.outer) return { n: 25, ring: 'S', v: 25, label: '25' };
    const a = ((Math.atan2(x, -y) * 180) / Math.PI + 369) % 360;
    const n = ORDER[Math.floor(a / 18)];
    const ring = r >= R.tIn && r <= R.tOut ? 'T' : r >= R.dIn ? 'D' : 'S';
    return { n, ring, v: n * { S: 1, D: 2, T: 3 }[ring], label: (ring === 'S' ? '' : ring) + n };
  }

  // Punto en el centro del número n a la distancia r del centro.
  function point(n, r) {
    if (n === 25) return [0, 0];
    const a = rad(ORDER.indexOf(n) * 18);
    return [r * Math.sin(a), -r * Math.cos(a)];
  }

  function wedge(r1, r2, a1, a2) {
    const p = (r, a) => `${(r * Math.sin(a)).toFixed(4)} ${(-r * Math.cos(a)).toFixed(4)}`;
    return `M${p(r1, a1)}L${p(r2, a1)}A${r2} ${r2} 0 0 1 ${p(r2, a2)}L${p(r1, a2)}A${r1} ${r1} 0 0 0 ${p(r1, a1)}Z`;
  }

  let base = null;
  function boardBase() {
    if (base) return base;
    let g = '<circle r="1.25" fill="#0b0b0b"/>';
    let t = '';
    ORDER.forEach((n, i) => {
      const a1 = rad(i * 18 - 9), a2 = rad(i * 18 + 9);
      const dark = i % 2 === 0;
      const single = dark ? '#161616' : '#e9dcc0', color = dark ? '#d91f11' : '#2f8a4c';
      g += `<path d="${wedge(R.outer, R.tIn, a1, a2)}" fill="${single}"/><path d="${wedge(R.tIn, R.tOut, a1, a2)}" fill="${color}"/>`;
      g += `<path d="${wedge(R.tOut, R.dIn, a1, a2)}" fill="${single}"/><path d="${wedge(R.dIn, R.dOut, a1, a2)}" fill="${color}"/>`;
      const [tx, ty] = point(n, 1.12);
      t += `<text x="${tx.toFixed(3)}" y="${ty.toFixed(3)}">${n}</text>`;
    });
    g += `<circle r="${R.outer}" fill="#2f8a4c"/><circle r="${R.bull}" fill="#d91f11"/>`;
    base = `<g stroke="#a7adb4" stroke-width=".004">${g}</g><g class="nums" font-size=".11" fill="#fff" text-anchor="middle" dominant-baseline="central">${t}</g>`;
    return base;
  }

  // view = [cx, cy, medio ancho]. darts: dardos de la tirada (numerados);
  // heat: nube de puntos; cross: {x, y, r} centro del grupo y dispersión.
  function svg(view, { darts = [], heat = [], cross = null, tap = false, square = false } = {}) {
    const [cx, cy, half] = view, hh = tap || square ? half : half * 0.8; // la táctil es cuadrada
    const vb = `${(cx - half).toFixed(3)} ${(cy - hh).toFixed(3)} ${(half * 2).toFixed(3)} ${(hh * 2).toFixed(3)}`;
    const s = half / 0.45; // tamaño de las marcas proporcional al zoom
    const heatDots = heat.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${(0.013 * s).toFixed(4)}" fill="#ffd54a" fill-opacity=".5"/>`).join('');
    const c = cross
      ? `<circle cx="${cross.x}" cy="${cross.y}" r="${cross.r}" fill="none" stroke="#00e5ff" stroke-width="${0.008 * s}" stroke-dasharray="${0.02 * s} ${0.015 * s}"/>
         <path d="M${cross.x - 0.035 * s} ${cross.y}H${cross.x + 0.035 * s}M${cross.x} ${cross.y - 0.035 * s}V${cross.y + 0.035 * s}" stroke="#00e5ff" stroke-width="${0.012 * s}"/>`
      : '';
    const dartDots = darts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${0.028 * s}" fill="#fff" stroke="#000" stroke-width="${0.007 * s}"/>
      <text x="${x}" y="${y}" font-size="${0.036 * s}" text-anchor="middle" dominant-baseline="central" fill="#000">${i + 1}</text>`).join('');
    const mark = tap ? `<circle id="tapmark" r="${0.03 * s}" fill="rgba(255,255,255,.25)" stroke="#fff" stroke-width="${0.009 * s}" visibility="hidden"/>` : '';
    return `<svg class="board${tap ? ' tap' : square ? ' sq' : ''}" ${tap ? 'data-tap="1"' : ''} viewBox="${vb}" preserveAspectRatio="xMidYMid slice">${boardBase()}${heatDots}${c}${dartDots}${mark}</svg>`;
  }

  window.Board = { hitAt, point, svg, R, MM };
})();
