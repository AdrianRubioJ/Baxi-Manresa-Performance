/* Motor de graficos SVG. Una escala por grafico; nunca dos ejes Y.
   Cada grafico se dibuja en su propio viewBox con margen para las
   etiquetas exteriores, y el texto toma color de los tokens del tema. */
(function () {
  "use strict";
  const D = window.CARGA;
  const NS = "http://www.w3.org/2000/svg";
  const fmt = (n, d) => n.toLocaleString("es-ES", {
    minimumFractionDigits: d ?? 0, maximumFractionDigits: d ?? 0 });

  function el(t, a) {
    const n = document.createElementNS(NS, t);
    for (const k in (a || {})) n.setAttribute(k, a[k]);
    return n;
  }
  /** Ticks "redondos" que CUBREN [0,max]: el ultimo tick es siempre >= max,
      de modo que ninguna marca se sale de la escala ni su etiqueta del
      viewBox. Entre los pasos candidatos se elige el que deja menos hueco
      por encima del maximo sin pasarse del numero de intervalos pedido. */
  function ticks(max, count) {
    const raw = (max || 1) / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    let best = null;
    for (const mult of [1, 2, 2.5, 5, 10]) {
      for (const m of [mag / 10, mag, mag * 10]) {
        const step = mult * m;
        const top = Math.ceil(max / step) * step;
        const n = Math.round(top / step);
        if (n < 2 || n > count + 2) continue;
        // Menos hueco sobrante gana; a igualdad, el reparto mas cercano a count.
        const score = (top - max) / max + Math.abs(n - count) * 0.02;
        if (!best || score < best.score) best = { step, top, score };
      }
    }
    const step = best ? best.step : mag;
    const top = best ? best.top : Math.ceil(max / step) * step;
    const out = [];
    for (let v = 0; v <= top + step * 0.001; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }

  /* ---- Tooltip compartido por grafico ------------------------------- */
  function mkTip(host) {
    const t = document.createElement("div");
    t.className = "tip";
    host.appendChild(t);
    return {
      show(x, y, html) { t.innerHTML = html; t.style.left = x + "px";
        t.style.top = (y - 10) + "px"; t.classList.add("on"); },
      hide() { t.classList.remove("on"); }
    };
  }
  const row = (k, v, sub) =>
    `<div class="r${sub ? " sub" : ""}"><span>${k}</span><span>${v}</span></div>`;

  /* =================================================================== */
  /* 1. Carga semanal (barras) — UA por jugador y semana                 */
  /* =================================================================== */
  function cargaSemanal(host) {
    const w = 900, h = 260, m = { t: 22, r: 14, b: 44, l: 54 };
    const iw = w - m.l - m.r, ih = h - m.t - m.b;
    const S = D.semanas, max = Math.max(...S.map(s => s.carga));
    const tk = ticks(max, 4), top = tk[tk.length - 1];
    const y = v => m.t + ih - (v / top) * ih;
    const bw = Math.min(58, iw / S.length - 14);
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img",
      "aria-label": "Carga semanal media por jugador, en unidades arbitrarias" });

    tk.forEach(v => {
      svg.appendChild(el("line", { class: "gl", x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v) }));
      const tx = el("text", { class: "tk", x: m.l - 9, y: y(v) + 4, "text-anchor": "end" });
      tx.textContent = fmt(v); svg.appendChild(tx);
    });
    const ylab = el("text", { class: "tk", x: m.l - 9, y: m.t - 9, "text-anchor": "end" });
    ylab.textContent = "UA"; svg.appendChild(ylab);

    const tip = mkTip(host);
    S.forEach((s, i) => {
      const cx = m.l + (i + 0.5) * (iw / S.length);
      const g = el("g", { class: "bar", tabindex: "0" });
      const bh = Math.max(2, ih - (y(s.carga) - m.t));
      g.appendChild(el("rect", { x: cx - bw / 2, y: y(s.carga), width: bw, height: bh,
        rx: 4, fill: "var(--s1)", "fill-opacity": s.parcial ? .45 : 1,
        stroke: "var(--surface)", "stroke-width": 2 }));
      const vl = el("text", { class: "vl", x: cx, y: y(s.carga) - 7, "text-anchor": "middle" });
      vl.textContent = fmt(s.carga); g.appendChild(vl);
      const xl = el("text", { class: "tk", x: cx, y: m.t + ih + 17, "text-anchor": "middle" });
      xl.textContent = s.et; g.appendChild(xl);
      if (s.parcial) {
        const p = el("text", { class: "tk", x: cx, y: m.t + ih + 32, "text-anchor": "middle" });
        p.textContent = "parcial"; p.setAttribute("font-size", "9.5"); g.appendChild(p);
      }
      const html = `<div class="t">Semana del ${s.et}</div>` +
        row("Carga", fmt(s.carga) + " UA") +
        row("Δ semana", s.delta == null ? "—" : (s.delta > 0 ? "+" : "") + s.delta + " %") +
        row("Días activos", fmt(s.dias, 1)) +
        row("Monotonía", fmt(s.mono, 2)) +
        row("Strain", fmt(s.strain) + " UA") +
        row("Jugadores", s.activos + " / 16", true) +
        row("CV entre jugadores", fmt(s.cv, 1) + " %", true) +
        (s.parcial ? row("Semana incompleta", s.k === "2026-06-08" ? "1 día" : "6 días", true) : "");
      const on = () => { host.querySelector(".chart-in").classList.add("dim");
        g.classList.add("on"); tip.show(cx / w * host.clientWidth,
          y(s.carga) / h * host.clientWidth * (h / w), html); };
      const off = () => { host.querySelector(".chart-in").classList.remove("dim");
        g.classList.remove("on"); tip.hide(); };
      g.addEventListener("pointerenter", on); g.addEventListener("focus", on);
      g.addEventListener("pointerleave", off); g.addEventListener("blur", off);
      svg.appendChild(g);
    });
    svg.appendChild(el("line", { class: "ax", x1: m.l, x2: m.l + iw,
      y1: m.t + ih, y2: m.t + ih }));
    const inner = document.createElement("div");
    inner.className = "chart-in"; inner.appendChild(svg);
    host.insertBefore(inner, host.firstChild);
  }

  /* =================================================================== */
  /* 2. Monotonia semanal (linea propia — nunca un segundo eje)          */
  /* =================================================================== */
  function monotonia(host) {
    const w = 900, h = 190, m = { t: 20, r: 14, b: 40, l: 54 };
    const iw = w - m.l - m.r, ih = h - m.t - m.b;
    const S = D.semanas, top = 3.5;
    const y = v => m.t + ih - (v / top) * ih;
    const x = i => m.l + (i + 0.5) * (iw / S.length);
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img",
      "aria-label": "Monotonía semanal media por jugador" });

    // Zona de alerta (monotonia >= 2,0)
    svg.appendChild(el("rect", { x: m.l, y: y(top), width: iw, height: y(2) - y(top),
      fill: "var(--crit)", "fill-opacity": ".07" }));
    svg.appendChild(el("line", { x1: m.l, x2: m.l + iw, y1: y(2), y2: y(2),
      stroke: "var(--crit)", "stroke-width": 1.5, "stroke-dasharray": "5 4",
      "stroke-opacity": ".7" }));
    const al = el("text", { class: "tk", x: m.l + iw - 3, y: y(2) - 10, "text-anchor": "end",
      fill: "var(--crit-ink)" });
    al.textContent = "umbral de alerta 2,0"; svg.appendChild(al);

    [0, 1, 2, 3].forEach(v => {
      svg.appendChild(el("line", { class: "gl", x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v) }));
      const t = el("text", { class: "tk", x: m.l - 9, y: y(v) + 4, "text-anchor": "end" });
      t.textContent = fmt(v, v === 0 ? 0 : 1); svg.appendChild(t);
    });

    const pts = S.map((s, i) => [x(i), y(s.mono)]);
    svg.appendChild(el("path", {
      d: "M" + pts.map(p => p.join(" ")).join(" L "), fill: "none",
      stroke: "var(--s2)", "stroke-width": 2, "stroke-linejoin": "round" }));

    const tip = mkTip(host);
    S.forEach((s, i) => {
      const g = el("g", { class: "bar", tabindex: "0" });
      g.appendChild(el("circle", { cx: x(i), cy: y(s.mono), r: 14, fill: "transparent" }));
      g.appendChild(el("circle", { cx: x(i), cy: y(s.mono), r: 5,
        fill: s.mono >= 2 ? "var(--crit)" : "var(--s2)",
        stroke: "var(--surface)", "stroke-width": 2 }));
      if (i === S.length - 1 || i === 1) {
        const l = el("text", { class: "vl", x: x(i), y: y(s.mono) - 13,
          "text-anchor": i === S.length - 1 ? "end" : "middle" });
        l.textContent = fmt(s.mono, 2); g.appendChild(l);
      }
      const xl = el("text", { class: "tk", x: x(i), y: m.t + ih + 17, "text-anchor": "middle" });
      xl.textContent = s.et; g.appendChild(xl);
      const html = `<div class="t">Semana del ${s.et}</div>` +
        row("Monotonía", fmt(s.mono, 2)) + row("Strain", fmt(s.strain) + " UA") +
        row("Carga", fmt(s.carga) + " UA", true) +
        row("Días activos", fmt(s.dias, 1), true);
      const on = () => tip.show(x(i) / w * host.clientWidth,
        y(s.mono) / h * host.clientWidth * (h / w), html);
      g.addEventListener("pointerenter", on); g.addEventListener("focus", on);
      g.addEventListener("pointerleave", tip.hide); g.addEventListener("blur", tip.hide);
      svg.appendChild(g);
    });
    svg.appendChild(el("line", { class: "ax", x1: m.l, x2: m.l + iw, y1: y(0), y2: y(0) }));
    const inner = document.createElement("div");
    inner.className = "chart-in"; inner.appendChild(svg);
    host.insertBefore(inner, host.firstChild);
  }

  /* =================================================================== */
  /* 3. ACWR diario — banda de referencia 0,80-1,30 + crosshair          */
  /* =================================================================== */
  function acwr(host) {
    const w = 900, h = 250, m = { t: 22, r: 16, b: 42, l: 46 };
    const iw = w - m.l - m.r, ih = h - m.t - m.b;
    const S = D.serie.filter(r => r.acwr != null);
    const top = 1.8, bot = 0.4;
    const y = v => m.t + ih - ((v - bot) / (top - bot)) * ih;
    const x = i => m.l + (S.length === 1 ? iw / 2 : (i / (S.length - 1)) * iw);
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img",
      "aria-label": "Serie diaria de ACWR acoplado y EWMA con banda de referencia" });

    svg.appendChild(el("rect", { x: m.l, y: y(1.3), width: iw, height: y(0.8) - y(1.3),
      fill: "var(--s1)", "fill-opacity": ".09" }));
    const bl = el("text", { class: "tk", x: m.l + 6, y: y(1.3) + 13, fill: "var(--ink-2)" });
    bl.textContent = "banda de referencia 0,80 – 1,30"; svg.appendChild(bl);

    [0.4, 0.8, 1.2, 1.6].forEach(v => {
      svg.appendChild(el("line", { class: "gl", x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v) }));
      const t = el("text", { class: "tk", x: m.l - 9, y: y(v) + 4, "text-anchor": "end" });
      t.textContent = fmt(v, 1); svg.appendChild(t);
    });

    const line = (key, color, dash) => {
      const pts = S.map((r, i) => [x(i), y(Math.max(bot, Math.min(top, r[key])))]);
      const p = el("path", { d: "M" + pts.map(q => q.join(" ")).join(" L "), fill: "none",
        stroke: color, "stroke-width": 2, "stroke-linejoin": "round" });
      if (dash) p.setAttribute("stroke-dasharray", dash);
      svg.appendChild(p);
      return pts;
    };
    const pA = line("acwr", "var(--s1)");
    line("acwr_ewma", "var(--s2)", "6 4");

    // Pico etiquetado
    let pi = 0; S.forEach((r, i) => { if (r.acwr > S[pi].acwr) pi = i; });
    svg.appendChild(el("circle", { cx: pA[pi][0], cy: pA[pi][1], r: 5, fill: "var(--s1)",
      stroke: "var(--surface)", "stroke-width": 2 }));
    const pl = el("text", { class: "vl", x: pA[pi][0], y: pA[pi][1] - 12, "text-anchor": "middle" });
    pl.textContent = "pico " + fmt(S[pi].acwr, 2); svg.appendChild(pl);

    // Eje X: primer, medio y ultimo dia
    [0, Math.floor(S.length / 2), S.length - 1].forEach((i, k) => {
      const t = el("text", { class: "tk", x: x(i), y: m.t + ih + 17,
        "text-anchor": k === 0 ? "start" : k === 2 ? "end" : "middle" });
      const d = new Date(S[i].fecha + "T00:00:00");
      t.textContent = d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
      svg.appendChild(t);
    });
    svg.appendChild(el("line", { class: "ax", x1: m.l, x2: m.l + iw, y1: y(bot), y2: y(bot) }));

    const cross = el("line", { x1: 0, x2: 0, y1: m.t, y2: m.t + ih, stroke: "var(--axis)",
      "stroke-width": 1, opacity: "0" });
    svg.appendChild(cross);
    const dot = el("circle", { r: 4.5, fill: "var(--s1)", stroke: "var(--surface)",
      "stroke-width": 2, opacity: "0" });
    svg.appendChild(dot);

    const tip = mkTip(host);
    const hit = el("rect", { x: m.l, y: m.t, width: iw, height: ih, fill: "transparent",
      style: "cursor:crosshair" });
    hit.addEventListener("pointermove", ev => {
      const bb = svg.getBoundingClientRect();
      const px = (ev.clientX - bb.left) / bb.width * w;
      let i = Math.round((px - m.l) / iw * (S.length - 1));
      i = Math.max(0, Math.min(S.length - 1, i));
      const r = S[i];
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i));
      cross.setAttribute("opacity", "1");
      dot.setAttribute("cx", x(i)); dot.setAttribute("cy", pA[i][1]);
      dot.setAttribute("opacity", "1");
      const d = new Date(r.fecha + "T00:00:00");
      tip.show(x(i) / w * bb.width, pA[i][1] / h * bb.height,
        `<div class="t">${d.toLocaleDateString("es-ES", { day: "numeric", month: "long" })}</div>` +
        row("ACWR acoplado", fmt(r.acwr, 2)) + row("ACWR EWMA", fmt(r.acwr_ewma, 2)) +
        row("Carga del día", fmt(r.ua) + " UA", true));
    });
    hit.addEventListener("pointerleave", () => {
      cross.setAttribute("opacity", "0"); dot.setAttribute("opacity", "0"); tip.hide();
    });
    svg.appendChild(hit);
    const inner = document.createElement("div");
    inner.className = "chart-in"; inner.appendChild(svg);
    host.insertBefore(inner, host.firstChild);
  }

  /* =================================================================== */
  /* 4. Composicion: barra apilada por tipo (etiquetas directas)         */
  /* =================================================================== */
  function composicion(host, modo) {
    const w = 900, h = 132, m = { t: 30, r: 10, b: 44, l: 10 };
    const iw = w - m.l - m.r;
    const T = ["Pista", "Gimnasio", "Partido", "Individual"];
    const C = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)"];
    const P = D.exposicion.por_tipo;
    const key = modo === "horas" ? "pct_horas" : "pct_ua";
    const abs = modo === "horas" ? "horas" : "ua";
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img",
      "aria-label": "Reparto de la carga por tipo de sesión" });
    const tip = mkTip(host);
    let cx = m.l;
    T.forEach((t, i) => {
      const pct = P[t][key], bw = (pct / 100) * iw;
      const g = el("g", { class: "bar", tabindex: "0" });
      g.appendChild(el("rect", { x: cx, y: m.t, width: Math.max(1, bw - 2), height: 42,
        rx: 4, fill: C[i], stroke: "var(--surface)", "stroke-width": 2 }));
      // Etiqueta directa: dentro si cabe, encima si no (alivio del WARN de contraste)
      const mid = cx + bw / 2;
      if (bw > 108) {
        const a = el("text", { x: mid, y: m.t + 20, "text-anchor": "middle",
          fill: "#fff", "font-size": "12.5", "font-weight": "700",
          "font-family": "Archivo, sans-serif" });
        a.textContent = fmt(pct, 1) + " %"; g.appendChild(a);
        const b = el("text", { x: mid, y: m.t + 34, "text-anchor": "middle",
          fill: "#fff", "font-size": "10.5", "fill-opacity": ".9",
          "font-family": '"IBM Plex Mono", monospace' });
        b.textContent = t; g.appendChild(b);
      } else {
        const a = el("text", { class: "vl", x: mid, y: m.t - 9, "text-anchor": "middle" });
        a.textContent = t + " " + fmt(pct, 1) + " %"; g.appendChild(a);
        g.appendChild(el("line", { x1: mid, x2: mid, y1: m.t - 6, y2: m.t + 2,
          stroke: "var(--axis)", "stroke-width": 1 }));
      }
      const html = `<div class="t">${t}</div>` +
        row("Carga", fmt(P[t].ua) + " UA (" + fmt(P[t].pct_ua, 1) + " %)") +
        row("Exposición", fmt(P[t].horas, 1) + " h (" + fmt(P[t].pct_horas, 1) + " %)") +
        row("Exposiciones", fmt(P[t].exposiciones), true) +
        row("UA por sesión", fmt(P[t].ua / P[t].exposiciones), true);
      const on = () => tip.show(mid / w * host.clientWidth,
        (m.t) / h * host.clientWidth * (h / w), html);
      g.addEventListener("pointerenter", on); g.addEventListener("focus", on);
      g.addEventListener("pointerleave", tip.hide); g.addEventListener("blur", tip.hide);
      svg.appendChild(g);
      cx += bw;
    });
    const cap = el("text", { class: "tk", x: m.l, y: h - 14 });
    cap.textContent = modo === "horas"
      ? fmt(D.exposicion.total_horas_atleta, 1) + " horas-atleta en total"
      : fmt(D.exposicion.total_ua) + " UA en total";
    svg.appendChild(cap);
    const old = host.querySelector(".chart-in");
    if (old) old.remove();
    const inner = document.createElement("div");
    inner.className = "chart-in"; inner.appendChild(svg);
    host.insertBefore(inner, host.firstChild);
  }

  /* =================================================================== */
  /* 5. Perfil individual: barras horizontales, metrica conmutable       */
  /* =================================================================== */
  const METRICAS = {
    uasem:   { lab: "Carga semanal", u: " UA", dec: 0, ref: null },
    disp:    { lab: "Disponibilidad", u: " %", dec: 1, ref: null },
    acwrmax: { lab: "Pico de ACWR", u: "", dec: 2, ref: 1.3 },
    uakg:    { lab: "Carga por kg", u: " UA/kg", dec: 1, ref: null },
    mono:    { lab: "Monotonía", u: "", dec: 2, ref: 2.0 }
  };
  const POSC = { Guard: "var(--s1)", Wing: "var(--s2)", Big: "var(--s3)" };

  function perfil(host, metrica) {
    const M = METRICAS[metrica];
    const J = D.jugadores.slice().sort((a, b) => b[metrica] - a[metrica]);
    const rowH = 25, w = 900, m = { t: 26, r: 62, b: 12, l: 132 };
    const h = m.t + J.length * rowH + m.b, iw = w - m.l - m.r;
    const max = Math.max(...J.map(p => p[metrica]), M.ref || 0);
    const tk = ticks(max, 4), top = tk[tk.length - 1];
    const x = v => m.l + (v / top) * iw;
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img",
      "aria-label": M.lab + " por jugador" });

    tk.forEach(v => {
      svg.appendChild(el("line", { class: "gl", x1: x(v), x2: x(v), y1: m.t - 6,
        y2: m.t + J.length * rowH }));
      const t = el("text", { class: "tk", x: x(v), y: m.t - 12, "text-anchor": "middle" });
      t.textContent = fmt(v, M.dec === 2 ? 1 : 0); svg.appendChild(t);
    });
    if (M.ref) {
      svg.appendChild(el("line", { x1: x(M.ref), x2: x(M.ref), y1: m.t - 6,
        y2: m.t + J.length * rowH, stroke: "var(--crit)", "stroke-width": 1.5,
        "stroke-dasharray": "5 4", "stroke-opacity": ".75" }));
      const t = el("text", { class: "tk", x: x(M.ref), y: m.t - 12, "text-anchor": "middle",
        fill: "var(--crit-ink)", "font-weight": "600" });
      t.textContent = fmt(M.ref, M.dec); svg.appendChild(t);
    }

    const tip = mkTip(host);
    J.forEach((p, i) => {
      const cy = m.t + i * rowH + rowH / 2;
      const g = el("g", { class: "bar", tabindex: "0" });
      const alerta = M.ref && p[metrica] > M.ref;
      g.appendChild(el("rect", { x: m.l, y: cy - 8, width: Math.max(2, x(p[metrica]) - m.l),
        height: 16, rx: 4, fill: alerta ? "var(--crit)" : POSC[p.g],
        stroke: "var(--surface)", "stroke-width": 2 }));
      const nm = el("text", { class: "tk", x: m.l - 10, y: cy + 4, "text-anchor": "end",
        fill: "var(--ink-2)" });
      nm.textContent = p.n; g.appendChild(nm);
      const vl = el("text", { class: "vl", x: x(p[metrica]) + 8, y: cy + 4 });
      vl.textContent = fmt(p[metrica], M.dec) + M.u; g.appendChild(vl);
      const html = `<div class="t">${p.n} · ${p.g}</div>` +
        row("Carga semanal", fmt(p.uasem) + " UA") +
        row("Disponibilidad", fmt(p.disp, 1) + " %") +
        row("Pico de ACWR", fmt(p.acwrmax, 2)) +
        row("Monotonía", fmt(p.mono, 2)) +
        row("Carga por kg", fmt(p.uakg, 1) + " UA/kg") +
        row("Exposiciones", p.exp + " · " + fmt(p.h, 1) + " h", true) +
        row("Peso · CMJ", fmt(p.peso, 1) + " kg · " + fmt(p.cmj, 1) + " cm", true);
      const on = () => tip.show(Math.min(x(p[metrica]), w - 120) / w * host.clientWidth,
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

  window.VIZ = { cargaSemanal, monotonia, acwr, composicion, perfil, fmt };
})();
