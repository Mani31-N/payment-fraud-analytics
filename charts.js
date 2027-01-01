/* charts.js — Crisp, zero-dependency SVG charting helpers with interactive tooltips */
(function (global) {
  const NS = "http://www.w3.org/2000/svg";
  const tt = () => document.getElementById("tooltip");

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  function showTip(evt, title, lines) {
    const t = tt();
    t.innerHTML = `<div class="tt-title">${title}</div>` + lines.map(l => `<div>${l}</div>`).join("");
    t.classList.add("show");
    moveTip(evt);
  }
  function moveTip(evt) {
    const t = tt();
    const pad = 14;
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    const w = t.offsetWidth || 220;
    const h = t.offsetHeight || 80;
    if (x + w > window.innerWidth - 10) x = evt.clientX - w - pad;
    if (y + h > window.innerHeight - 10) y = evt.clientY - h - pad;
    t.style.left = x + "px";
    t.style.top = y + "px";
  }
  function hideTip() { tt().classList.remove("show"); }

  function bindTip(node, titleFn, linesFn) {
    node.style.cursor = "pointer";
    node.addEventListener("mouseenter", e => showTip(e, titleFn(), linesFn()));
    node.addEventListener("mousemove", moveTip);
    node.addEventListener("mouseleave", hideTip);
  }

  function makeSvg(container, pad = { l: 50, r: 22, t: 18, b: 36 }) {
    container.innerHTML = "";
    const W = Math.max(container.clientWidth || 540, 320);
    const H = Math.max(container.clientHeight || 260, 180);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none" }, container);
    return { svg, W, H, pw: W - pad.l - pad.r, ph: H - pad.t - pad.b, pad };
  }

  function niceTicks(min, max, count = 5) {
    if (max === min) return [min];
    const span = max - min;
    const raw = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = norm < 1.5 ? mag : norm < 3 ? 2 * mag : norm < 7 ? 5 * mag : 10 * mag;
    const start = Math.floor(min / step) * step;
    const out = [];
    for (let v = start; v <= max + step * 0.5; v += step) out.push(+v.toFixed(6));
    return out;
  }

  function fmtShort(v) {
    const a = Math.abs(v);
    if (a >= 1e7) return (v / 1e7).toFixed(2) + "Cr";
    if (a >= 1e6) return (v / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return (v / 1e3).toFixed(1) + "k";
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }

  /* 1. Bar + optional Line Combo Chart */
  function comboBarLine(container, opts) {
    const {
      labels, bars, line, line2, barColor = "#cbd5e1", barHighlight,
      lineColor = "#2563eb", line2Color = "#0d9488",
      yBarFmt = fmtShort, yLineFmt = v => v.toFixed(2) + "%",
      lineMin, lineMax, tipLines, barLabel = "Volume", lineLabel = "Rate",
    } = opts;
    const { svg, W, H, pw, ph, pad } = makeSvg(container, { l: 50, r: 52, t: 16, b: 38 });
    const maxB = Math.max(...bars, 1) * 1.15;
    const lVals = line2 ? [...line, ...line2] : line;
    const lLo = lineMin !== undefined ? lineMin : Math.min(...lVals) * 0.88;
    const lHi = lineMax !== undefined ? lineMax : Math.max(...lVals, 0.1) * 1.12;
    const spanL = Math.max(lHi - lLo, 0.001);

    const xOf = i => pad.l + (i + 0.5) * (pw / labels.length);
    const yBar = v => pad.t + ph - (v / maxB) * ph;
    const yLine = v => pad.t + ph - ((v - lLo) / spanL) * ph;
    const bw = Math.max(4, (pw / labels.length) * 0.62);

    niceTicks(lLo, lHi, 4).forEach(t => {
      if (t < lLo - 1e-6 || t > lHi + 1e-6) return;
      const y = yLine(t);
      el("line", { x1: pad.l, x2: W - pad.r, y1: y, y2: y, stroke: "#e2e8f0", "stroke-dasharray": "3,3" }, svg);
      const tx = el("text", { x: W - pad.r + 6, y: y + 4, fill: "#64748b", "font-size": "10.5" }, svg);
      tx.textContent = yLineFmt(t);
    });
    niceTicks(0, maxB, 4).forEach(t => {
      if (t > maxB) return;
      const y = yBar(t);
      const tx = el("text", { x: pad.l - 7, y: y + 4, fill: "#64748b", "font-size": "10.5", "text-anchor": "end" }, svg);
      tx.textContent = yBarFmt(t);
    });

    const step = Math.ceil(labels.length / 12);
    labels.forEach((lbl, i) => {
      const cx = xOf(i);
      const fill = barHighlight ? barHighlight(i) : barColor;
      const r = el("rect", {
        x: cx - bw / 2, y: yBar(bars[i]), width: bw, height: Math.max(1, pad.t + ph - yBar(bars[i])),
        rx: 2, fill, opacity: "0.85",
      }, svg);
      bindTip(r, () => lbl, () => tipLines ? tipLines(i) : [`${barLabel}: ${yBarFmt(bars[i])}`, `${lineLabel}: ${yLineFmt(line[i])}`]);
      if (i % step === 0) {
        const tx = el("text", { x: cx, y: H - 14, fill: "#475569", "font-size": "10.2", "text-anchor": "middle" }, svg);
        tx.textContent = lbl;
      }
    });

    if (line && line.length) {
      const d = line.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yLine(v).toFixed(1)}`).join(" ");
      el("path", { d, fill: "none", stroke: lineColor, "stroke-width": 2.3 }, svg);
      line.forEach((v, i) => {
        const c = el("circle", { cx: xOf(i), cy: yLine(v), r: 3.3, fill: "#fff", stroke: lineColor, "stroke-width": 2 }, svg);
        bindTip(c, () => labels[i], () => tipLines ? tipLines(i) : [`${barLabel}: ${yBarFmt(bars[i])}`, `${lineLabel}: ${yLineFmt(v)}`]);
      });
    }
    if (line2 && line2.length) {
      const d2 = line2.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yLine(v).toFixed(1)}`).join(" ");
      el("path", { d: d2, fill: "none", stroke: line2Color, "stroke-width": 2, "stroke-dasharray": "4,3" }, svg);
    }
    el("line", { x1: pad.l, x2: W - pad.r, y1: pad.t + ph, y2: pad.t + ph, stroke: "#cbd5e1" }, svg);
  }

  /* 2. Simple Vertical Bar Chart (with value labels & smart scaling) */
  function barChart(container, opts) {
    const { labels, values, colors, yFmt = v => v.toFixed(1) + "%", refLine, refLabel, maxVal, tipLines, rotate = false } = opts;
    const { svg, W, H, pw, ph, pad } = makeSvg(container, { l: 52, r: 22, t: 26, b: rotate ? 52 : 38 });
    const rawMax = Math.max(...values, refLine || 0, 1e-6);
    const hi = maxVal !== undefined ? maxVal : rawMax * 1.24;
    const lo = Math.min(0, ...values);
    const span = Math.max(hi - lo, 1e-6);
    const yOf = v => pad.t + ph - ((v - lo) / span) * ph;
    const xOf = i => pad.l + (i + 0.5) * (pw / labels.length);
    const bw = Math.min(58, Math.max(8, (pw / labels.length) * 0.62));

    niceTicks(lo, hi, 4).forEach(t => {
      if (t < lo - 1e-9 || t > hi + 1e-9) return;
      const y = yOf(t);
      el("line", { x1: pad.l, x2: W - pad.r, y1: y, y2: y, stroke: "#e2e8f0", "stroke-dasharray": "3,3" }, svg);
      const tx = el("text", { x: pad.l - 7, y: y + 4, fill: "#64748b", "font-size": "10.3", "text-anchor": "end" }, svg);
      tx.textContent = yFmt(t);
    });

    if (refLine !== undefined) {
      const yr = yOf(refLine);
      el("line", { x1: pad.l, x2: W - pad.r, y1: yr, y2: yr, stroke: "#e11d48", "stroke-width": 1.5, "stroke-dasharray": "5,4" }, svg);
      if (refLabel) {
        const rt = el("text", { x: pad.l + 4, y: pad.t - 10, fill: "#e11d48", "font-size": "10.3", "font-weight": "700" }, svg);
        rt.textContent = `--- ${refLabel}`;
      }
    }

    labels.forEach((lbl, i) => {
      const cx = xOf(i);
      const y0 = yOf(0);
      const yv = yOf(values[i]);
      const col = Array.isArray(colors) ? colors[i] : (colors || "#2563eb");
      const r = el("rect", {
        x: cx - bw / 2, y: Math.min(y0, yv), width: bw, height: Math.max(1.5, Math.abs(y0 - yv)),
        rx: 3, fill: col,
      }, svg);
      bindTip(r, () => lbl, () => tipLines ? tipLines(i) : [`Value: ${yFmt(values[i])}`]);
      if (labels.length <= 12) {
        const vt = el("text", { x: cx, y: Math.min(y0, yv) - 6, fill: "#0f172a", "font-size": "10", "font-weight": "600", "text-anchor": "middle" }, svg);
        vt.textContent = yFmt(values[i]);
      }
      const lx = el("text", {
        x: cx, y: H - (rotate ? 24 : 14), fill: "#475569", "font-size": "10",
        "text-anchor": rotate ? "end" : "middle",
        transform: rotate ? `rotate(-28 ${cx} ${H - 24})` : "",
      }, svg);
      lx.textContent = lbl;
    });

    el("line", { x1: pad.l, x2: W - pad.r, y1: yOf(0), y2: yOf(0), stroke: "#94a3b8" }, svg);
  }

  /* 3. Horizontal Bar / Diverging Chart (generous margins, zero collision) */
  function hBarChart(container, opts) {
    const { items, valFmt = v => v.toFixed(2), refLine, diverging = false, tipLines } = opts;
    const maxLen = Math.max(...items.map(d => d.label.length), 10);
    const leftPad = Math.min(220, Math.max(145, maxLen * 6.5 + 18));
    const { svg, W, H, pw, ph, pad } = makeSvg(container, { l: leftPad, r: 74, t: 12, b: 22 });
    const vals = items.map(d => d.value);
    const minVal = Math.min(...vals, 0);
    const maxVal = Math.max(...vals, refLine || 0, 0.001);
    const lo = diverging ? (minVal < 0 ? minVal - Math.max(Math.abs(minVal) * 0.42, maxVal * 0.28) : 0) : 0;
    const hi = maxVal + Math.max(maxVal * 0.24, Math.abs(minVal) * 0.16);
    const span = Math.max(hi - lo, 0.001);
    const xOf = v => pad.l + ((v - lo) / span) * pw;
    const rowH = ph / Math.max(items.length, 1);
    const bh = Math.min(20, rowH * 0.62);
    const x0 = xOf(0);

    el("line", { x1: x0, x2: x0, y1: pad.t, y2: pad.t + ph, stroke: "#94a3b8" }, svg);
    if (refLine !== undefined) {
      const xr = xOf(refLine);
      el("line", { x1: xr, x2: xr, y1: pad.t, y2: pad.t + ph, stroke: "#e11d48", "stroke-dasharray": "4,3" }, svg);
    }

    items.forEach((d, i) => {
      const cy = pad.t + (i + 0.5) * rowH;
      const xv = xOf(d.value);
      const lbl = el("text", { x: pad.l - 10, y: cy + 4, fill: "#334155", "font-size": "10.8", "text-anchor": "end" }, svg);
      lbl.textContent = d.label;
      const col = d.color || (d.value >= 0 ? "#2563eb" : "#e11d48");
      const r = el("rect", {
        x: Math.min(x0, xv), y: cy - bh / 2, width: Math.max(2, Math.abs(xv - x0)), height: bh,
        rx: 3, fill: col,
      }, svg);
      bindTip(r, () => d.label, () => tipLines ? tipLines(d, i) : [`Value: ${valFmt(d.value)}`]);
      const isNeg = d.value < 0;
      const labelX = isNeg ? Math.max(pad.l + 4, xv - 6) : Math.min(W - 6, xv + 6);
      const tx = el("text", {
        x: labelX, y: cy + 4, fill: "#0f172a",
        "font-size": "10.3", "font-weight": "600", "text-anchor": isNeg ? (xv - 6 <= pad.l + 4 ? "start" : "end") : (xv + 6 >= W - 6 ? "end" : "start"),
      }, svg);
      tx.textContent = valFmt(d.value);
    });
  }

  /* 4. SPC Daily Control Chart (365 points) */
  function spcChart(container, rows) {
    const { svg, W, H, pw, ph, pad } = makeSvg(container, { l: 48, r: 22, t: 16, b: 30 });
    const allY = rows.flatMap(r => [r.failure_rate_pct, r.ucl_3sigma_pct, r.lcl_3sigma_pct]);
    const lo = Math.max(0, Math.min(...allY) - 0.3);
    const hi = Math.max(...allY) + 0.3;
    const xOf = i => pad.l + (i / Math.max(rows.length - 1, 1)) * pw;
    const yOf = v => pad.t + ph - ((v - lo) / (hi - lo)) * ph;

    // Shaded +/- 3 sigma band
    const upper = rows.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r.ucl_3sigma_pct).toFixed(1)}`).join(" ");
    const lower = [...rows].reverse().map((r, i) => `${xOf(rows.length - 1 - i).toFixed(1)},${yOf(r.lcl_3sigma_pct).toFixed(1)}`).join(" ");
    el("polygon", { points: `${upper} ${lower}`, fill: "#eff6ff", opacity: "0.9" }, svg);

    niceTicks(lo, hi, 5).forEach(t => {
      if (t < lo || t > hi) return;
      const y = yOf(t);
      el("line", { x1: pad.l, x2: W - pad.r, y1: y, y2: y, stroke: "#e2e8f0", "stroke-dasharray": "3,3" }, svg);
      const tx = el("text", { x: pad.l - 7, y: y + 4, fill: "#64748b", "font-size": "10.5", "text-anchor": "end" }, svg);
      tx.textContent = t.toFixed(1) + "%";
    });

    const pathOf = key => rows.map((r, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(r[key]).toFixed(1)}`).join(" ");
    el("path", { d: pathOf("ucl_3sigma_pct"), fill: "none", stroke: "#f43f5e", "stroke-width": 1.1, "stroke-dasharray": "4,3", opacity: "0.7" }, svg);
    el("path", { d: pathOf("lcl_3sigma_pct"), fill: "none", stroke: "#94a3b8", "stroke-width": 1, "stroke-dasharray": "4,3", opacity: "0.7" }, svg);
    el("path", { d: pathOf("center_line_pct"), fill: "none", stroke: "#475569", "stroke-width": 1.2, "stroke-dasharray": "2,2" }, svg);
    el("path", { d: pathOf("failure_rate_pct"), fill: "none", stroke: "#2563eb", "stroke-width": 1.1, opacity: "0.65" }, svg);
    el("path", { d: pathOf("rolling_7d_fail_pct"), fill: "none", stroke: "#0d9488", "stroke-width": 2.2 }, svg);

    // Highlight breaches & warnings
    rows.forEach((r, i) => {
      if (r.spc_status !== "IN_CONTROL") {
        const col = r.spc_status.startsWith("BREACH") ? "#e11d48" : "#d97706";
        const c = el("circle", { cx: xOf(i), cy: yOf(r.failure_rate_pct), r: r.spc_status.startsWith("BREACH") ? 5 : 4, fill: col, stroke: "#fff", "stroke-width": 1.5 }, svg);
        bindTip(c, () => `${r.tx_date} · ${r.spc_status}`, () => [
          `Failure Rate: <b>${r.failure_rate_pct.toFixed(2)}%</b> (${r.failed_count}/${r.txn_count})`,
          `UCL (+3σ): ${r.ucl_3sigma_pct.toFixed(2)}% | LCL: ${r.lcl_3sigma_pct.toFixed(2)}%`,
          `7d Rolling: ${r.rolling_7d_fail_pct.toFixed(2)}%`,
          `Failed GMV: ₹${Math.round(r.failed_gmv_inr).toLocaleString("en-IN")}`,
        ]);
      } else if (i % 3 === 0) {
        const c = el("circle", { cx: xOf(i), cy: yOf(r.failure_rate_pct), r: 5, fill: "transparent" }, svg);
        bindTip(c, () => r.tx_date, () => [
          `Failure Rate: ${r.failure_rate_pct.toFixed(2)}% (${r.failed_count}/${r.txn_count})`,
          `7d Rolling: ${r.rolling_7d_fail_pct.toFixed(2)}%`,
          `Fraud Count: ${r.fraud_count} (${r.fraud_rate_pct.toFixed(3)}%)`,
        ]);
      }
    });

    // Month ticks
    let lastM = "";
    rows.forEach((r, i) => {
      const m = r.tx_date.slice(0, 7);
      if (m !== lastM) {
        lastM = m;
        const tx = el("text", { x: xOf(i), y: H - 10, fill: "#475569", "font-size": "10.2" }, svg);
        tx.textContent = m.slice(5) + "/24";
      }
    });
  }

  /* 5. 8x8 Bank Corridor Heatmap */
  function corridorHeatmap(container, corridors, baseline = 4.95) {
    const banks = [...new Set(corridors.map(c => c.sender_bank))].sort();
    const map = {};
    corridors.forEach(c => { map[c.sender_bank + "|" + c.receiver_bank] = c; });
    const { svg, W, H, pw, ph, pad } = makeSvg(container, { l: 74, r: 16, t: 30, b: 14 });
    const cw = pw / banks.length;
    const ch = ph / banks.length;

    const colorFor = v => {
      const diff = v - baseline; // roughly -1.0 to +1.2
      const t = Math.max(-1, Math.min(1, diff / 1.0));
      if (t >= 0) {
        const r = Math.round(248 + (225 - 248) * t);
        const g = Math.round(250 + (29 - 250) * t * 0.78);
        const b = Math.round(252 + (72 - 252) * t * 0.78);
        return `rgb(${r},${g},${b})`;
      } else {
        const u = -t;
        const r = Math.round(248 + (13 - 248) * u * 0.72);
        const g = Math.round(250 + (148 - 250) * u * 0.65);
        const b = Math.round(252 + (136 - 252) * u * 0.65);
        return `rgb(${r},${g},${b})`;
      }
    };

    banks.forEach((rb, ci) => {
      const tx = el("text", { x: pad.l + (ci + 0.5) * cw, y: pad.t - 9, fill: "#334155", "font-size": "10.2", "font-weight": "600", "text-anchor": "middle" }, svg);
      tx.textContent = rb.replace(" Bank", "");
    });
    banks.forEach((sb, ri) => {
      const ty = el("text", { x: pad.l - 7, y: pad.t + (ri + 0.5) * ch + 4, fill: "#334155", "font-size": "10.2", "font-weight": "600", "text-anchor": "end" }, svg);
      ty.textContent = sb.replace(" Bank", "");
      banks.forEach((rb, ci) => {
        const c = map[sb + "|" + rb];
        if (!c) return;
        const x = pad.l + ci * cw + 1.5;
        const y = pad.t + ri * ch + 1.5;
        const rect = el("rect", {
          x, y, width: cw - 3, height: ch - 3, rx: 4,
          fill: colorFor(c.failure_rate_pct), stroke: "#ffffff", "stroke-width": 1,
        }, svg);
        const dark = Math.abs(c.failure_rate_pct - baseline) > 0.72;
        const val = el("text", {
          x: x + (cw - 3) / 2, y: y + (ch - 3) / 2 + 3.5,
          fill: dark ? "#ffffff" : "#0f172a", "font-size": "9.8", "font-weight": "600", "text-anchor": "middle",
          "pointer-events": "none",
        }, svg);
        val.textContent = c.failure_rate_pct.toFixed(2) + "%";
        bindTip(rect, () => `${sb} → ${rb}`, () => [
          `Failure Rate: <b>${c.failure_rate_pct.toFixed(2)}%</b> (${c.failed_count}/${c.txn_count.toLocaleString()})`,
          `Wilson 95% CI: [${c.fail_ci95_low_pct}%, ${c.fail_ci95_high_pct}%]`,
          `z-score vs base: <b>${c.fail_zscore_vs_base > 0 ? "+" : ""}${c.fail_zscore_vs_base}</b>`,
          `Failed GMV: ₹${Math.round(c.failed_gmv_inr).toLocaleString("en-IN")}`,
          `Fraud: ${c.fraud_count} (${c.fraud_rate_pct.toFixed(3)}%)`,
        ]);
      });
    });
  }

  /* 6. Multi-Line Chart (ROC, PR, Net Economics) with wrap-safe HTML legend */
  function multiLineChart(container, opts) {
    const {
      series, xMin, xMax, yMin, yMax, xFmt = v => v.toFixed(2), yFmt = v => v.toFixed(2),
      xLabel = "", vLineX, vLineLabel, vLineColor = "#0f172a",
      optX, optY, optLabel, diagonal = false, zeroLine = false,
    } = opts;
    container.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "chart-flex";
    if (series.length > 1) {
      const leg = document.createElement("div");
      leg.className = "svg-legend";
      leg.innerHTML = series.map(s =>
        `<span class="svg-leg-item"><i style="border-top:2.5px ${s.dash ? "dashed" : "solid"} ${s.color}"></i>${s.name}</span>`
      ).join("");
      wrap.appendChild(leg);
    }
    const svgHost = document.createElement("div");
    svgHost.className = "chart-svg-host";
    wrap.appendChild(svgHost);
    container.appendChild(wrap);

    const { svg, W, H, pw, ph, pad } = makeSvg(svgHost, { l: 64, r: 24, t: 24, b: 40 });
    const xOf = v => pad.l + ((v - xMin) / Math.max(xMax - xMin, 1e-6)) * pw;
    const yOf = v => pad.t + ph - ((v - yMin) / Math.max(yMax - yMin, 1e-6)) * ph;

    niceTicks(yMin, yMax, 5).forEach(t => {
      if (t < yMin - 1e-6 || t > yMax + 1e-6) return;
      const y = yOf(t);
      el("line", { x1: pad.l, x2: W - pad.r, y1: y, y2: y, stroke: "#e2e8f0", "stroke-dasharray": "3,3" }, svg);
      const tx = el("text", { x: pad.l - 7, y: y + 4, fill: "#64748b", "font-size": "10.3", "text-anchor": "end" }, svg);
      tx.textContent = yFmt(t);
    });
    niceTicks(xMin, xMax, 5).forEach(t => {
      if (t < xMin - 1e-6 || t > xMax + 1e-6) return;
      const x = xOf(t);
      const tx = el("text", { x, y: pad.t + ph + 16, fill: "#64748b", "font-size": "10.3", "text-anchor": "middle" }, svg);
      tx.textContent = xFmt(t);
    });
    if (xLabel) {
      const xl = el("text", { x: pad.l + pw / 2, y: H - 5, fill: "#475569", "font-size": "10.8", "font-weight": "600", "text-anchor": "middle" }, svg);
      xl.textContent = xLabel;
    }
    if (zeroLine && yMin < 0 && yMax > 0) {
      const yz = yOf(0);
      el("line", { x1: pad.l, x2: W - pad.r, y1: yz, y2: yz, stroke: "#94a3b8", "stroke-width": 1.2 }, svg);
    }
    if (diagonal) {
      el("line", { x1: xOf(xMin), y1: yOf(yMin), x2: xOf(xMax), y2: yOf(yMax), stroke: "#94a3b8", "stroke-dasharray": "5,4" }, svg);
    }

    series.forEach(s => {
      const d = s.points.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.x).toFixed(1)},${yOf(p.y).toFixed(1)}`).join(" ");
      el("path", {
        d, fill: "none", stroke: s.color, "stroke-width": s.width || 2.2,
        "stroke-dasharray": s.dash || "", opacity: s.opacity || 1,
      }, svg);
      const step = Math.max(1, Math.floor(s.points.length / 26));
      s.points.forEach((p, i) => {
        if (i % step === 0 || i === s.points.length - 1) {
          const c = el("circle", { cx: xOf(p.x), cy: yOf(p.y), r: 5, fill: "transparent" }, svg);
          bindTip(c, () => s.name, () => p.tip || [`X: ${xFmt(p.x)}`, `Y: ${yFmt(p.y)}`]);
        }
      });
    });

    const markersClose = (optX !== undefined && vLineX !== undefined && Math.abs(xOf(optX) - xOf(vLineX)) < 96);
    const samePoint = (optX !== undefined && vLineX !== undefined && Math.abs(optX - vLineX) <= 1e-4);
    if (optX !== undefined && optY !== undefined) {
      el("circle", { cx: xOf(optX), cy: yOf(optY), r: 6, fill: "#0d9488", stroke: "#fff", "stroke-width": 2 }, svg);
      if (optLabel) {
        const anchor = xOf(optX) > W * 0.65 ? "end" : "start";
        const dx = anchor === "end" ? -10 : 10;
        const ot = el("text", { x: xOf(optX) + dx, y: Math.max(pad.t - 4, yOf(optY) - 10), fill: "#0f766e", "font-size": "10.5", "font-weight": "700", "text-anchor": anchor }, svg);
        ot.textContent = samePoint && vLineLabel ? `${optLabel} (Active = Opt)` : optLabel;
      }
    }
    if (vLineX !== undefined) {
      const vx = xOf(vLineX);
      el("line", { x1: vx, x2: vx, y1: pad.t, y2: pad.t + ph, stroke: vLineColor, "stroke-width": 1.6, "stroke-dasharray": "4,3" }, svg);
      if (vLineLabel && !markersClose) {
        const anchor = vx > W * 0.7 ? "end" : "start";
        const vt = el("text", { x: vx + (anchor === "end" ? -6 : 6), y: pad.t + 14, fill: vLineColor, "font-size": "10.5", "font-weight": "700", "text-anchor": anchor }, svg);
        vt.textContent = vLineLabel;
      } else if (vLineLabel && optX !== undefined && Math.abs(optX - vLineX) > 1e-4) {
        const anchor = vx > W * 0.5 ? "end" : "start";
        const vt = el("text", { x: vx + (anchor === "end" ? -6 : 6), y: pad.t + ph - 8, fill: vLineColor, "font-size": "10.3", "font-weight": "700", "text-anchor": anchor }, svg);
        vt.textContent = vLineLabel;
      }
    }
  }

  /* 7. Overlaid Density Histogram */
  function densityHistogram(container, hist) {
    const { labels, fraud_pct, legit_pct, fraud, legit } = hist;
    const { svg, W, H, pw, ph, pad } = makeSvg(container, { l: 46, r: 18, t: 22, b: 40 });
    const hi = Math.max(...fraud_pct, ...legit_pct, 1) * 1.16;
    const bw = pw / labels.length;
    const yOf = v => pad.t + ph - (v / hi) * ph;

    niceTicks(0, hi, 4).forEach(t => {
      if (t > hi) return;
      const y = yOf(t);
      el("line", { x1: pad.l, x2: W - pad.r, y1: y, y2: y, stroke: "#e2e8f0", "stroke-dasharray": "3,3" }, svg);
      const tx = el("text", { x: pad.l - 6, y: y + 4, fill: "#64748b", "font-size": "10.2", "text-anchor": "end" }, svg);
      tx.textContent = t.toFixed(0) + "%";
    });

    labels.forEach((lbl, i) => {
      const x = pad.l + i * bw;
      const rL = el("rect", {
        x: x + 1, y: yOf(legit_pct[i]), width: Math.max(2, bw - 2), height: Math.max(0.5, pad.t + ph - yOf(legit_pct[i])),
        fill: "#2563eb", opacity: "0.42", rx: 1,
      }, svg);
      const rF = el("rect", {
        x: x + 1, y: yOf(fraud_pct[i]), width: Math.max(2, bw - 2), height: Math.max(0.5, pad.t + ph - yOf(fraud_pct[i])),
        fill: "#e11d48", opacity: "0.48", rx: 1,
      }, svg);
      const tip = () => [`Legit: ${legit[i].toLocaleString()} (${legit_pct[i]}%)`, `Fraud: ${fraud[i].toLocaleString()} (${fraud_pct[i]}%)`];
      bindTip(rL, () => `Bin ${lbl}`, tip);
      bindTip(rF, () => `Bin ${lbl}`, tip);
      if (i % 4 === 0 || i === labels.length - 1) {
        const tx = el("text", { x: x + bw / 2, y: H - 15, fill: "#475569", "font-size": "9.8", "text-anchor": "middle" }, svg);
        tx.textContent = lbl.split("-")[0];
      }
    });
    // Legend
    el("rect", { x: pad.l + 8, y: pad.t - 13, width: 10, height: 10, fill: "#2563eb", opacity: "0.5", rx: 2 }, svg);
    el("text", { x: pad.l + 22, y: pad.t - 4, fill: "#334155", "font-size": "10.5", "font-weight": "600" }, svg).textContent = "Legit Share %";
    el("rect", { x: pad.l + 110, y: pad.t - 13, width: 10, height: 10, fill: "#e11d48", opacity: "0.55", rx: 2 }, svg);
    el("text", { x: pad.l + 124, y: pad.t - 4, fill: "#334155", "font-size": "10.5", "font-weight": "600" }, svg).textContent = "Fraud Share %";
  }

  global.Charts = { comboBarLine, barChart, hBarChart, spcChart, corridorHeatmap, multiLineChart, densityHistogram, fmtShort };
})(window);
