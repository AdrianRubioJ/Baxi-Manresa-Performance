/* Graficos del informe de partido. SVG propio, una escala por grafico.
   El gantt de rotaciones es el grafico central: la identidad la lleva la
   fila (el dorsal), no el color, asi que basta un unico tono de serie. */
(function () {
  "use strict";
  const D = window.PARTIDO;
  const NS = "http://www.w3.org/2000/svg";
  const CS = D.equipo.cuarto_s;           // duracion del cuarto en segundos
  const TOT = CS * 4;

  const fmt = (n, d) => n.toLocaleString("es-ES", {
    minimumFractionDigits: d ?? 0, maximumFractionDigits: d ?? 0 });
  const mmss = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  /** Segundos absolutos -> "C3 6:54" (reloj del cuarto, descendente). */
  const reloj = a => {
    const c = Math.min(4, Math.floor(a / CS) + 1), r = CS - (a - (c - 1) * CS);
    return `C${c} ${Math.floor(r / 60)}:${String(Math.round(r % 60)).padStart(2, "0")}`;
  };
  /** "6:54" del cuarto c -> segundos absolutos. */
  const abs = (c, t) => {
    const [m, s] = t.split(":").map(Number);
    return (c - 1) * CS + (CS - (m * 60 + s));
  };

  function el(t, a) {
    const n = document.createElementNS(NS, t);
    for (const k in (a || {})) n.setAttribute(k, a[k]);
    return n;
  }
  function ticks(max, count) {
    const raw = (max || 1) / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    let best = null;
    for (const mult of [1, 2, 2.5, 5, 10]) {
      for (const m of [mag / 10, mag, mag * 10]) {
        const step = mult * m, top = Math.ceil(max / step) * step;
        const n = Math.round(top / step);
        if (n < 2 || n > count + 2) continue;
        const score = (top - max) / max + Math.abs(n - count) * 0.02;
        if (!best || score < best.score) best = { step, top, score };
      }
    }
    const step = best ? best.step : mag, top = best ? best.top : Math.ceil(max / step) * step;
    const out = [];
    for (let v = 0; v <= top + step * 0.001; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }
  function mkTip(host) {
    const t = document.createElement("div");
    t.className = "tip"; host.appendChild(t);
    return {
      show(x, y, html) { t.innerHTML = html; t.style.left = x + "px"; t.style.top = (y - 10) + "px";
        t.classList.add("on"); },
      hide() { t.classList.remove("on"); }
    };
  }
  const row = (k, v, sub) =>
    `<div class="r${sub ? " sub" : ""}"><span>${k}</span><span>${v}</span></div>`;

  /* =================================================================== */
  /* Gantt de rotaciones                                                 */
  /* =================================================================== */
  function gantt(host) {
    const J = D.jugadores;                       // ya viene ordenado por minutos
    const rowH = 30, w = 980, m = { t: 46, r: 16, b: 34, l: 54 };
    const h = m.t + J.length * rowH + m.b, iw = w - m.l - m.r;
    const x = s => m.l + (s / TOT) * iw;
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img",
      "aria-label": "Línea de tiempo de rotaciones: cada barra es un turno en pista" });

    // Bandas alternas de cuarto + separadores
    for (let c = 0; c < 4; c++) {
      if (c % 2 === 1) svg.appendChild(el("rect", { x: x(c * CS), y: m.t - 8,
        width: iw / 4, height: J.length * rowH + 10, fill: "var(--surface-2)" }));
      const lb = el("text", { class: "tk", x: x(c * CS + CS / 2), y: m.t - 16,
        "text-anchor": "middle", "font-weight": "600" });
      lb.textContent = `${c + 1}º cuarto`; svg.appendChild(lb);
      if (c > 0) svg.appendChild(el("line", { x1: x(c * CS), x2: x(c * CS), y1: m.t - 10,
        y2: m.t + J.length * rowH + 4, stroke: "var(--axis)", "stroke-width": 1 }));
    }
    // Descanso largo marcado
    svg.appendChild(el("line", { x1: x(2 * CS), x2: x(2 * CS), y1: m.t - 10,
      y2: m.t + J.length * rowH + 4, stroke: "var(--ink-3)", "stroke-width": 2 }));
    const dl = el("text", { class: "tk", x: x(2 * CS), y: m.t - 32, "text-anchor": "middle",
      fill: "var(--ink-2)", "font-weight": "600" });
    dl.textContent = "descanso"; svg.appendChild(dl);

    // Eje de minutos jugados
    for (let min = 0; min <= TOT / 60; min += 5) {
      const s = min * 60;
      if (min % (CS / 60) !== 0) svg.appendChild(el("line", { class: "gl", x1: x(s), x2: x(s),
        y1: m.t - 4, y2: m.t + J.length * rowH }));
      const t = el("text", { class: "tk", x: x(s), y: m.t + J.length * rowH + 18,
        "text-anchor": min === 0 ? "start" : min === TOT / 60 ? "end" : "middle" });
      t.textContent = min + "'"; svg.appendChild(t);
    }

    const tip = mkTip(host);
    J.forEach((p, i) => {
      const cy = m.t + i * rowH + rowH / 2;
      // Carril de fondo
      svg.appendChild(el("rect", { x: m.l, y: cy - 9, width: iw, height: 18, rx: 3,
        fill: "var(--surface-3)", "fill-opacity": ".55" }));
      const nm = el("text", { class: "tk", x: m.l - 10, y: cy + 4, "text-anchor": "end",
        fill: "var(--ink)", "font-weight": "600", "font-size": "12" });
      nm.textContent = "#" + p.jugador; svg.appendChild(nm);

      p.detalle_turnos.forEach(t => {
        const bx = x(t.ini), bw = Math.max(3, x(t.fin) - x(t.ini));
        const largo = t.dur >= 480;
        const g = el("g", { class: "bar", tabindex: "0" });
        g.appendChild(el("rect", { x: bx, y: cy - 9, width: bw, height: 18, rx: 4,
          fill: "var(--s1)", stroke: "var(--surface)", "stroke-width": 2 }));
        // Un turno largo lleva ademas un subrayado: el ancho ya codifica la
        // duracion, la marca solo senala que cruza el umbral de 8 minutos.
        // Va DENTRO del borde inferior de la barra: a media altura entre
        // filas se leeria como si fuese del jugador de abajo.
        if (largo) g.appendChild(el("rect", { x: bx + 3, y: cy + 4, width: bw - 6,
          height: 3, rx: 1.5, fill: "var(--warn)" }));
        if (bw > 46) {
          const l = el("text", { x: bx + bw / 2, y: cy + 4, "text-anchor": "middle",
            fill: "#fff", "font-size": "11", "font-weight": "600",
            "font-family": '"IBM Plex Mono", monospace' });
          l.textContent = mmss(t.dur); g.appendChild(l);
        }
        const html = `<div class="t">#${p.jugador} · turno de ${mmss(t.dur)}</div>` +
          row("Entra", reloj(t.ini)) + row("Sale", reloj(t.fin - 1)) +
          (t.puente ? row("Cruza el descanso corto", "sí", true) : "") +
          (largo ? row("Turno largo", "≥ 8 min", true) : "") +
          row("Total del jugador", mmss(p.segundos), true);
        const on = () => tip.show((bx + bw / 2) / w * host.clientWidth,
          cy / h * host.clientWidth * (h / w), html);
        g.addEventListener("pointerenter", on); g.addEventListener("focus", on);
        g.addEventListener("pointerleave", tip.hide); g.addEventListener("blur", tip.hide);
        svg.appendChild(g);
      });

      // Marcadores de evento sobre la fila del jugador afectado
      D.eventos_clave.filter(e => e.jugador === p.jugador).forEach(e => {
        const ex = x(abs(e.c, e.t));
        const col = e.tipo === "lesion" ? "var(--crit)" : "var(--warn)";
        svg.appendChild(el("line", { x1: ex, x2: ex, y1: cy - 13, y2: cy + 13,
          stroke: col, "stroke-width": 2.5 }));
        svg.appendChild(el("circle", { cx: ex, cy: cy - 15, r: 4.5, fill: col,
          stroke: "var(--surface)", "stroke-width": 1.5 }));
      });
    });

    // Timeouts: marcas discretas en la cabecera
    D.timeouts.forEach(t => {
      const tx = x(abs(t.c, t.t));
      svg.appendChild(el("path", { d: `M${tx} ${m.t - 10} l4 -6 l-8 0 z`,
        fill: t.quien === "nuestro" ? "var(--ink-2)" : "var(--ink-3)" }));
    });

    const inner = document.createElement("div");
    inner.className = "chart-in"; inner.appendChild(svg);
    host.insertBefore(inner, host.firstChild);
  }

  /* =================================================================== */
  /* Barras horizontales conmutables (minutos / turno maximo / descanso) */
  /* =================================================================== */
  const MET = {
    segundos:  { lab: "Minutos jugados", t: "tiempo" },
    turno_max: { lab: "Turno continuo más largo", t: "tiempo" },
    descanso_medio: { lab: "Descanso medio entre turnos", t: "tiempo" },
    carga_ua:  { lab: "Carga del partido", t: "ua" }
  };
  function barras(host, clave) {
    const M = MET[clave];
    const J = D.jugadores.slice().sort((a, b) => b[clave] - a[clave]);
    const rowH = 26, w = 940, m = { t: 26, r: 76, b: 12, l: 56 };
    const h = m.t + J.length * rowH + m.b, iw = w - m.l - m.r;
    const esT = M.t === "tiempo";
    const max = Math.max(...J.map(p => p[clave]));
    const tk = esT ? [0, 300, 600, 900, 1200, 1500, 1800, 2100, 2400].filter((v, i, a) =>
        v <= Math.ceil(max / 300) * 300) : ticks(max, 4);
    const top = tk[tk.length - 1];
    const x = v => m.l + (v / top) * iw;
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": M.lab + " por jugador" });

    tk.forEach(v => {
      svg.appendChild(el("line", { class: "gl", x1: x(v), x2: x(v), y1: m.t - 6,
        y2: m.t + J.length * rowH }));
      const t = el("text", { class: "tk", x: x(v), y: m.t - 12, "text-anchor": "middle" });
      t.textContent = esT ? mmss(v) : fmt(v); svg.appendChild(t);
    });

    const tip = mkTip(host);
    J.forEach((p, i) => {
      const cy = m.t + i * rowH + rowH / 2;
      const g = el("g", { class: "bar", tabindex: "0" });
      g.appendChild(el("rect", { x: m.l, y: cy - 8, width: Math.max(2, x(p[clave]) - m.l),
        height: 16, rx: 4, fill: "var(--s1)", stroke: "var(--surface)", "stroke-width": 2 }));
      const nm = el("text", { class: "tk", x: m.l - 10, y: cy + 4, "text-anchor": "end",
        fill: "var(--ink)", "font-weight": "600" });
      nm.textContent = "#" + p.jugador; svg.appendChild(nm);
      const vl = el("text", { class: "vl", x: x(p[clave]) + 8, y: cy + 4 });
      vl.textContent = esT ? mmss(p[clave]) : fmt(p[clave]) + " UA";
      g.appendChild(vl);
      const html = `<div class="t">#${p.jugador}</div>` +
        row("Minutos", mmss(p.segundos) + ` (${fmt(p.pct_partido, 1)} %)`) +
        row("Turnos", p.turnos) +
        row("Turno más largo", mmss(p.turno_max)) +
        row("Turno medio", mmss(p.turno_medio)) +
        row("Descanso medio", mmss(p.descanso_medio)) +
        row("Carga", fmt(p.carga_ua) + " UA", true);
      const on = () => tip.show(Math.min(x(p[clave]), w - 130) / w * host.clientWidth,
        cy / h * host.clientWidth * (h / w), html);
      g.addEventListener("pointerenter", on); g.addEventListener("focus", on);
      g.addEventListener("pointerleave", tip.hide); g.addEventListener("blur", tip.hide);
      svg.appendChild(g);
    });
    svg.appendChild(el("line", { class: "ax", x1: m.l, x2: m.l, y1: m.t - 6,
      y2: m.t + J.length * rowH }));
    const old = host.querySelector(".chart-in");
    if (old) old.remove();
    const inner = document.createElement("div");
    inner.className = "chart-in"; inner.appendChild(svg);
    host.insertBefore(inner, host.firstChild);
  }

  /* =================================================================== */
  /* Reparto 1a / 2a parte — dos series, barras agrupadas                */
  /* =================================================================== */
  function partes(host) {
    const J = D.jugadores.slice().sort((a, b) => b.primera_parte - a.primera_parte);
    const rowH = 34, w = 940, m = { t: 26, r: 70, b: 12, l: 56 };
    const h = m.t + J.length * rowH + m.b, iw = w - m.l - m.r;
    const top = CS * 2;                       // una parte completa
    const x = v => m.l + (v / top) * iw;
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img",
      "aria-label": "Minutos de cada jugador en la primera y la segunda parte" });

    for (let v = 0; v <= top; v += 300) {
      svg.appendChild(el("line", { class: "gl", x1: x(v), x2: x(v), y1: m.t - 6,
        y2: m.t + J.length * rowH }));
      const t = el("text", { class: "tk", x: x(v), y: m.t - 12, "text-anchor": "middle" });
      t.textContent = mmss(v); svg.appendChild(t);
    }
    const tip = mkTip(host);
    J.forEach((p, i) => {
      const cy = m.t + i * rowH + rowH / 2;
      const nm = el("text", { class: "tk", x: m.l - 10, y: cy + 4, "text-anchor": "end",
        fill: "var(--ink)", "font-weight": "600" });
      nm.textContent = "#" + p.jugador; svg.appendChild(nm);
      [["primera_parte", "var(--s1)", -9], ["segunda_parte", "var(--s2)", 1]].forEach(([k, col, dy]) => {
        const g = el("g", { class: "bar", tabindex: "0" });
        g.appendChild(el("rect", { x: m.l, y: cy + dy, width: Math.max(2, x(p[k]) - m.l),
          height: 8, rx: 3, fill: col, stroke: "var(--surface)", "stroke-width": 1.5 }));
        const html = `<div class="t">#${p.jugador}</div>` +
          row("1ª parte", mmss(p.primera_parte) + ` (${fmt(100 * p.primera_parte / top, 0)} %)`) +
          row("2ª parte", mmss(p.segunda_parte) + ` (${fmt(100 * p.segunda_parte / top, 0)} %)`) +
          row("Total", mmss(p.segundos), true);
        const on = () => tip.show(Math.min(x(p[k]), w - 130) / w * host.clientWidth,
          (cy + dy) / h * host.clientWidth * (h / w), html);
        g.addEventListener("pointerenter", on); g.addEventListener("focus", on);
        g.addEventListener("pointerleave", tip.hide); g.addEventListener("blur", tip.hide);
        svg.appendChild(g);
      });
      const vl = el("text", { class: "vl", x: Math.max(x(p.primera_parte), x(p.segunda_parte)) + 8,
        y: cy + 4 });
      vl.textContent = mmss(p.segundos); svg.appendChild(vl);
    });
    svg.appendChild(el("line", { class: "ax", x1: m.l, x2: m.l, y1: m.t - 6,
      y2: m.t + J.length * rowH }));
    const inner = document.createElement("div");
    inner.className = "chart-in"; inner.appendChild(svg);
    host.insertBefore(inner, host.firstChild);
  }

  window.VIZ = { gantt, barras, partes, fmt, mmss, reloj };
})();
