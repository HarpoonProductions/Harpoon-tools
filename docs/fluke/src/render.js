// Fluke — scene JSON → plain HTML for Shorthand / HSE.
// Pure functions, no DOM: runs in Node (tests, HSE builds) and in the browser (the editor).
import { chartParts, chartSummary, validateChart } from "./chart.js?v=cc183f4";

export const ANIMATIONS = {
  in: ["fadeIn", "fadeInUp", "fadeInDown", "fadeInLeft", "fadeInRight", "slideInUp", "slideInDown", "slideInLeft",
    "slideInRight", "zoomIn", "bounceIn", "wipeInLeft", "wipeInRight", "wipeInUp", "wipeInDown", "brushIn", "growIn"],
  out: ["fadeOut", "fadeOutUp", "fadeOutDown", "fadeOutLeft", "fadeOutRight", "slideOutUp", "slideOutDown",
    "slideOutLeft", "slideOutRight", "zoomOut", "wipeOutLeft", "wipeOutRight", "wipeOutUp", "wipeOutDown"],
  attention: ["bounce", "flash", "pulse", "shake", "headShake", "wobble"],
};
const ALL_ANIMATIONS = new Set([...ANIMATIONS.in, ...ANIMATIONS.out, ...ANIMATIONS.attention]);
const OUT_ANIMATIONS = new Set(ANIMATIONS.out);
const TEXT_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "blockquote", "figcaption", "span", "decorative"]);
const ROOT_TAGS = new Set(["div", "figure", "section", "header", "h1", "h2", "h3"]);
const HEADING_ROOTS = new Set(["h1", "h2", "h3"]);
const TYPES = new Set(["text", "rect", "ellipse", "line", "image", "chart"]);
export const BLENDS = ["normal", "multiply", "screen", "darken", "lighten", "overlay", "color-burn", "soft-light"];
// Image-only animations: the image is drawn as inline SVG and revealed through a moving mask
// canvas.fit: "column" scales with the column it sits in (default); "cover"/"contain" fill the screen (a whole section)
export const FITS = ["column", "cover", "contain"];
export const isScreenFit = (scene) => scene?.canvas?.fit === "cover" || scene?.canvas?.fit === "contain";
export const IMAGE_ONLY_ANIMATIONS = new Set(["brushIn"]);
// Chart-only: each bar, line or slice grows in turn (drawn by chart.js), instead of the layer moving as one
export const CHART_ONLY_ANIMATIONS = new Set(["growIn"]);
const LAYER_ONLY = (name) => IMAGE_ONLY_ANIMATIONS.has(name) || CHART_ONLY_ANIMATIONS.has(name);
// Layouts besides desktop. Each layer keeps its own arrangement for a layout under `key`; the scene's setting is `prop`.
//  m  phone: column pieces below `below` px wide; full-screen pieces on screens taller than they are wide
//  s  square (full-screen pieces only): screens between 3:4 and 4:3 — near-square windows, tablets
export const SQUARE_RANGE = [3 / 4, 4 / 3];
export function layoutCanvas(scene, key) {
  if (key === "m") return scene?.mobile || null;
  if (key === "s") return isScreenFit(scene) && scene?.square?.width > 0 && scene?.square?.height > 0 ? scene.square : null;
  return null;
}
/** Where a layer sits in a layout when it hasn't been arranged there (k: how much its sizes scale).
 *  Phone: the desktop box scaled to the phone canvas. Square: the whole desktop design, kept in proportion and centred. */
export function layoutFallback(scene, key, e) {
  const L = layoutCanvas(scene, key), W = scene.canvas.width, H = scene.canvas.height;
  if (key === "s") {
    const k = Math.min(L.width / W, L.height / H), ox = (L.width - W * k) / 2, oy = (L.height - H * k) / 2;
    return { x: ox + e.x * k, y: oy + e.y * k, w: e.w * k, h: e.h * k, k };
  }
  return { x: e.x * L.width / W, y: e.y * L.height / H, w: e.w * L.width / W, h: e.h * L.height / H, k: L.width / W };
}
const isBrush = (e) => e.type === "image" && e.animate?.name === "brushIn";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";
const num = (n, d = 4) => +(+n).toFixed(d);
// CSS values must never carry a stray ; { } < that could break out of a rule
const cssVal = (v) => String(v ?? "").replace(/[;{}<>]/g, "");

// Chart look shared by every chart (added to a piece only when it has one). Marks animate as .ha-el, so the runtime's
// pause / replay / reduced-motion rules apply to them too.
const CHART_CSS = [
  ".ha .ha-chart svg.ha-cv{display:block;width:100%;height:100%;overflow:visible}",
  ".ha .ha-chart svg.ha-cv-m{display:none}",
  ".ha .ha-chart svg .ha-el{position:static}",
  ".ha .ha-chart text{fill:currentColor;font:inherit;font-size:1em}",
  ".ha .ha-chart .ha-ct{opacity:.7}",
  ".ha .ha-chart .ha-cg{stroke:var(--ha-grid);stroke-width:.06em}",
  ".ha .ha-chart .ha-cb{stroke:currentColor;stroke-width:.08em;opacity:.6}",
  ".ha .ha-chart .ha-cline,.ha .ha-chart .ha-slice{fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1 2;stroke-dashoffset:0}",
  ".ha .ha-chart .ha-slice{stroke-linecap:butt}",
  ".ha .ha-chart .ha-hit{fill:transparent}",
  ".ha .ha-chart .ha-cend{font-weight:bolder}",
  ".ha .ha-chart .ha-cv-t{font-weight:bolder}",
  ".ha .ha-chart .ha-mk{outline:none;cursor:default}",
  ".ha .ha-chart .ha-mk:focus-visible rect:not(.ha-hit),.ha .ha-chart .ha-mk:focus-visible path,.ha .ha-chart .ha-mk:focus-visible circle{stroke:currentColor;stroke-width:.15em}",
  ".ha .ha-chart .ha-mk:hover rect:not(.ha-hit),.ha .ha-chart .ha-mk:hover path{opacity:.85}",
  ".ha .ha-chart .ha-tip{opacity:0;pointer-events:none;transition:opacity .12s}",
  ".ha .ha-chart .ha-tip rect{fill:#111;opacity:.92}",
  ".ha .ha-chart .ha-tip text{fill:#fff;font-size:.95em}",
  ".ha .ha-chart .ha-tip .ha-tip-h{font-weight:bolder}",
  "@keyframes ha-growY{from{transform:scaleY(0)}to{transform:none}}",
  "@keyframes ha-growX{from{transform:scaleX(0)}to{transform:none}}",
  "@keyframes ha-draw{from{stroke-dashoffset:1.001}to{stroke-dashoffset:0}}",
  "@keyframes ha-tipsOn{from{visibility:hidden}to{visibility:visible}}",
].join("\n");

export function validate(scene) {
  const errors = [], warnings = [];
  if (!scene || typeof scene !== "object") return { errors: ["Scene is not an object"], warnings };
  if (hasGroups(scene.elements)) {
    const ge = groupProblems(scene.elements);
    if (ge.length) return { errors: ge, warnings };
    return validate(flattenGroups(scene)); // checks the placed layers as they'll be drawn
  }
  if (!scene.id) errors.push("Scene needs an id");
  const c = scene.canvas || {};
  if (!(c.width > 0 && c.height > 0)) errors.push("canvas.width and canvas.height must be positive numbers");
  if (scene.root && !ROOT_TAGS.has(scene.root)) errors.push(`root must be one of ${[...ROOT_TAGS].join(", ")}`);
  if (c.fit !== undefined && !FITS.includes(c.fit)) errors.push(`canvas.fit must be one of ${FITS.join(", ")}`);
  if (scene.mobile && !((isScreenFit(scene) || scene.mobile.below > 0) && scene.mobile.width > 0 && scene.mobile.height > 0))
    errors.push(isScreenFit(scene) ? "mobile needs width and height" : "mobile needs below, width and height");
  if (scene.square && !(scene.square.width > 0 && scene.square.height > 0)) errors.push("square needs width and height");
  if (scene.square && !isScreenFit(scene)) warnings.push("The square layout is only used by full-screen pieces");
  const seen = new Set();
  let h1 = 0;
  (scene.elements || []).forEach((e, i) => {
    const where = `element ${e.id || "#" + (i + 1)}`;
    if (!e.id) errors.push(`${where}: needs an id`);
    else if (seen.has(slug(e.id))) errors.push(`${where}: duplicate id`);
    seen.add(slug(e.id));
    if (!TYPES.has(e.type)) errors.push(`${where}: unknown type "${e.type}"`);
    for (const k of ["x", "y", "w", "h"]) if (typeof e[k] !== "number") errors.push(`${where}: ${k} must be a number`);
    if (e.type === "text") {
      const tag = e.tag || "p";
      if (!TEXT_TAGS.has(tag)) errors.push(`${where}: unknown tag "${tag}"`);
      if (tag === "h1") h1++;
      if (HEADING_ROOTS.has(scene.root) && !["span", "decorative"].includes(tag))
        errors.push(`${where}: inside a heading wrapper, text must be "span" (inline text) or decorative`);
      if (tag === "figcaption" && (scene.root || "div") !== "figure") warnings.push(`${where}: figcaption only means something inside root "figure"`);
      if (e.style && !(scene.styles || {})[e.style]) errors.push(`${where}: unknown style "${e.style}"`);
      if (!String(e.text || "").trim()) warnings.push(`${where}: empty text`);
      if (e.runs && !runsOf(e)) warnings.push(`${where}: the styled words no longer match the text, so their styling is ignored — restyle them`);
    }
    if (e.type === "image") {
      if (!e.src) errors.push(`${where}: image needs src`);
      if (!e.decorative && !String(e.alt || "").trim()) errors.push(`${where}: image needs alt text, or decorative: true`);
      if (e.focus !== undefined && !(Array.isArray(e.focus) && e.focus.length === 2 && e.focus.every((n) => typeof n === "number" && n >= 0 && n <= 1)))
        errors.push(`${where}: focus must be [x, y], each 0–1`);
    }
    if (e.animate && e.animate.name && !ALL_ANIMATIONS.has(e.animate.name)) errors.push(`${where}: unknown animation "${e.animate.name}"`);
    if (e.animate && IMAGE_ONLY_ANIMATIONS.has(e.animate.name) && e.type !== "image") errors.push(`${where}: ${e.animate.name} only works on image layers`);
    if (e.animate && CHART_ONLY_ANIMATIONS.has(e.animate.name) && e.type !== "chart") errors.push(`${where}: ${e.animate.name} only works on chart layers`);
    if (e.type === "chart") {
      const r = validateChart(e, where); errors.push(...r.errors); warnings.push(...r.warnings);
      if (HEADING_ROOTS.has(scene.root)) errors.push(`${where}: a chart can't sit inside a heading wrapper — change the scene root`);
      if (e.style && !(scene.styles || {})[e.style]) errors.push(`${where}: unknown style "${e.style}"`);
    }
    if (e.blend && !BLENDS.includes(e.blend)) errors.push(`${where}: unknown blend "${e.blend}"`);
    if (e.brush && e.brush.points !== undefined) {
      const pts = e.brush.points;
      if (!Array.isArray(pts) || pts.length < 2 || !pts.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && isFinite(n))))
        errors.push(`${where}: brush.points must be at least two [x, y] pairs`);
    }
  });
  if (scene.root === "h1") h1++;
  if (h1 > 1) warnings.push(`${h1} H1s in one piece — a page should normally have only one`);
  return { errors, warnings };
}

function textStyle(scene, e) {
  const preset = (scene.styles || {})[e.style] || {};
  return { family: null, source: "story", weight: 400, italic: false, size: 16, lineHeight: 1.2, letterSpacing: 0,
    color: "#000000", fallback: "system-ui, sans-serif", ...preset, ...pick(e, ["family", "source", "weight", "italic", "size", "lineHeight", "letterSpacing", "color", "fallback"]) };
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

// ---- styled words: a text layer may carry `runs`, the same words split into pieces that each have their own look:
// { text, b (bold → <strong>), i (italic → <em>), color, family, source, fallback, weight, size (× the layer's size) }.
// `text` always holds the plain words; runs are used only while their texts join up to exactly that.
export const RUN_KEYS = ["b", "i", "color", "family", "source", "fallback", "weight", "size"];
export function runsOf(e) {
  const r = e?.runs;
  if (!Array.isArray(r) || !r.length || !r.every((x) => x && typeof x.text === "string")) return null;
  return r.map((x) => x.text).join("") === String(e.text ?? "") ? r : null;
}
function runRules(r) {
  const out = [];
  if (r.color) out.push(`color:${cssVal(r.color)}`);
  if (r.family) out.push(`font-family:"${cssVal(r.family).replace(/"/g, "")}",${cssVal(r.fallback || "system-ui, sans-serif")}`);
  if (r.weight) out.push(`font-weight:${num(r.weight, 0)}`);
  if (r.size && r.size !== 1) out.push(`font-size:${num(r.size, 3)}em`);
  return out;
}
function runsHtml(runs) {
  return runs.map((r, n) => {
    let t = esc(r.text).replace(/\r?\n/g, "<br>");
    if (r.i) t = `<em>${t}</em>`;
    if (r.b) t = `<strong>${t}</strong>`;
    return runRules(r).length ? `<span class="ha-r${n + 1}">${t}</span>` : t;
  }).join("");
}

// Google Fonts refuses the whole request if it asks for a weight or italic a family doesn't have, and then nothing
// loads. fontInfo(family) → { weights: [...], italic: bool } (the editor passes its Google Fonts list) lets each
// request be snapped to the nearest weight the family really has.
export function nearestWeight(weights, w) {
  return weights.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), weights[0]);
}
export function googleFontsUrl(scene, fontInfo = null) {
  const fams = new Map();
  const add = (s) => {
    if (s.source !== "google" || !s.family) return;
    const info = fontInfo ? fontInfo(s.family) : null;
    const weight = info?.weights?.length ? nearestWeight(info.weights, +(s.weight || 400)) : +(s.weight || 400);
    const italic = s.italic && (!info || info.italic) ? 1 : 0;
    const f = fams.get(s.family) || new Set();
    f.add(`${italic},${weight}`);
    fams.set(s.family, f);
  };
  // only fonts that text in the piece actually uses (a kit may bring styles nobody uses)
  (scene.elements || []).filter((e) => e.type === "chart").forEach((e) => add(textStyle(scene, e)));
  (scene.elements || []).filter((e) => e.type === "text").forEach((e) => {
    const st = textStyle(scene, e);
    add(st);
    (runsOf(e) || []).forEach((r) => {
      if (r.family) add({ source: r.source, family: r.family, weight: r.weight || (r.b ? 700 : st.weight), italic: r.i || st.italic });
      else if (r.b || r.i || r.weight) add({ ...st, weight: r.weight || (r.b ? 700 : st.weight), italic: r.i || st.italic });
    });
  });
  if (!fams.size) return null;
  const parts = [...fams].map(([fam, set]) => {
    const axes = [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return "family=" + encodeURIComponent(fam).replace(/%20/g, "+") + ":ital,wght@" + axes.join(";");
  });
  return "https://fonts.googleapis.com/css2?" + parts.join("&") + "&display=swap";
}

function boxRules(e, W, H, ov = {}) {
  const b = { x: e.x, y: e.y, w: e.w, h: e.h, ...ov };
  // Stretched text is laid out in a narrower (or wider) box and scaled sideways about its centre to fill w.
  const st = e.type === "text" && e.stretch && Math.abs(e.stretch - 1) > 0.001 ? e.stretch : 1;
  if (st !== 1) { const inner = b.w / st; b.x += (b.w - inner) / 2; b.w = inner; }
  const r = [];
  if (e.type === "line") {
    const sw = e.strokeWidth ?? 2;
    r.push(`left:${num(b.x / W * 100)}%`, `top:calc(${num((b.y + b.h / 2) / H * 100)}% - ${num(sw / 2 / W * 100)}cqi)`,
      `width:${num(b.w / W * 100)}%`, `height:max(1px,${num(sw / W * 100)}cqi)`);
  } else {
    r.push(`left:${num(b.x / W * 100)}%`, `top:${num(b.y / H * 100)}%`, `width:${num(b.w / W * 100)}%`, `height:${num(b.h / H * 100)}%`);
  }
  return r;
}

function elementRules(scene, e, i) {
  const W = scene.canvas.width, H = scene.canvas.height;
  const r = boxRules(e, W, H);
  r.push(`z-index:${e.z ?? i + 1}`);
  if (e.rotate) r.push(`rotate:${num(e.rotate)}deg`);
  if (e.opacity !== undefined && e.opacity !== 1) r.push(`opacity:${num(e.opacity)}`, `--ha-o:${num(e.opacity)}`); // fades end at this, not 1
  if (e.blend && e.blend !== "normal" && BLENDS.includes(e.blend)) r.push(`mix-blend-mode:${e.blend}`);
  if (e.type === "text") {
    const s = textStyle(scene, e);
    const fam = s.family ? `"${cssVal(s.family).replace(/"/g, "")}",` : "";
    r.push(`font-family:${fam}${cssVal(s.fallback)}`, `font-weight:${cssVal(s.weight)}`, `font-style:${s.italic ? "italic" : "normal"}`,
      `font-size:${num(s.size / W * 100)}cqi`, `line-height:${num(s.lineHeight)}`, `color:${cssVal(s.color)}`,
      `text-align:${["left", "center", "right"].includes(e.align) ? e.align : "left"}`);
    if (s.letterSpacing) r.push(`letter-spacing:${num(s.letterSpacing)}em`);
    if (e.stretch && Math.abs(e.stretch - 1) > 0.001) r.push(`scale:${num(e.stretch)} 1`);
    if (e.nowrap) r.push("white-space:nowrap");
  } else if (e.type === "rect" || e.type === "ellipse") {
    if (e.fill) r.push(`background:${cssVal(e.fill)}`);
    if (e.strokeWidth && e.stroke) r.push(`border:${num(e.strokeWidth / W * 100)}cqi solid ${cssVal(e.stroke)}`);
    if (e.type === "ellipse") r.push("border-radius:50%");
    else if (e.radius) r.push(`border-radius:${num(e.radius / W * 100)}cqi`);
  } else if (e.type === "line") {
    r.push(`background:${cssVal(e.stroke || "#000")}`);
  } else if (e.type === "image") {
    r.push(`object-fit:${e.fit === "cover" ? "cover" : "contain"}`);
    const f = focusOf(e);
    if (f) r.push(`object-position:${num(f[0] * 100, 2)}% ${num(f[1] * 100, 2)}%`);
  }
  const a = e.animate;
  if (e.type === "chart") {
    // labels use the layer's type style (or its own font settings); sizes are set inside the chart drawing
    const s = textStyle(scene, e);
    const fam = s.family ? `"${cssVal(s.family).replace(/"/g, "")}",` : "";
    r.push(`font-family:${fam}${cssVal(s.fallback)}`, `font-weight:${cssVal(s.weight)}`, `color:${cssVal(e.chart?.ink || s.color || "#222222")}`);
  }
  if (a && a.name && ALL_ANIMATIONS.has(a.name) && !isBrush(e) && !LAYER_ONLY(a.name)) {
    r.push(`animation:ha-${a.name} ${num(a.duration ?? 1, 3)}s ${cssVal(a.easing || "ease")} ${num(a.delay ?? 0, 3)}s ${a.loop ? "infinite" : 1} both`);
    if (a.distance !== undefined) r.push(`--ha-d:${num(a.distance * 100, 2)}%`);
  }
  return r;
}

// focus: the point of the image ([x, y], fractions) that cropping keeps in view
const focusOf = (e) => (Array.isArray(e.focus) && e.focus.length === 2 && !(e.focus[0] === 0.5 && e.focus[1] === 0.5) ? e.focus : null);
const alignOf = (e) => { const f = focusOf(e) || [0.5, 0.5], a = (n) => (n < 0.34 ? "Min" : n > 0.66 ? "Max" : "Mid"); return `x${a(f[0])}Y${a(f[1])}`; };

// The brush reveal animates the mask path inside the image's SVG, not the layer itself
function brushRule(e) {
  const a = e.animate;
  return `animation:ha-brushIn ${num(a.duration ?? 1, 3)}s ${cssVal(a.easing || "ease")} ${num(a.delay ?? 0, 3)}s 1 both`;
}

// ---- brush path: points are fractions of the layer's box ([0,0] top-left, [1,1] bottom-right)
export const DEFAULT_BRUSH = { points: [[0, 0.5], [1, 0.5]], width: null, soft: 0.25 };
export function brushOf(e) {
  const b = e.brush || {};
  const drawn = Array.isArray(b.points) && b.points.length >= 2;
  const pts = drawn ? b.points : DEFAULT_BRUSH.points;
  // default size: a drawn path gets a brush about a fifth of the layer's width; the straight sweep covers the whole height
  const width = b.width > 0 ? b.width : drawn ? 0.22 : Math.min(1.5, (e.h / e.w) * 1.15);
  const soft = b.soft >= 0 ? Math.min(1, b.soft) : DEFAULT_BRUSH.soft;
  return { points: pts, width, soft };
}
// A smooth curve through the points (Catmull-Rom as cubic Béziers), in box units w × h
export function brushPathD(points, w, h) {
  const P = points.map(([x, y]) => [x * w, y * h]);
  const f = (n) => num(n, 2);
  let d = `M${f(P[0][0])},${f(P[0][1])}`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}
function brushImageHtml(e, cls, sid, out) {
  const w = num(e.w, 2), h = num(e.h, 2);
  const { points, width, soft } = brushOf(e);
  const sw = width * e.w, blur = soft * sw * 0.25;
  const id = `${sid}-${slug(e.id)}-brush`;
  const par = `${alignOf(e)} ${e.fit === "cover" ? "slice" : "meet"}`;
  const a11y = e.decorative ? ' aria-hidden="true"' : ` role="img" aria-label="${esc(e.alt)}"`;
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="${par}"${a11y}${out}>` +
    `<defs>${blur > 0 ? `<filter id="${id}-f" filterUnits="userSpaceOnUse" x="${-w}" y="${-h}" width="${3 * w}" height="${3 * h}"><feGaussianBlur stdDeviation="${num(blur, 2)}"/></filter>` : ""}` +
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="${-w}" y="${-h}" width="${3 * w}" height="${3 * h}">` +
    `<path class="ha-el ha-brush" pathLength="1" fill="none" stroke="#fff" stroke-width="${num(sw, 2)}" stroke-linecap="round" stroke-linejoin="round"${blur > 0 ? ` filter="url(#${id}-f)"` : ""} d="${brushPathD(points, e.w, e.h)}"/>` +
    `</mask></defs><image href="${esc(e.src)}" width="${w}" height="${h}" preserveAspectRatio="${par}" mask="url(#${id})"/></svg>`;
}

function layoutRules(scene, e, key) {
  const o = e[key];
  // phone: a layer not arranged there needs nothing — the desktop rules already scale it to the phone canvas
  if (!o && key === "m") return null;
  if (o?.hidden) return ["display:none"];
  const L = layoutCanvas(scene, key), f = layoutFallback(scene, key, e);
  // square: every layer is placed, and sized by the same amount as its box when not set
  const sw = o?.strokeWidth ?? (key === "s" && e.type === "line" ? (e.strokeWidth ?? 2) * f.k : null);
  const r = boxRules(sw != null ? { ...e, strokeWidth: sw } : e, L.width, L.height, { ...f, ...pick(o || {}, ["x", "y", "w", "h"]) });
  const size = o?.size ?? (key === "s" && e.type === "text" ? textStyle(scene, e).size * f.k : null);
  if (e.type === "text" && size) r.push(`font-size:${num(size / L.width * 100)}cqi`);
  if (key === "m" && e.type === "line" && o.strokeWidth) r.push(`height:max(1px,${num(o.strokeWidth / L.width * 100)}cqi)`);
  return r;
}

// inline = inside a heading wrapper, where only inline elements are valid HTML
function elementHtml(e, cls, inline = false, sid = "", chart = null) {
  const box = inline ? "span" : "div";
  const out = e.animate && OUT_ANIMATIONS.has(e.animate.name) ? " data-ha-out" : "";
  if (e.type === "chart") {
    const label = String(e.alt || "").trim() || chartSummary(e);
    return `<div class="${cls} ha-chart" role="figure" aria-label="${esc(label)}"${out}>${chart?.html || ""}</div>`;
  }
  if (e.type === "text") {
    const runs = runsOf(e);
    const body = runs ? runsHtml(runs) : esc(e.text).replace(/\r?\n/g, "<br>");
    const tag = e.tag || "p";
    if (tag === "decorative") return `<${box} class="${cls} ha-text" aria-hidden="true"${out}>${body}</${box}>`;
    return `<${tag} class="${cls} ha-text"${out}>${body}</${tag}>`;
  }
  if (isBrush(e) && !inline) return brushImageHtml(e, cls, sid, out);
  if (e.type === "image") {
    const alt = e.decorative ? "" : esc(e.alt);
    return `<img class="${cls}" src="${esc(e.src)}" alt="${alt}" decoding="async"${e.decorative ? ' aria-hidden="true"' : ""}${out}>`;
  }
  return `<${box} class="${cls}" aria-hidden="true"${out}></${box}>`;
}

/**
 * @param scene  scene JSON
 * @param opts   { runtimeCss, runtimeJs } — inline the shared runtime (default when given)
 *               { includeRuntime: false } — the story already carries it
 *               { embedSource: true } — include the scene JSON so the piece can be pasted back into the editor
 *               { allowInvalid: true } — render anyway (editor preview while the scene is half-made)
 *               { asColumn: true } — draw a full-screen piece as a plain canvas (editor preview)
 *               { fontInfo } — family → { weights, italic } for Google Fonts, so requests match what exists
 */
export function renderScene(source, opts = {}) {
  const { errors } = validate(source);
  if (errors.length && !opts.allowInvalid) throw new Error("Scene is invalid:\n- " + errors.join("\n- "));
  // groups become ordinary layers; the embedded source keeps them as groups
  let scene = source;
  try { scene = flattenGroups(source); } catch { /* half-made group in the editor: draw the rest */ scene = { ...source, elements: (source.elements || []).filter((e) => e.type !== "group") }; }
  if (!(scene.canvas?.width > 0 && scene.canvas?.height > 0)) return "";
  const sid = "ha-" + slug(scene.id);
  const S = `#${sid}`;
  const W = scene.canvas.width, H = scene.canvas.height;
  const els = scene.elements || [];
  const trig = { on: "view", threshold: 0.25, replay: true, ...(scene.trigger || {}) };

  const css = [];
  const bg = scene.canvas.background ? ";background:" + cssVal(scene.canvas.background) : "";
  // Full-screen pieces (fit cover/contain) fill the window's height and their block's width. The canvas is scaled to
  // cover it (edges may be cropped) or to fit inside it (bands of background), centred; the scene is then the
  // container that text sizes and positions are measured against. The editor previews them as a plain canvas (asColumn).
  const screen = isScreenFit(scene) && !opts.asColumn;
  const cname = sid.replace(/[^a-z0-9-]/gi, "");
  const fit = scene.canvas.fit === "contain" ? "min" : "max";
  const screenBox = (w, h) => `width:${fit}(100cqw,${num(100 * w / h, 4)}cqh)`;
  if (screen) {
    css.push(`${S}{height:100vh;height:100svh;container:${cname}/size;overflow:clip${bg}}`);
    css.push(`${S} .ha-scene{position:absolute;left:50%;top:50%;translate:-50% -50%;container-type:inline-size;${screenBox(W, H)}}`);
  }
  // --ha-u is one canvas unit, so movements written in canvas units (bounce, shake) scale with the piece
  css.push(`${S} .ha-scene{aspect-ratio:${num(W)}/${num(H)};--ha-u:${num(100 / W, 5)}cqi${bg}}`);
  // charts: drawn per layout (desktop, and phone when there is one) from the figures they carry
  const charts = new Map();
  els.filter((e) => e.type === "chart").forEach((e) => {
    const m = scene.mobile ? { ...layoutFallback(scene, "m", e), ...pick(e.m || {}, ["x", "y", "w", "h"]), hidden: !!e.m?.hidden, cw: scene.mobile.width } : null;
    charts.set(e.id, chartParts(scene, e, `${S} .ha-e-${slug(e.id)}`, { m }));
  });
  if (charts.size) css.push(CHART_CSS);
  els.forEach((e, i) => {
    if (charts.has(e.id)) css.push(charts.get(e.id).css);
    css.push(`${S} .ha-e-${slug(e.id)}{${elementRules(scene, e, i).join(";")}}`);
    if (e.type === "text") (runsOf(e) || []).forEach((r, n) => { const rr = runRules(r); if (rr.length) css.push(`${S} .ha-e-${slug(e.id)} .ha-r${n + 1}{${rr.join(";")}}`); });
    if (isBrush(e) && !HEADING_ROOTS.has(scene.root || "div")) css.push(`${S} .ha-e-${slug(e.id)} .ha-brush{${brushRule(e)}}`);
  });
  const Q = layoutCanvas(scene, "s");
  const previewSquare = opts.asColumn && opts.layout === "s" && Q; // editor: draw the square layout as a plain canvas
  const rulesFor = (key, L) => {
    const out = [`${S} .ha-scene{aspect-ratio:${num(L.width)}/${num(L.height)};--ha-u:${num(100 / L.width, 5)}cqi${screen ? ";" + screenBox(L.width, L.height) : ""}}`];
    els.forEach((e) => { const r = layoutRules(scene, e, key); if (r) out.push(`${S} .ha-e-${slug(e.id)}{${r.join(";")}}`); });
    // phone: swap to the chart drawn for the phone box
    if (key === "m") els.forEach((e) => { if (e.type === "chart" && !e.m?.hidden) out.push(`${S} .ha-e-${slug(e.id)} .ha-cv-d{display:none}${S} .ha-e-${slug(e.id)} .ha-cv-m{display:block}`); });
    return out.join("");
  };
  if (scene.mobile && !previewSquare) {
    // full screen: the phone layout is used whenever the screen is taller than it is wide (narrower than 3:4 when
    // there's a square layout, which takes the near-square shapes)
    const portrait = Q ? `(aspect-ratio < 3/4)` : "(orientation:portrait)";
    css.push(screen ? `@container ${cname} ${portrait}{${rulesFor("m", scene.mobile)}}` : `@container (max-width:${num((scene.mobile.below || 560) - 0.02, 2)}px){${rulesFor("m", scene.mobile)}}`);
  }
  if (previewSquare) css.push(rulesFor("s", Q));
  else if (Q && screen) css.push(`@container ${cname} (aspect-ratio >= 3/4) and (aspect-ratio <= 4/3){${rulesFor("s", Q)}}`);

  const include = opts.includeRuntime !== false && opts.runtimeCss && opts.runtimeJs;
  const root = scene.root || "div";
  const label = scene.label ? ` aria-label="${esc(scene.label)}"` : "";
  const attrs = [`class="ha"`, `id="${sid}"`, `data-ha-trigger="${trig.on === "load" ? "load" : "view"}"`];
  if (trig.on !== "load") {
    attrs.push(`data-ha-threshold="${num(trig.threshold, 2)}"`);
    if (!trig.replay) attrs.push(`data-ha-replay="off"`);
  }
  const lines = [];
  lines.push(`<!-- Fluke: ${esc(scene.title || scene.id)} -->`);
  const gf = googleFontsUrl(scene, opts.fontInfo);
  if (gf && opts.includeFonts !== false) lines.push(`<link rel="stylesheet" href="${esc(gf)}">`);
  lines.push(`<div ${attrs.join(" ")}>`);
  lines.push(`<style>${include ? opts.runtimeCss.trim() + "\n" : ""}${css.join("\n")}</style>`);
  lines.push(`<${root} class="ha-scene"${label}>`);
  els.forEach((e) => lines.push("  " + elementHtml(e, `ha-el ha-e-${slug(e.id)}${e.group ? ` ha-g-${slug(e.group)}` : ""}`, HEADING_ROOTS.has(root), sid, charts.get(e.id))));
  lines.push(`</${root}>`);
  if (opts.embedSource) lines.push(`<script type="application/json" data-ha-scene>${JSON.stringify(source).replace(/</g, "\\u003c")}</script>`);
  lines.push(`</div>`);
  if (include && trig.on !== "load") lines.push(`<script>${opts.runtimeJs.trim()}</script>`);
  return lines.join("\n");
}

// Pull the editable scene back out of a rendered piece (for "paste a piece to edit it").
export function extractScene(html) {
  const m = String(html).match(/<script type="application\/json" data-ha-scene>([\s\S]*?)<\/script>/);
  if (!m) return null;
  return JSON.parse(m[1]);
}

// ---------------------------------------------------------------- groups
// A group is another piece placed inside this one (editor: "Place a piece…"). It keeps a copy of that piece's layers
// in the piece's own canvas units ({ canvas, styles, elements }), plus a box (x, y, w, h) where it sits here and
// `start`, seconds added to every animation inside it. When drawn, its layers are mapped into its box and become
// ordinary layers (ids "group-layer", carrying `group`), so the HTML, CSS and runtime need nothing new.
const hasGroups = (els) => (els || []).some((e) => e?.type === "group");
const stackRank = (els) => els.map((e, i) => ({ e, z: e.z ?? i + 1, i })).sort((a, b) => a.z - b.z || a.i - b.i).map((x) => x.e);

function groupProblems(els, where = "") {
  const errors = [];
  (els || []).forEach((g, i) => {
    if (g?.type !== "group") return;
    const at = `${where}group ${g.id || "#" + (i + 1)}`;
    if (!g.id) errors.push(`${at}: needs an id`);
    for (const k of ["x", "y", "w", "h"]) if (typeof g[k] !== "number") errors.push(`${at}: ${k} must be a number`);
    if (!(g.canvas?.width > 0 && g.canvas?.height > 0)) errors.push(`${at}: canvas.width and canvas.height must be positive numbers`);
    if (!Array.isArray(g.elements)) errors.push(`${at}: needs elements`);
    else errors.push(...groupProblems(g.elements, at + " › "));
  });
  return errors;
}

// The group's layers, mapped into its box (desktop) and, when the scene has a phone layout, into its phone box
function expandGroup(scene, g) {
  const gc = g.canvas, inner = flattenGroups({ canvas: gc, styles: g.styles || {}, elements: g.elements || [] }).elements;
  const ranked = stackRank(inner);
  const sx = g.w / gc.width, sy = g.h / gc.height;
  const boxes = ["m", "s"].filter((key) => layoutCanvas(scene, key)).map((key) => {
    const b = groupBoxIn(scene, g, key);
    return { key, b, px: b.w / gc.width, py: b.h / gc.height, hidden: !!g[key]?.hidden };
  });
  const r = (n) => Math.round(n * 1000) / 1000;
  return inner.map((c) => {
    const k = { ...c, id: `${g.id}-${c.id}`, group: g.id, _rank: ranked.indexOf(c),
      x: r(g.x + c.x * sx), y: r(g.y + c.y * sy), w: r(c.w * sx), h: r(c.h * sy) };
    delete k.z; delete k.m; delete k.s;
    if (c.type === "text") {
      // the placed piece's type style travels with the text, sized to the group
      const st = textStyle({ styles: g.styles || {} }, c);
      delete k.style;
      Object.assign(k, pick(st, ["family", "source", "weight", "italic", "lineHeight", "letterSpacing", "color", "fallback"]), { size: r(st.size * sx) });
      if (k.family == null) delete k.family;
    }
    if (c.type === "chart") {
      const st = textStyle({ styles: g.styles || {} }, c);
      delete k.style;
      Object.assign(k, pick(st, ["family", "source", "weight", "color", "fallback"]));
      if (k.family == null) delete k.family;
      k.chart = { ...c.chart, size: r((c.chart?.size > 0 ? c.chart.size : gc.width * 0.02) * sx) };
    }
    if (c.strokeWidth != null) k.strokeWidth = r(c.strokeWidth * sx);
    if (c.radius != null) k.radius = r(c.radius * sx);
    if (c.animate) k.animate = { ...c.animate, delay: r((c.animate.delay || 0) + (g.start || 0)) };
    for (const { key, b, px, py, hidden } of boxes) {
      if (hidden) { k[key] = { hidden: true }; continue; }
      const o = k[key] = { x: r(b.x + c.x * px), y: r(b.y + c.y * py), w: r(c.w * px), h: r(c.h * py) };
      if (c.type === "text") o.size = r(textStyle({ styles: g.styles || {} }, c).size * px);
      if (c.type === "line") o.strokeWidth = r((c.strokeWidth ?? 2) * px);
    }
    return k;
  });
}

/** A placed piece's box in the phone layout: its own `m`, or else the desktop box scaled to the phone canvas
 *  KEEPING ITS PROPORTIONS (a 2560×1440 → 1440×2560 switch would otherwise stretch it and pull its layers apart),
 *  centred where the desktop box's centre lands. */
export function groupBoxIn(scene, g, key) {
  const L = layoutCanvas(scene, key), W = scene.canvas.width, H = scene.canvas.height, m = g[key] || {};
  const ratio = g.h / g.w;
  if (key === "s") { // the desktop design kept in proportion, so the piece's box already has its shape
    const f = layoutFallback(scene, key, g);
    const w = m.w ?? (m.h != null ? m.h / ratio : f.w), h = m.h ?? w * ratio;
    return { x: m.x ?? f.x + (f.w - w) / 2, y: m.y ?? f.y + (f.h - h) / 2, w, h };
  }
  const w = m.w ?? (m.h != null ? m.h / ratio : g.w * L.width / W);
  const h = m.h ?? w * ratio;
  return { x: m.x ?? (g.x + g.w / 2) * L.width / W - w / 2, y: m.y ?? (g.y + g.h / 2) * L.height / H - h / 2, w, h };
}
export const groupPhoneBox = (scene, g) => groupBoxIn(scene, g, "m");

/** The scene with every group replaced by its layers (reading order kept; stacking: a group's layers sit together at
 *  the group's place in the stack). Scenes without groups come back unchanged. */
export function flattenGroups(scene) {
  if (!hasGroups(scene?.elements)) return scene;
  const parts = new Map(scene.elements.map((e) => [e, e.type === "group" ? expandGroup(scene, e) : null]));
  let z = 0;
  for (const e of stackRank(scene.elements)) {
    const kids = parts.get(e);
    if (kids) stackRank(kids.map((k) => ({ ...k, z: k._rank + 1 }))).forEach((k) => { kids.find((x) => x.id === k.id).z = ++z; });
    else parts.set(e, [{ ...e, z: ++z }]);
  }
  const elements = scene.elements.flatMap((e) => parts.get(e)).map(({ _rank, ...k }) => k);
  return { ...scene, elements };
}

/** Group some of a scene's layers into one placed piece (the editor's "Group"). The group's box fits snugly round them
 *  (rotated layers by their turned outline) and its canvas is that box, one unit for one unit, so nothing moves or
 *  resizes; timings are kept (start 0). The group takes the front-most member's place in the stack and the first
 *  member's place in reading order, and gets a copy of the type styles its text uses.
 *  In a phone / square layout where any member was arranged, the group's box there is fitted round where they were
 *  (keeping the group's proportions); otherwise it follows the usual default.
 *  Returns { scene, group, between: ids stacked between the members (they'll now be behind or in front of all of
 *  them), arranged: layout names whose own arrangement is replaced by one box, sizes: true if phone/square text
 *  sizes were set on members (inside a group they scale with it instead) }. */
export function groupLayers(scene, ids, gid) {
  const members = (scene.elements || []).filter((e) => ids.includes(e.id));
  if (members.length < 2) throw new Error("Choose at least two layers to group");
  const r2 = (n) => Math.round(n * 100) / 100;
  const outline = (b, rot = 0) => {
    const a = (rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const w = b.w * c + b.h * s, h = b.w * s + b.h * c, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
  };
  const around = (os) => ({ l: Math.min(...os.map((o) => o.l)), t: Math.min(...os.map((o) => o.t)), r: Math.max(...os.map((o) => o.r)), b: Math.max(...os.map((o) => o.b)) });
  const box = around(members.map((e) => outline(e, e.type === "group" ? 0 : e.rotate)));
  const w = r2(box.r - box.l), h = r2(box.b - box.t);

  const order = stackRank(scene.elements);
  const ranks = members.map((e) => order.indexOf(e));
  const lo = Math.min(...ranks), hi = Math.max(...ranks);
  const between = order.slice(lo, hi + 1).filter((e) => !members.includes(e)).map((e) => e.id);
  const memberRank = stackRank(members);

  const styles = {};
  members.forEach((e) => { if (e.type === "text" && e.style && scene.styles?.[e.style]) styles[e.style] = structuredClone(scene.styles[e.style]); });
  const kids = members.map((e) => {
    const c = structuredClone(e);
    c.x = r2(e.x - box.l); c.y = r2(e.y - box.t); c.z = memberRank.indexOf(e) + 1;
    delete c.m; delete c.s;
    return c;
  });
  const group = { id: gid, type: "group", title: gid, x: r2(box.l), y: r2(box.t), w, h, canvas: { width: w, height: h }, styles, elements: kids };
  if (scene.kit?.id) group.kit = { id: scene.kit.id, label: scene.kit.label };

  const arranged = []; let sizes = false;
  for (const key of ["m", "s"]) {
    if (!layoutCanvas(scene, key) || !members.some((e) => e[key])) continue;
    if (members.some((e) => e.type === "text" && e[key]?.size != null)) sizes = true;
    if (members.every((e) => e[key]?.hidden)) { group[key] = { hidden: true }; continue; }
    arranged.push(key === "m" ? "phone" : "square");
    const where = around(members.filter((e) => !e[key]?.hidden).map((e) => {
      const b = e.type === "group" ? groupBoxIn(scene, e, key) : { ...layoutFallback(scene, key, e), ...pick(e[key] || {}, ["x", "y", "w", "h"]) };
      return outline(b, e.type === "group" ? 0 : e.rotate);
    }));
    const bw = where.r - where.l, bh = bw * h / w, cy = (where.t + where.b) / 2;
    group[key] = { x: r2(where.l), y: r2(cy - bh / 2), w: r2(bw), h: r2(bh) };
  }

  // reading order: the group where the first member was; stacking: where the front-most member was
  const first = scene.elements.findIndex((e) => members.includes(e));
  const elements = scene.elements.filter((e) => !members.includes(e));
  elements.splice(first, 0, group);
  const stack = order.filter((e) => !members.includes(e));
  stack.splice(hi - (ranks.length - 1), 0, group);
  const zs = new Map(stack.map((e, k) => [e, k + 1]));
  const out = elements.map((e) => (e === group ? { ...e, z: zs.get(e) } : { ...e, z: zs.get(e) }));
  return { scene: { ...scene, elements: out }, group: out.find((e) => e.id === gid), between, arranged, sizes };
}

/** When a group's animations run, in seconds from the start of the piece: { from, to } (null if nothing animates). */
export function groupSpan(g) {
  const kids = flattenGroups({ canvas: g.canvas, styles: g.styles || {}, elements: g.elements || [] }).elements.filter((c) => c.animate?.name);
  if (!kids.length) return null;
  const from = Math.min(...kids.map((c) => c.animate.delay || 0)), to = Math.max(...kids.map((c) => (c.animate.delay || 0) + (c.animate.duration ?? 1)));
  return { from: from + (g.start || 0), to: to + (g.start || 0) };
}
