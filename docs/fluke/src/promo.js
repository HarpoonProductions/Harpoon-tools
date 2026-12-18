// Fluke promo templates: a story's own assets (lead image, headline, logo) and the client's colours and fonts,
// poured into ready-made scenes for social posts and newsletters. One scene per format; export them with
// tools/export.mjs (or tools/promo.mjs, which does both).
//
// A story: {
//   id, headline, byline?, kicker?,              // kicker: the small line above the headline, e.g. "CavMag 36"
//   image, imageAlt?,                            // the lead image: an absolute URL
//   logo?: { src, alt?, aspect },                // aspect = width / height of the logo file
//   focus?, fit?, tone?                          // crop, frame and light/dark — see headlineScene
//   brand: { accent, ink?, darkInk?, paper?, bar?, headingFont, headingSource?, headingFallback?, bodyFont, bodySource?, fonts? }
// }
// brand.fonts: [{ family, src, weight? }] — font files the export should load (a story font that isn't on Google).

export const FORMATS = {
  landscape: { width: 1200, height: 630, use: "LinkedIn, X and Facebook link posts; newsletter headers" },
  square: { width: 1080, height: 1080, use: "Instagram and LinkedIn feed" },
  portrait: { width: 1080, height: 1350, use: "Instagram and LinkedIn feed (takes the most room)" },
  story: { width: 1080, height: 1920, use: "Instagram and LinkedIn stories, reels" },
};

export const TEMPLATES = ["headline"];

const r1 = (n) => Math.round(n * 10) / 10;

/** Text size that fits `chars` characters into at most `lines` lines of `w` units, capped at `max`. */
export function fitSize(chars, w, lines, max, perChar = 0.5) {
  return r1(Math.min(max, (w * lines) / (perChar * Math.max(chars, 1))));
}
export const linesAt = (chars, w, size, perChar = 0.5) => Math.max(1, Math.ceil((chars * perChar * size) / w));

// ---- what the template knows about the lead image: its size and a coarse colour grid (see tools/promo.mjs)
// image: { width, height, grid: [r, g, b, r, g, b, …] (n × n cells, row by row), n }

/** A setting that can differ by format: a plain value, or { default, landscape, square, portrait, story }. */
export const perFormat = (v, format) => (v && typeof v === "object" && !Array.isArray(v) ? v[format] ?? v.default : v);

/** The part of an image (fractions of it) a `cover` crop into a W × H box keeps, with the focus point held in view. */
export function coverWindow(iw, ih, W, H, focus = [0.5, 0.5]) {
  const s = Math.max(W / iw, H / ih), vw = W / (iw * s), vh = H / (ih * s);
  const x0 = (1 - vw) * focus[0], y0 = (1 - vh) * focus[1];
  return { x0, y0, x1: x0 + vw, y1: y0 + vh };
}

/** The mean colour of part of the grid ({x0, y0, x1, y1} in fractions of the image), as [r, g, b]. */
export function meanColour(img, rect) {
  const n = img.n, g = img.grid, sum = [0, 0, 0];
  let k = 0;
  const c0 = Math.max(0, Math.floor(rect.x0 * n)), c1 = Math.min(n, Math.max(c0 + 1, Math.ceil(rect.x1 * n)));
  const r0 = Math.max(0, Math.floor(rect.y0 * n)), r1 = Math.min(n, Math.max(r0 + 1, Math.ceil(rect.y1 * n)));
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) { const i = (r * n + c) * 3; sum[0] += g[i]; sum[1] += g[i + 1]; sum[2] += g[i + 2]; k++; }
  return sum.map((v) => Math.round(v / Math.max(k, 1)));
}
/** Perceived lightness 0–1 (WCAG relative luminance). */
export function luminance([r, g, b]) {
  const l = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b);
}
const hex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
const rgba = (h, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); const n = m ? parseInt(m[1], 16) : 0xffffff; return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
// light behind the words → dark ink. Lead images above about 0.5 luminance read as light (a mid grey is ~0.2).
export const LIGHT_AT = 0.5;

/** The "headline" template: the lead image full bleed with a shade towards the words, the client's bar and logo at
 *  the top, then the kicker, a rule, the headline and the byline building up in turn.
 *
 *  Story settings that can differ by format (see perFormat):
 *    focus: [x, y]        the part of the image to keep in view when it's cropped (default the centre)
 *    fit: "cover"|"width" cover fills the frame (default); width shows the whole width of the image under the bar and
 *                         carries on in its own colour below — for wide pictures in the tall story format
 *    tone: "auto"|"light"|"dark"  light puts dark ink on a pale shade. auto (default) reads it from the image, if known
 *  brand.darkInk (default #111111) and brand.paper (default #ffffff) are the ink and shade of the light tone.
 *
 *  opts: { image } what tools/promo.mjs found out about the lead image; { lines, size } the headline's measured
 *  line count and type size, so the words are stacked exactly (otherwise they're estimated). */
export function headlineScene(story, format = "square", opts = {}) {
  const F = FORMATS[format];
  if (!F) throw new Error(`Unknown format "${format}". Use one of: ${Object.keys(FORMATS).join(", ")}`);
  const W = F.width, H = F.height, short = Math.min(W, H);
  const b = story.brand || {};
  const img = opts.image || null;
  const accent = b.accent || "#ffffff";
  const pad = r1(short * 0.075);
  const tall = H / W > 1.2, wide = W / H > 1.5;
  const beside = wide && perFormat(story.fit, format) === "width" && !!img?.n; // landscape, picture beside the words
  const textW = r1(wide ? W * (beside ? 0.44 : 0.72) : W - 2 * pad);
  const barH = b.bar ? r1(short * (tall ? 0.085 : 0.1)) : 0;
  const focus = perFormat(story.focus, format) || [0.5, 0.5];

  const els = [];
  // the client's bar and logo across the top
  if (b.bar) els.push({ id: "bar", type: "rect", x: 0, y: 0, w: W, h: barH, fill: b.bar, animate: { name: "wipeInDown", delay: 0.2, duration: 0.5 } });
  if (story.logo?.src) {
    const lh = r1((barH || short * 0.1) * 0.5), lw = r1(lh * (story.logo.aspect || 4));
    els.push({ id: "logo", type: "image", src: story.logo.src, alt: story.logo.alt || "", decorative: !story.logo.alt, fit: "contain",
      x: r1((W - lw) / 2), y: r1(((barH || short * 0.1) - lh) / 2), w: lw, h: lh, animate: { name: "fadeIn", delay: 0.5, duration: 0.6 } });
  }

  // type sizes, worked out from the words so long headlines still fit (or measured, when tools/promo.mjs has)
  const head = story.headline || "";
  const maxLines = tall ? 4 : 3;
  const hSize = opts.size || fitSize(head.length, textW, maxLines, short * (wide ? 0.095 : 0.11), 0.68);
  const hLines = opts.lines || linesAt(head.length, textW, hSize, 0.68);
  const kSize = r1(short * 0.03), byW = textW, bySize = r1(short * 0.03);
  const hasBy = !!story.byline, hasK = !!story.kicker;

  // stack from the foot upwards (landscape: centred in the height below the bar)
  const gap = r1(short * 0.03);
  const ruleT = Math.max(3, r1(short * 0.006));
  const blockH = (hasK ? kSize * 1.3 + gap * 0.6 : 0) + ruleT + gap + hSize * 1.08 * hLines + (hasBy ? gap + bySize * 1.4 : 0);
  let y = wide ? r1(barH + (H - barH - blockH) / 2) : r1(H - pad - blockH);
  // the image's own frame: all of it (cover), or its whole width, set in the space between the bar and the words,
  // carrying on in its own colours above and below (width)
  let fit = perFormat(story.fit, format) || "cover";
  const zoom = perFormat(story.zoom, format) || 1;
  let imgBox = { x: 0, y: 0, w: W, h: H };
  const textTop = wide ? H : y;
  if (fit === "width" && img?.n) {
    if (wide) {
      // landscape: the picture beside the words, in the right-hand part of the frame below the bar
      const w = r1(W * 0.62);
      imgBox = { x: r1(W - w), y: barH, w, h: r1(H - barH) };
    } else {
      const w = r1(W * zoom), h = r1(w * img.height / img.width);
      const room = textTop - barH;
      if (h < H - barH) imgBox = { x: r1((W - w) * focus[0]), y: r1(barH + Math.max(0, (room - h) * 0.6)), w, h };
      else fit = "cover";
    }
  } else fit = "cover";
  // the colours the picture carries on in: above and below it, or (landscape) to its left
  const edge = (x0, y0, x1, y1) => meanColour(img, { x0, y0, x1, y1 });
  const top = fit === "width" ? (wide ? edge(0, 0, 0.06, 1) : edge(0, 0, 1, 0.06)) : null;
  const below = fit === "width" ? (wide ? top : edge(0, 0.94, 1, 1)) : null;

  // light or dark: what's behind the words decides
  let tone = perFormat(story.tone, format) || "auto";
  let measured = null;
  if (tone === "auto") {
    if (below) measured = luminance(below);
    else if (img?.n) {
      const v = coverWindow(img.width, img.height, W, H, focus);
      const fx = (a) => v.x0 + (v.x1 - v.x0) * a, fy = (a) => v.y0 + (v.y1 - v.y0) * a;
      const area = wide ? { x0: fx(0), y0: fy(barH / H), x1: fx(0.65), y1: fy(1) } : { x0: fx(0), y0: fy(Math.min(textTop / H, 0.7)), x1: fx(1), y1: fy(1) };
      measured = luminance(meanColour(img, area));
    }
    tone = measured !== null && measured > LIGHT_AT ? "light" : "dark";
  }
  const light = tone === "light";
  const ink = light ? b.darkInk || "#111111" : b.ink || "#ffffff";
  const paper = b.paper || "#ffffff";

  const back = [];
  if (fit === "width") back.push({ id: "fill", type: "rect", x: 0, y: 0, w: W, h: H, fill: wide ? hex(top) :
    `linear-gradient(180deg,${hex(top)} 0%,${hex(top)} ${r1((imgBox.y + imgBox.h * 0.2) / H * 100)}%,${hex(below)} ${r1((imgBox.y + imgBox.h * 0.8) / H * 100)}%,${hex(below)} 100%)` });
  back.push({ id: "image", type: "image", src: story.image, alt: story.imageAlt || "", decorative: !story.imageAlt, fit: "cover",
    ...imgBox, ...(focus[0] !== 0.5 || focus[1] !== 0.5 ? { focus } : {}), animate: { name: "fadeIn", delay: 0, duration: 1.2 } });
  if (fit === "width" && wide) {
    const fade = r1(imgBox.w * 0.35), tc = hex(top);
    back.push({ id: "shade", type: "rect", x: imgBox.x, y: imgBox.y, w: fade, h: imgBox.h,
      fill: `linear-gradient(90deg,${rgba(tc, 1)} 0%,${rgba(tc, 0)} 100%)`, animate: { name: "fadeIn", delay: 0.3, duration: 1 } });
  } else if (fit === "width") {
    // soften the picture's top and foot into its own colours
    const fade = r1(Math.min(imgBox.h * 0.3, short * 0.2)), tc = hex(top), fc = hex(below);
    if (imgBox.y > barH + 1) back.push({ id: "fade-top", type: "rect", x: 0, y: imgBox.y, w: W, h: fade,
      fill: `linear-gradient(180deg,${rgba(tc, 1)} 0%,${rgba(tc, 0)} 100%)`, animate: { name: "fadeIn", delay: 0.3, duration: 1 } });
    back.push({ id: "shade", type: "rect", x: 0, y: r1(imgBox.y + imgBox.h - fade), w: W, h: fade,
      fill: `linear-gradient(180deg,${rgba(fc, 0)} 0%,${rgba(fc, 1)} 100%)`, animate: { name: "fadeIn", delay: 0.3, duration: 1 } });
  } else {
    const c = light ? (a) => rgba(paper, a) : (a) => `rgba(0,0,0,${a})`;
    back.push({ id: "shade", type: "rect", x: 0, y: 0, w: W, h: H,
      fill: wide ? `linear-gradient(90deg,${c(light ? 0.9 : 0.82)} 0%,${c(light ? 0.72 : 0.55)} 55%,${c(light ? 0 : 0.05)} 100%)`
        : light ? `linear-gradient(180deg,${c(0)} 0%,${c(0)} ${r1(Math.max(0, textTop / H * 100 - 25))}%,${c(0.86)} ${r1(textTop / H * 100)}%,${c(0.94)} 100%)`
        : `linear-gradient(180deg,${c(0.1)} 0%,${c(0.1)} 38%,${c(0.85)} 100%)`,
      animate: { name: "fadeIn", delay: 0.3, duration: 1 } });
  }
  els.unshift(...back);

  const x = pad;
  if (hasK) {
    els.push({ id: "kicker", type: "text", tag: "p", text: story.kicker.toUpperCase(), x, y, w: textW, h: r1(kSize * 1.3),
      family: b.bodyFont, source: b.bodySource || "google", weight: 700, size: kSize, letterSpacing: 0.14, color: ink, nowrap: true,
      animate: { name: "fadeInUp", delay: 0.8, duration: 0.6, distance: 0.6 } });
    y = r1(y + kSize * 1.3 + gap * 0.6);
  }
  const ruleW = r1(short * 0.12);
  els.push({ id: "rule", type: "line", x, y, w: ruleW, h: ruleT, stroke: light ? b.darkAccent || accent : accent, strokeWidth: ruleT,
    animate: { name: "wipeInLeft", delay: 1.0, duration: 0.5 } });
  y = r1(y + ruleT + gap);
  els.push({ id: "headline", type: "text", tag: "h2", text: head, x, y, w: textW, h: r1(hSize * 1.08 * hLines),
    family: b.headingFont, source: b.headingSource || "story", fallback: b.headingFallback || "Georgia, serif",
    weight: b.headingWeight || 400, size: hSize, lineHeight: 1.05, color: ink,
    animate: { name: "fadeInUp", delay: 1.1, duration: 0.9, distance: 0.12, easing: "cubic-bezier(.2,.8,.2,1)" } });
  y = r1(y + hSize * 1.08 * hLines + gap);
  if (hasBy) els.push({ id: "byline", type: "text", tag: "p", text: story.byline, x, y, w: byW, h: r1(bySize * 1.4),
    family: b.bodyFont, source: b.bodySource || "google", weight: 400, size: bySize, color: ink, opacity: 0.9,
    animate: { name: "fadeIn", delay: 1.8, duration: 0.8 } });

  return {
    format: "harpoon-animate/1",
    id: `${story.id}-${format}`,
    title: `${head} – promo (${format})`,
    canvas: { width: W, height: H, background: below ? hex(below) : "#000000" },
    trigger: { on: "load" },
    promo: { template: "headline", format, story: story.id, tone, fit, ...(measured !== null ? { lightness: Math.round(measured * 100) / 100 } : {}),
      headline: { size: hSize, lines: hLines, maxLines, measured: !!opts.lines } },
    exportFonts: b.fonts || [],
    elements: els,
  };
}

export function promoScenes(story, { template = "headline", formats = Object.keys(FORMATS), image } = {}) {
  if (template !== "headline") throw new Error(`Unknown template "${template}". Use one of: ${TEMPLATES.join(", ")}`);
  return formats.map((f) => headlineScene(story, f, { image }));
}
