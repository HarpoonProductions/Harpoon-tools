// Fluke — chart layers: data in the scene → inline SVG + CSS. Pure functions, no DOM (Node, HSE builds, the editor).
//
// A chart layer is drawn at render time from the figures it carries, so readers get plain SVG with no charting
// library. Kinds: column, bar, line, donut. The "growIn" animation grows each mark in turn (bars from the baseline,
// lines drawn along their length, donut slices swept round); any other animation moves the chart as one layer.
// Tooltips are CSS only: hover, tap or tab to a mark to see its value.

export const CHART_KINDS = ["column", "bar", "line", "donut"];
export const CHART_PALETTE = ["#3E5BA9", "#E08A2E", "#2E9C8F", "#C9495E", "#8A6FB8", "#7A7A7A", "#B8A13A", "#4A8FC9"];

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cssVal = (v) => String(v ?? "").replace(/[;{}<>]/g, "");
const n2 = (n, d = 2) => +(+n).toFixed(d);

// ---------------------------------------------------------------- data
// chart.data is a table as pasted from a spreadsheet: the first row is headers, the first column the labels,
// every other column one series. Numbers may carry £ $ % , and spaces; blanks are gaps.
export function toNumber(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v ?? "").trim().replace(/[£$€¥%,\s]/g, "").replace(/^\((.*)\)$/, "-$1").replace(/[−–]/g, "-");
  if (s === "" || s === "-") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function chartTable(c) {
  const rows = Array.isArray(c?.data) ? c.data.filter((r) => Array.isArray(r) && r.some((x) => String(x ?? "").trim() !== "")) : [];
  if (rows.length < 2) return { labels: [], series: [] };
  const head = rows[0], body = rows.slice(1);
  const width = Math.max(...rows.map((r) => r.length));
  const series = [];
  for (let col = 1; col < width; col++) {
    series.push({ name: String(head[col] ?? `Series ${col}`).trim() || `Series ${col}`, values: body.map((r) => toNumber(r[col])) });
  }
  return { labels: body.map((r) => String(r[0] ?? "").trim()), series: series.filter((s) => s.values.some((v) => v != null)) };
}
// Tab- or comma-separated text (a paste from Excel, Sheets or Numbers) → table rows
export function parseTable(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n").filter((l) => l.trim() !== "");
  if (!lines.length) return [];
  const sep = lines.some((l) => l.includes("\t")) ? "\t" : ",";
  const split = (l) => {
    if (sep === "\t") return l.split("\t");
    const out = []; let cur = "", q = false;
    for (const ch of l) {
      if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur); return out;
  };
  return lines.map((l) => split(l).map((x) => {
    const t = x.trim(); const n = toNumber(t);
    // keep labels as text; plain figures become numbers (so "2021" in the label column stays a label)
    return n != null && /^[-+]?[\d.,]+$/.test(t.replace(/[£$€¥%\s]/g, "")) ? n : t;
  }));
}
export const tableText = (rows) => (rows || []).map((r) => r.map((x) => String(x ?? "")).join("\t")).join("\n");

export function formatValue(c, v) {
  if (v == null) return "–";
  const d = Number.isInteger(c?.decimals) && c.decimals >= 0 ? Math.min(6, c.decimals) : (Number.isInteger(v) ? 0 : Math.min(2, String(v).split(".")[1]?.length || 0));
  const [i, f] = Math.abs(v).toFixed(d).split(".");
  const body = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? "." + f : "");
  return (v < 0 ? "−" : "") + (c?.prefix || "") + body + (c?.suffix || "");
}

// Rounded axis steps: 1, 2, 2.5, 5 × 10^n
export function niceTicks(lo, hi, count = 5) {
  if (!(hi > lo)) { hi = lo + 1; }
  const raw = (hi - lo) / Math.max(1, count);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) || 10 * p;
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step;
  const ticks = [];
  for (let t = a; t <= b + step * 1e-6 && ticks.length < 50; t += step) ticks.push(+t.toFixed(10));
  return { ticks, lo: a, hi: b, step };
}

// Rough text width (no DOM): digits and most letters average about 0.56em
const textW = (s, fs) => String(s).length * fs * 0.56;

export function chartSummary(e) {
  const c = e.chart || {}, t = chartTable(c);
  if (!t.series.length) return "Chart";
  const what = { column: "Column chart", bar: "Bar chart", line: "Line chart", donut: "Donut chart" }[c.kind] || "Chart";
  const parts = t.labels.map((l, i) => `${l}: ${t.series.map((s) => (t.series.length > 1 ? `${s.name} ` : "") + formatValue(c, s.values[i])).join(", ")}`);
  return `${what}${t.series.length === 1 ? ` of ${t.series[0].name}` : ""}. ${parts.join("; ")}.`;
}

export function validateChart(e, where) {
  const errors = [], warnings = [];
  const c = e.chart;
  if (!c || typeof c !== "object") return { errors: [`${where}: chart needs a "chart" object`], warnings };
  if (!CHART_KINDS.includes(c.kind)) errors.push(`${where}: chart.kind must be one of ${CHART_KINDS.join(", ")}`);
  if (c.data !== undefined && !Array.isArray(c.data)) errors.push(`${where}: chart.data must be rows (arrays)`);
  const t = chartTable(c);
  if (!t.series.length) warnings.push(`${where}: the chart has no figures yet`);
  if (c.kind === "donut" && t.series[0]?.values.some((v) => v != null && v < 0)) warnings.push(`${where}: a donut can't show negative values — they're left out`);
  if (c.kind === "donut" && t.series.length > 1) warnings.push(`${where}: a donut shows only the first column of figures`);
  return { errors, warnings };
}

// ---------------------------------------------------------------- drawing
const LABEL_FRAC = { d: 0.02, m: 0.034 }; // default label size: a fraction of the layout's canvas width

/**
 * One SVG of the chart, for a box of w × h canvas units.
 * opts: { fs (label size), anim: { delay, duration, easing } | null, tag ("d" | "m"), cls (mark class prefix) }
 * Returns { svg, css } — css uses the selector prefix P (the layer's own selector).
 */
export function chartSvg(e, w, h, opts) {
  const c = e.chart || {};
  const t = chartTable(c);
  const fs = opts.fs;
  const P = opts.P, tag = opts.tag;
  const css = [], marks = [], tips = [], back = [], front = [];
  const tipsOn = c.tooltips !== false;
  const anim = opts.anim;
  const D = anim ? Math.max(0.05, anim.duration ?? 1) : 0, D0 = anim ? anim.delay || 0 : 0;
  const ease = cssVal(anim?.easing || "ease-out");
  const play = (cls, name, delay, dur, easing = ease) => { if (anim) css.push(`${P} .${cls}{animation:ha-${name} ${n2(dur, 3)}s ${easing} ${n2(delay, 3)}s 1 both}`); };
  const colour = (i) => (Array.isArray(c.colors) && c.colors[i]) || CHART_PALETTE[i % CHART_PALETTE.length];
  const ink = c.ink || "#222222", gridC = c.gridColor || "#D9D9D9";
  const id = (s) => `ha-c${tag}-${s}`; // class names, unique per layout inside the layer
  const fmt = (v) => formatValue(c, v);
  // scale numbers: only the decimals the steps need (£80m, not £80.0m)
  const tickFmt = (nt) => (v) => formatValue({ ...c, decimals: (String(nt.step).split(".")[1] || "").length }, v);

  // a mark: focusable group with its value as its accessible name, plus its tooltip
  let mk = 0;
  const mark = (label, lines, inner, tip) => {
    const k = ++mk;
    const a11y = ` role="img" aria-label="${esc(lines.join(", ") ? `${label}: ${lines.join(", ")}` : label)}"`;
    marks.push(`<g class="ha-mk ${id("m" + k)}"${tipsOn ? ' tabindex="0"' : ""}${a11y}>${inner}</g>`);
    if (tipsOn && tip) {
      const rows = [label, ...lines].filter(Boolean);
      const tfs = fs * 0.95, pad = tfs * 0.55, lh = tfs * 1.3;
      const tw = Math.max(...rows.map((r) => textW(r, tfs))) + pad * 2, th = rows.length * lh + pad * 1.4;
      let x = tip.x - tw / 2, y = tip.y - th - fs * 0.5;
      if (y < 0) y = Math.min(h - th, tip.below ?? tip.y + fs * 0.5);
      x = Math.max(0, Math.min(w - tw, x)); y = Math.max(0, y);
      tips.push(`<g class="ha-tip ${id("t" + k)}"><rect x="${n2(x)}" y="${n2(y)}" width="${n2(tw)}" height="${n2(th)}" rx="${n2(tfs * 0.3)}"/>` +
        rows.map((r, i) => `<text x="${n2(x + pad)}" y="${n2(y + pad * 0.7 + lh * (i + 0.78))}"${i === 0 && rows.length > 1 ? ' class="ha-tip-h"' : ""}>${esc(r)}</text>`).join("") + "</g>");
      css.push(`${P}:has(.${id("m" + k)}:hover) .${id("t" + k)},${P}:has(.${id("m" + k)}:focus) .${id("t" + k)}{opacity:1}`);
    }
    return k;
  };

  if (!t.series.length || !t.labels.length) {
    return { svg: `<svg class="ha-cv ha-cv-${tag}" viewBox="0 0 ${n2(w)} ${n2(h)}" aria-hidden="true"><rect width="${n2(w)}" height="${n2(h)}" fill="none" stroke="${esc(gridC)}" stroke-dasharray="${n2(fs / 2)}"/><text x="${n2(w / 2)}" y="${n2(h / 2)}" text-anchor="middle">Paste figures to draw the chart</text></svg>`, css: "" };
  }

  const n = t.labels.length, S = t.series.length;
  const all = t.series.flatMap((s) => s.values).filter((v) => v != null);
  const showValues = c.values ?? (c.kind === "column" || c.kind === "bar");
  const showGrid = c.grid ?? (c.kind === "line" || ((c.kind === "column" || c.kind === "bar") && !showValues));
  const stagger = (i, count) => (count > 1 ? (D * 0.4 * i) / (count - 1) : 0);
  const md = (count) => (count > 1 ? D * 0.6 : D);

  if (c.kind === "column" || c.kind === "bar") {
    const lo0 = Math.min(0, ...all), hi0 = Math.max(0, ...all);
    const nt = niceTicks(lo0, hi0, c.kind === "column" ? Math.max(2, Math.round(h / (fs * 4))) : Math.max(2, Math.round(w / (fs * 7))));
    const lo = showGrid ? nt.lo : lo0, hi = showGrid ? nt.hi : (hi0 === lo0 ? lo0 + 1 : hi0);
    const legendH = S > 1 ? fs * 2 : 0;
    if (c.kind === "column") {
      const tickW = showGrid ? Math.max(...nt.ticks.map((v) => textW(tickFmt(nt)(v), fs))) + fs * 0.6 : 0;
      const top = (showValues ? fs * 1.6 : fs * 0.6) + legendH, bottom = fs * 2;
      const x0 = tickW, x1 = w, y0 = top, y1 = h - bottom;
      const Y = (v) => y1 - ((v - lo) / (hi - lo || 1)) * (y1 - y0);
      const band = (x1 - x0) / n, gw = band * 0.72, bw = gw / S;
      if (showGrid) nt.ticks.forEach((v) => {
        back.push(`<line class="ha-cg" x1="${n2(x0)}" x2="${n2(x1)}" y1="${n2(Y(v))}" y2="${n2(Y(v))}"/>`);
        back.push(`<text class="ha-ct" x="${n2(x0 - fs * 0.4)}" y="${n2(Y(v) + fs * 0.35)}" text-anchor="end">${esc(tickFmt(nt)(v))}</text>`);
      });
      back.push(`<line class="ha-cb" x1="${n2(x0)}" x2="${n2(x1)}" y1="${n2(Y(0))}" y2="${n2(Y(0))}"/>`);
      t.labels.forEach((l, i) => {
        const cx = x0 + band * (i + 0.5);
        back.push(`<text class="ha-cl" x="${n2(cx)}" y="${n2(y1 + fs * 1.35)}" text-anchor="middle">${esc(l)}</text>`);
        t.series.forEach((s, j) => {
          const v = s.values[i]; if (v == null) return;
          const x = cx - gw / 2 + bw * j, ya = Y(Math.max(0, v)), yb = Y(Math.min(0, v));
          const cls = id(`b${i}-${j}`);
          const val = showValues ? `<text class="ha-el ha-cv-t ${cls}v" x="${n2(x + bw / 2)}" y="${n2(v >= 0 ? ya - fs * 0.45 : yb + fs * 1.15)}" text-anchor="middle">${esc(fmt(v))}</text>` : "";
          mark(l, [S > 1 ? `${s.name} ${fmt(v)}` : fmt(v)],
            `<rect class="ha-el ha-s${j} ${cls}" x="${n2(x + bw * 0.04)}" y="${n2(ya)}" width="${n2(bw * 0.92)}" height="${n2(Math.max(0, yb - ya))}"/>${val}`,
            { x: x + bw / 2, y: Math.min(ya, v >= 0 ? ya - (showValues ? fs * 1.4 : 0) : ya), below: v >= 0 ? ya + fs * 0.3 : yb + fs * 0.3 });
          const k = i * S + j, d = D0 + stagger(k, n * S), du = md(n * S);
          css.push(`${P} .${cls}{transform-box:fill-box;transform-origin:50% ${v >= 0 ? "100%" : "0%"}}`);
          play(cls, "growY", d, du);
          if (showValues) { css.push(`${P} .${cls}v{fill:currentColor}`); play(cls + "v", "fadeIn", d + du * 0.7, Math.max(0.05, du * 0.4), "ease"); }
        });
      });
    } else {
      const labW = Math.min(w * 0.4, Math.max(...t.labels.map((l) => textW(l, fs))) + fs * 0.6);
      const valW = showValues ? Math.max(...all.map((v) => textW(fmt(v), fs))) + fs * 0.5 : fs * 0.5;
      const top = legendH + (showGrid ? fs * 0.4 : 0), bottom = showGrid ? fs * 1.8 : 0;
      const negW = lo0 < 0 && showValues ? valW : 0;
      const x0 = labW + negW, x1 = w - valW, y0 = top, y1 = h - bottom;
      const X = (v) => x0 + ((v - lo) / (hi - lo || 1)) * (x1 - x0);
      const band = (y1 - y0) / n, gh = band * 0.72, bh = gh / S;
      if (showGrid) nt.ticks.forEach((v) => {
        back.push(`<line class="ha-cg" x1="${n2(X(v))}" x2="${n2(X(v))}" y1="${n2(y0)}" y2="${n2(y1)}"/>`);
        back.push(`<text class="ha-ct" x="${n2(X(v))}" y="${n2(y1 + fs * 1.3)}" text-anchor="middle">${esc(tickFmt(nt)(v))}</text>`);
      });
      back.push(`<line class="ha-cb" x1="${n2(X(0))}" x2="${n2(X(0))}" y1="${n2(y0)}" y2="${n2(y1)}"/>`);
      t.labels.forEach((l, i) => {
        const cy = y0 + band * (i + 0.5);
        back.push(`<text class="ha-cl" x="${n2(labW - fs * 0.5)}" y="${n2(cy + fs * 0.35)}" text-anchor="end">${esc(l)}</text>`);
        t.series.forEach((s, j) => {
          const v = s.values[i]; if (v == null) return;
          const y = cy - gh / 2 + bh * j, xa = X(Math.min(0, v)), xb = X(Math.max(0, v));
          const cls = id(`b${i}-${j}`);
          const val = showValues ? `<text class="ha-el ha-cv-t ${cls}v" x="${n2(v >= 0 ? xb + fs * 0.4 : xa - fs * 0.4)}" y="${n2(y + bh / 2 + fs * 0.35)}" text-anchor="${v >= 0 ? "start" : "end"}">${esc(fmt(v))}</text>` : "";
          mark(l, [S > 1 ? `${s.name} ${fmt(v)}` : fmt(v)],
            `<rect class="ha-el ha-s${j} ${cls}" x="${n2(xa)}" y="${n2(y + bh * 0.04)}" width="${n2(Math.max(0, xb - xa))}" height="${n2(bh * 0.92)}"/>${val}`,
            { x: (xa + xb) / 2, y: y - fs * 0.2, below: y + bh + fs * 0.3 });
          const k = i * S + j, d = D0 + stagger(k, n * S), du = md(n * S);
          css.push(`${P} .${cls}{transform-box:fill-box;transform-origin:${v >= 0 ? "0%" : "100%"} 50%}`);
          play(cls, "growX", d, du);
          if (showValues) { css.push(`${P} .${cls}v{fill:currentColor}`); play(cls + "v", "fadeIn", d + du * 0.7, Math.max(0.05, du * 0.4), "ease"); }
        });
      });
    }
    if (S > 1) legend(t.series.map((s) => s.name));
  } else if (c.kind === "line") {
    const lo0 = c.zero === false ? Math.min(...all) : Math.min(0, ...all), hi0 = Math.max(c.zero === false ? -Infinity : 0, ...all);
    const nt = niceTicks(lo0, hi0, Math.max(2, Math.round(h / (fs * 4))));
    const lo = nt.lo, hi = nt.hi;
    const tickW = showGrid ? Math.max(...nt.ticks.map((v) => textW(tickFmt(nt)(v), fs))) + fs * 0.6 : fs * 0.5;
    const lastVals = t.series.map((s) => [...s.values].reverse().find((v) => v != null));
    const endW = S > 1 ? Math.max(...t.series.map((s, j) => textW(s.name + (showValues ? " " + fmt(lastVals[j]) : ""), fs))) + fs * 0.6
      : showValues ? textW(fmt(lastVals[0]), fs) + fs * 0.6 : fs * 0.5;
    const firstW = textW(t.labels[0], fs) / 2, lastW = textW(t.labels[n - 1], fs) / 2;
    const x0 = Math.max(tickW, firstW), x1 = w - Math.max(endW, lastW), y0 = fs * 0.8, y1 = h - fs * 2;
    // with a scale, the first point sits in from it so its label clears the scale's numbers
    const px0 = showGrid ? x0 + firstW : x0;
    const X = (i) => (n > 1 ? px0 + ((x1 - px0) * i) / (n - 1) : (px0 + x1) / 2);
    const Y = (v) => y1 - ((v - lo) / (hi - lo || 1)) * (y1 - y0);
    if (showGrid) nt.ticks.forEach((v) => {
      back.push(`<line class="${v === 0 ? "ha-cb" : "ha-cg"}" x1="${n2(x0)}" x2="${n2(x1)}" y1="${n2(Y(v))}" y2="${n2(Y(v))}"/>`);
      back.push(`<text class="ha-ct" x="${n2(x0 - fs * 0.4)}" y="${n2(Y(v) + fs * 0.35)}" text-anchor="end">${esc(tickFmt(nt)(v))}</text>`);
    });
    // label every category that fits, always the first and last
    const every = Math.max(1, Math.ceil((Math.max(...t.labels.map((l) => textW(l, fs))) + fs) / Math.max(1, (x1 - px0) / Math.max(1, n - 1))));
    t.labels.forEach((l, i) => {
      if (i % every && i !== n - 1) return;
      if (i !== n - 1 && n - 1 - i < every && i !== 0) return;
      back.push(`<text class="ha-cl" x="${n2(X(i))}" y="${n2(y1 + fs * 1.35)}" text-anchor="middle">${esc(l)}</text>`);
    });
    const sw = Math.max(fs * 0.16, w * 0.003);
    t.series.forEach((s, j) => {
      // runs of consecutive figures (a blank breaks the line)
      const segs = []; let cur = [];
      s.values.forEach((v, i) => { if (v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([X(i), Y(v)]); });
      if (cur.length) segs.push(cur);
      const d = segs.map((sg) => "M" + sg.map(([x, y]) => `${n2(x)} ${n2(y)}`).join("L")).join("");
      const cls = id(`l${j}`);
      front.push(`<path class="ha-el ha-cline ha-s${j} ${cls}" pathLength="1" d="${d}" stroke-width="${n2(sw)}"/>`);
      play(cls, "draw", D0, D, "ease-in-out");
      const li = s.values.length - 1 - [...s.values].reverse().findIndex((v) => v != null);
      if (S > 1 || showValues) {
        const lab = (S > 1 ? s.name : "") + (showValues ? (S > 1 ? " " : "") + fmt(s.values[li]) : "");
        const lc = id(`e${j}`);
        front.push(`<text class="ha-el ha-cend ha-st${j} ${lc}" x="${n2(X(li) + fs * 0.5)}" y="${n2(Y(s.values[li]) + fs * 0.35)}">${esc(lab)}</text>`);
        play(lc, "fadeIn", D0 + D * 0.9, Math.max(0.05, D * 0.25), "ease");
      }
    });
    // one mark per category: a dot per series, hover anywhere in its column
    const colW = n > 1 ? (x1 - px0) / (n - 1) : x1 - px0;
    t.labels.forEach((l, i) => {
      const vals = t.series.map((s) => s.values[i]);
      if (vals.every((v) => v == null)) return;
      const dots = t.series.map((s, j) => (s.values[i] == null ? "" : `<circle class="ha-s${j}" cx="${n2(X(i))}" cy="${n2(Y(s.values[i]))}" r="${n2(sw * 1.6)}"/>`)).join("");
      const dc = id(`d${i}`);
      const topY = Math.min(...vals.filter((v) => v != null).map(Y));
      mark(l, t.series.map((s, j) => (S > 1 ? `${s.name} ${fmt(vals[j])}` : fmt(vals[j]))).filter((_, j) => vals[j] != null),
        `<rect class="ha-hit" x="${n2(X(i) - colW / 2)}" y="${n2(y0)}" width="${n2(colW)}" height="${n2(y1 - y0)}"/><g class="ha-el ha-cdots ${dc}">${dots}</g>`,
        { x: X(i), y: topY - sw * 2, below: topY + fs });
      play(dc, "fadeIn", D0 + D * (n > 1 ? i / (n - 1) : 1) * 0.9, Math.max(0.05, D * 0.15), "ease");
    });
  } else if (c.kind === "donut") {
    const s = t.series[0];
    const items = t.labels.map((l, i) => ({ l, v: s.values[i], i })).filter((x) => x.v != null && x.v > 0);
    const total = items.reduce((a, b) => a + b.v, 0) || 1;
    const wide = w >= h * 1.3;
    const legW = wide ? Math.min(w * 0.5, Math.max(...items.map((x) => textW(`${x.l}  ${fmt(x.v)}`, fs))) + fs * 2.2) : 0;
    const legH = wide ? 0 : items.length * fs * 1.6 + fs * 0.6;
    const R = Math.max(fs, Math.min((w - legW) / 2, (h - legH) / 2) - fs * 0.3);
    const cx = wide ? (w - legW) / 2 : w / 2, cy = wide ? h / 2 : (h - legH) / 2;
    const thick = R * Math.min(0.9, Math.max(0.1, c.thickness ?? 0.36)), r = R - thick / 2;
    let acc = 0;
    items.forEach((x, k) => {
      const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2, a1 = ((acc + x.v) / total) * Math.PI * 2 - Math.PI / 2;
      const gap = items.length > 1 ? Math.min((a1 - a0) * 0.25, thick * 0.04 / r) : 0;
      const p = (a) => `${n2(cx + r * Math.cos(a))} ${n2(cy + r * Math.sin(a))}`;
      const large = a1 - a0 - gap * 2 > Math.PI ? 1 : 0;
      const d = items.length === 1
        ? `M${p(-Math.PI / 2)}A${n2(r)} ${n2(r)} 0 1 1 ${p(Math.PI / 2)}A${n2(r)} ${n2(r)} 0 1 1 ${p(-Math.PI / 2 - 0.0001)}`
        : `M${p(a0 + gap)}A${n2(r)} ${n2(r)} 0 ${large} 1 ${p(a1 - gap)}`;
      const cls = id(`p${k}`), mid = (a0 + a1) / 2;
      const pct = Math.round((x.v / total) * 1000) / 10;
      mark(x.l, [fmt(x.v), c.suffix === "%" ? "" : `${pct}%`].filter(Boolean),
        `<path class="ha-el ha-slice ha-sk${x.i} ${cls}" pathLength="1" d="${d}" stroke-width="${n2(thick)}"/>`,
        { x: cx + r * Math.cos(mid), y: cy + r * Math.sin(mid) - thick / 2, below: cy + r * Math.sin(mid) + thick / 2 });
      play(cls, "draw", D0 + (D * acc) / total, Math.max(0.05, (D * x.v) / total), "linear");
      acc += x.v;
    });
    // legend: swatch, label, value
    items.forEach((x, k) => {
      const lx = wide ? w - legW + fs * 0.6 : Math.max(0, w / 2 - Math.max(...items.map((y) => textW(`${y.l}  ${fmt(y.v)}`, fs))) / 2 - fs * 0.8);
      const ly = wide ? h / 2 - (items.length * fs * 1.6) / 2 + fs * 1.6 * k + fs * 0.8 : h - legH + fs * 0.6 + fs * 1.6 * k + fs * 0.8;
      const lc = id(`g${k}`);
      back.push(`<g class="ha-el ${lc}"><rect class="ha-sk${x.i}" x="${n2(lx)}" y="${n2(ly - fs * 0.75)}" width="${n2(fs)}" height="${n2(fs)}" rx="${n2(fs * 0.2)}"/>` +
        `<text class="ha-cl" x="${n2(lx + fs * 1.5)}" y="${n2(ly + fs * 0.1)}">${esc(x.l)}<tspan class="ha-cv-t" dx="${n2(fs * 0.6)}">${esc(fmt(x.v))}</tspan></text></g>`);
      play(lc, "fadeIn", D0 + (D * k) / Math.max(1, items.length), Math.max(0.05, D * 0.3), "ease");
    });
    items.forEach((x, k) => css.push(`${P} .ha-sk${x.i}{fill:${cssVal(colour(x.i))}}${P} .ha-slice.ha-sk${x.i}{fill:none;stroke:${cssVal(colour(x.i))}}`));
  }

  function legend(names) {
    let lx = 0;
    names.forEach((nm, j) => {
      back.push(`<rect class="ha-s${j}" x="${n2(lx)}" y="${n2(fs * 0.25)}" width="${n2(fs)}" height="${n2(fs)}" rx="${n2(fs * 0.2)}"/><text class="ha-cl" x="${n2(lx + fs * 1.4)}" y="${n2(fs * 1.1)}">${esc(nm)}</text>`);
      lx += fs * 2.4 + textW(nm, fs);
    });
  }

  if (c.kind !== "donut") t.series.forEach((s, j) => css.push(`${P} .ha-s${j}{fill:${cssVal(colour(j))}}${P} .ha-cline.ha-s${j}{fill:none;stroke:${cssVal(colour(j))}}${P} .ha-st${j}{fill:${cssVal(colour(j))}}`));
  // axes and gridlines settle in first; tooltips only once everything has arrived
  const axes = id("ax");
  play(axes, "fadeIn", D0, Math.max(0.05, D * 0.3), "ease");
  const tipsCls = id("tips");
  if (anim) css.push(`${P} .${tipsCls}{animation:ha-tipsOn .01s linear ${n2(D0 + D, 3)}s 1 both}`);
  css.push(`${P} .ha-cv{--ha-ink:${cssVal(ink)};--ha-grid:${cssVal(gridC)}}`);

  const svg = `<svg class="ha-cv ha-cv-${tag}" viewBox="0 0 ${n2(w)} ${n2(h)}" font-size="${n2(fs)}">` +
    `<g class="ha-el ${axes}" aria-hidden="true">${back.join("")}</g>` +
    `<g class="ha-marks">${marks.join("")}</g>${front.length ? `<g aria-hidden="true">${front.join("")}</g>` : ""}` +
    (tips.length ? `<g class="ha-el ha-tips ${tipsCls}" aria-hidden="true">${tips.join("")}</g>` : "") + `</svg>`;
  return { svg, css: css.join("") };
}

/** Everything for one chart layer: desktop drawing, plus a phone drawing when the piece has a phone layout. */
export function chartParts(scene, e, P, boxes) {
  const c = e.chart || {};
  const anim = e.animate?.name === "growIn" ? e.animate : null;
  const W = scene.canvas.width;
  const d = chartSvg(e, e.w, e.h, { fs: c.size > 0 ? c.size : W * LABEL_FRAC.d, anim, tag: "d", P });
  let html = d.svg, css = d.css;
  if (boxes?.m && !boxes.m.hidden) {
    const m = chartSvg(e, boxes.m.w, boxes.m.h, { fs: c.mSize > 0 ? c.mSize : boxes.m.cw * LABEL_FRAC.m, anim, tag: "m", P });
    html += m.svg; css += m.css;
  }
  return { html, css };
}
