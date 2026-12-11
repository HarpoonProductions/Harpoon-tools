// Fluke promo templates: a story's own assets (lead image, headline, logo) and the client's colours and fonts,
// poured into ready-made scenes for social posts and newsletters. One scene per format; export them with
// tools/export.mjs (or tools/promo.mjs, which does both).
//
// A story: {
//   id, headline, byline?, kicker?,              // kicker: the small line above the headline, e.g. "CavMag 36"
//   image, imageAlt?,                            // the lead image: an absolute URL
//   logo?: { src, alt?, aspect },                // aspect = width / height of the logo file
//   brand: { accent, ink?, bar?, headingFont, headingSource?, headingFallback?, bodyFont, bodySource?, fonts? }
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

/** The "headline" template: the lead image full bleed, darkened towards the foot, the client's bar and logo at the
 *  top, then the kicker, a rule, the headline and the byline building up in turn. */
export function headlineScene(story, format = "square") {
  const F = FORMATS[format];
  if (!F) throw new Error(`Unknown format "${format}". Use one of: ${Object.keys(FORMATS).join(", ")}`);
  const W = F.width, H = F.height, short = Math.min(W, H);
  const b = story.brand || {};
  const accent = b.accent || "#ffffff", ink = b.ink || "#ffffff";
  const pad = r1(short * 0.075);
  const tall = H / W > 1.2, wide = W / H > 1.5;
  const textW = r1(wide ? W * 0.72 : W - 2 * pad);

  const els = [];
  els.push({ id: "image", type: "image", src: story.image, alt: story.imageAlt || "", decorative: !story.imageAlt, fit: "cover",
    x: 0, y: 0, w: W, h: H, animate: { name: "fadeIn", delay: 0, duration: 1.2 } });
  els.push({ id: "shade", type: "rect", x: 0, y: 0, w: W, h: H,
    fill: wide ? "linear-gradient(90deg,rgba(0,0,0,.82) 0%,rgba(0,0,0,.55) 55%,rgba(0,0,0,.05) 100%)"
               : "linear-gradient(180deg,rgba(0,0,0,.1) 0%,rgba(0,0,0,.1) 38%,rgba(0,0,0,.85) 100%)",
    animate: { name: "fadeIn", delay: 0.3, duration: 1 } });

  // the client's bar and logo across the top
  const barH = r1(short * (tall ? 0.085 : 0.1));
  if (b.bar) els.push({ id: "bar", type: "rect", x: 0, y: 0, w: W, h: barH, fill: b.bar, animate: { name: "wipeInDown", delay: 0.2, duration: 0.5 } });
  if (story.logo?.src) {
    const lh = r1(barH * 0.5), lw = r1(lh * (story.logo.aspect || 4));
    els.push({ id: "logo", type: "image", src: story.logo.src, alt: story.logo.alt || "", decorative: !story.logo.alt, fit: "contain",
      x: r1((W - lw) / 2), y: r1((barH - lh) / 2), w: lw, h: lh, animate: { name: "fadeIn", delay: 0.5, duration: 0.6 } });
  }

  // type sizes, worked out from the words so long headlines still fit
  const head = story.headline || "";
  const maxLines = tall ? 4 : 3;
  const hSize = fitSize(head.length, textW, maxLines, short * (wide ? 0.095 : 0.11), 0.68);
  const hLines = linesAt(head.length, textW, hSize, 0.68);
  const kSize = r1(short * 0.03), byW = textW, bySize = r1(short * 0.03);
  const hasBy = !!story.byline, hasK = !!story.kicker;

  // stack from the foot upwards (landscape: centred in the height below the bar)
  const gap = r1(short * 0.03);
  const blockH = (hasK ? kSize * 1.3 + gap : 0) + gap * 0.6 + hSize * 1.08 * hLines + (hasBy ? gap + bySize * 1.4 : 0);
  let y = wide ? r1(barH + (H - barH - blockH) / 2) : r1(H - pad - blockH);
  const x = pad;
  if (hasK) {
    els.push({ id: "kicker", type: "text", tag: "p", text: story.kicker.toUpperCase(), x, y, w: textW, h: r1(kSize * 1.3),
      family: b.bodyFont, source: b.bodySource || "google", weight: 700, size: kSize, letterSpacing: 0.14, color: ink, nowrap: true,
      animate: { name: "fadeInUp", delay: 0.8, duration: 0.6, distance: 0.6 } });
    y = r1(y + kSize * 1.3 + gap * 0.6);
  }
  const ruleW = r1(short * 0.12), ruleT = Math.max(3, r1(short * 0.006));
  els.push({ id: "rule", type: "line", x, y, w: ruleW, h: ruleT, stroke: accent, strokeWidth: ruleT,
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
    canvas: { width: W, height: H, background: "#000000" },
    trigger: { on: "load" },
    promo: { template: "headline", format, story: story.id },
    exportFonts: b.fonts || [],
    elements: els,
  };
}

export function promoScenes(story, { template = "headline", formats = Object.keys(FORMATS) } = {}) {
  if (template !== "headline") throw new Error(`Unknown template "${template}". Use one of: ${TEMPLATES.join(", ")}`);
  return formats.map((f) => headlineScene(story, f));
}
