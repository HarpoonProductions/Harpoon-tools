// Fluke editor — Promo start: a social-media promo piece made from a story link.
// Reads the story page (Shorthand pages allow it) for the headline, lead image, byline and story fonts, takes the client's
// colours from a kit, then fills the promo template (src/promo.js) for one format. The browser does what tools/promo.mjs
// does on the command line: it reads the picture's colours and lays the headline out with the real fonts to stack it exactly.
// The video files (MP4, GIF, PNG) still come from tools/export.mjs: the Promo section in Scene settings gives the command.
import { headlineScene, FORMATS } from "../src/promo.js?v=678aa0c";

const LAST_KEY = "harpoon-animate-promo-last";
const $ = (s, r = document) => r.querySelector(s);
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "promo";
let api = null, built = false;
let form = null; // the story as the dialog has it

// ---------------------------------------------------------------- reading a story page
/** Headline, kicker, byline, lead image and story fonts from a published story page (Shorthand or similar). */
export async function readStory(url) {
  let r;
  try { r = await fetch(url, { mode: "cors" }); }
  catch { throw new Error(`${new URL(url).host} doesn't let other sites read its pages, so Fluke can't read this story. Fill in the boxes by hand.`); }
  if (!r.ok) throw new Error(`The story page answered ${r.status}`);
  return parseStory(await r.text(), r.url || url);
}
export function parseStory(html, url) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = (p) => doc.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.getAttribute("content")?.trim() || "";
  const abs = (u) => { try { return new URL(u, url).href; } catch { return ""; } };
  const title = meta("og:title") || meta("twitter:title") || doc.title.trim() || "";
  let parts = title.split(/\s+[|–—-]\s+/).map((s) => s.trim()).filter(Boolean);
  // HSE stories: the cover's own headline and kicker (and when a story has no title set, its only headline)
  const lines = (el) => (el ? el.innerHTML.split(/<br\s*\/?>/i).map((x) => x.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()).filter(Boolean) : []);
  const hse = doc.querySelector(".hse-cover__headline");
  let kicker = doc.querySelector(".hse-cover__kicker")?.textContent.trim() || "";
  if (hse) {
    const ls = lines(hse);
    // "Harpoon Productions presents<br>The 2026 Collection": the last line is the headline, any before it the kicker
    if (ls.length) parts = [ls.at(-1), kicker || ls.slice(0, -1).join(" ") || parts[1] || ""];
    kicker = parts[1];
  } else if (!parts.length) {
    const h = doc.querySelector("h1"); if (h) parts = [lines(h).join(" ")];
  }
  const image = abs(meta("og:image") || meta("twitter:image") || doc.querySelector(".hse-cover__bg-img, .hse-cover img")?.getAttribute("src") || "");
  // the lead image's alt text, if the page shows the same picture with one
  let imageAlt = "";
  const stem = (image.split("/").pop() || "").replace(/-\d+x\d+(?=\.)/, "").replace(/\.[a-z]+$/i, "");
  if (stem) for (const img of doc.querySelectorAll("img[alt]")) {
    if (((img.getAttribute("src") || "") + (img.getAttribute("srcset") || "") + (img.getAttribute("data-src") || "")).includes(stem) && img.alt.trim()) { imageAlt = img.alt.trim(); break; }
  }
  // byline: a Byline block, or a "Words: …" / "By …" line
  let byline = "";
  const by = doc.querySelector("[class*='Byline']:not(style)");
  if (by && by.textContent.trim().length < 80) byline = by.textContent.trim().replace(/^by\s+/i, "");
  if (!byline) for (const p of doc.querySelectorAll("p, span, div")) {
    if (p.children.length > 3) continue;
    const lines = p.innerHTML.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").split("\n");
    const hit = lines.map((l) => /^\s*(?:words|written by|by)\s*:?\s+([^\n]{2,60})$/i.exec(l.replace(/&nbsp;/g, " "))).find(Boolean);
    if (hit) { byline = hit[1].trim(); break; }
  }
  // the page's own fonts, and which ones its title and body text use
  const css = [...doc.querySelectorAll("style")].map((s) => s.textContent).join("\n");
  const fonts = [];
  for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const b = m[1];
    if (/font-style\s*:\s*italic/i.test(b)) continue;
    const fam = /font-family\s*:\s*([^;]+)/i.exec(b)?.[1].trim().replace(/^['"]|['"]$/g, "");
    const urls = [...b.matchAll(/url\((['"]?)([^'")]+)\1\)/g)].map((u) => u[2]);
    const src = urls.find((u) => /\.woff2(\?|$)/i.test(u)) || urls[0];
    const weight = parseInt(/font-weight\s*:\s*(\d+)/i.exec(b)?.[1] || "400", 10);
    if (fam && src && !fonts.some((f) => f.family === fam && f.weight === weight)) fonts.push({ family: fam, src: abs(src), weight });
  }
  const familyFor = (re) => {
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*font-family\s*:[^{}]*)\}/g)) {
      if (!re.test(m[1])) continue;
      const fam = /font-family\s*:\s*([^;}]+)/i.exec(m[2])[1].split(",")[0].trim().replace(/^['"]|['"]$/g, "");
      if (fonts.some((x) => x.family === fam)) return fam; // a font the page loads (skips inherit, var(…), system stacks)
    }
    return "";
  };
  // HSE pages carry their client's type tokens (the last one set wins: the client's file follows the base)
  const token = (name) => { const all = [...css.matchAll(new RegExp(`--hse-font-${name}\\s*:\\s*([^;}]+)`, "g"))]; return all.length ? all.at(-1)[1].split(",")[0].trim().replace(/^['"]|['"]$/g, "") : ""; };
  const tokenFonts = { display: token("display"), body: token("body") };
  const headingFont = tokenFonts.display || familyFor(/Theme-(StoryTitle|Title|Headline)/) || fonts[0]?.family || "";
  const bodyFont = tokenFonts.body || familyFor(/Theme-Byline/) || familyFor(/Theme-(Layer-BodyText|BodyText)/) || familyFor(/(^|\s|,)(body|p)\s*$/) || headingFont;
  // an HSE story names its client token set: the matching Fluke kit
  const kit = /css\/tokens-([a-z0-9][a-z0-9-]*)\.css/.exec(css)?.[1] || "";
  return { url, kit, tokenFonts: !!(tokenFonts.display || tokenFonts.body), headline: parts[0] || "", kicker: kicker || parts[1] || "", byline, image, imageAlt, description: meta("og:description"), fonts, headingFont, bodyFont };
}

// ---------------------------------------------------------------- the picture and the headline
/** The picture's size and a coarse colour grid (what tools/promo.mjs gets from ffmpeg). The grid needs the image's
 *  site to allow reading it; without that only the size is known and light/dark falls back to dark. */
export function analyseImage(src, n = 24, retry = true) {
  return new Promise((res) => {
    if (!src) return res(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const out = { width: img.naturalWidth, height: img.naturalHeight, n: 0, grid: [] };
      try {
        const mid = document.createElement("canvas"); mid.width = mid.height = n * 8;
        const m = mid.getContext("2d"); m.imageSmoothingQuality = "high"; m.drawImage(img, 0, 0, mid.width, mid.height);
        const c = document.createElement("canvas"); c.width = c.height = n;
        const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(mid, 0, 0, n, n);
        const d = x.getImageData(0, 0, n, n).data, grid = [];
        for (let i = 0; i < d.length; i += 4) grid.push(d[i], d[i + 1], d[i + 2]);
        out.n = n; out.grid = grid;
      } catch { /* the site doesn't allow reading the pixels */ }
      res(out);
    };
    img.onerror = () => {
      // a copy the browser already holds from a plain load can refuse a cross-site read: ask once more, fresh
      if (retry) return analyseImage(src + (src.includes("?") ? "&" : "?") + "fluke-read", n, false).then(res);
      // not readable across sites: load it plainly, just for its size
      const p = new Image();
      p.onload = () => res({ width: p.naturalWidth, height: p.naturalHeight, n: 0, grid: [] });
      p.onerror = () => res(null);
      p.src = src + (src.includes("?") ? "&" : "?") + "fluke-size";
    };
    img.src = src;
  });
}
const imageSize = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth / i.naturalHeight || null); i.onerror = () => res(null); i.src = src; });

/** A Google font's stylesheet, loaded once and waited for. */
function googleSheet(family, weight) {
  const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@${weight}&display=swap`;
  if (document.querySelector(`link[href="${CSS.escape(href)}"]`)) return Promise.resolve();
  return new Promise((res) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = () => res(); document.head.append(l); setTimeout(res, 4000); });
}
/** Story fonts (from the page) for the preview: declared once each. */
export function useFonts(fonts) {
  (fonts || []).forEach((f) => {
    const key = `${f.family}|${f.src}`;
    if (document.querySelector(`style[data-fluke-font="${CSS.escape(key)}"]`)) return;
    const s = document.createElement("style"); s.dataset.flukeFont = key;
    s.textContent = `@font-face{font-family:${JSON.stringify(f.family)};src:url(${JSON.stringify(f.src)});font-weight:${f.weight || 400};font-display:swap}`;
    document.head.append(s);
  });
}

/** The template filled for one format, with the headline laid out in this browser so its lines are counted, not guessed. */
export async function promoScene(story, format, image, render) {
  let scene = headlineScene(story, format, { image });
  if (!story.headline) return scene;
  const head = story.headline;
  const hl = scene.elements.find((e) => e.id === "headline");
  let got = [];
  if (hl.source === "google") await googleSheet(hl.family, hl.weight || 400); // so the measuring below has the real font
  try { got = await document.fonts.load(`${hl.weight || 400} 40px ${JSON.stringify(hl.family)}`, head || "A"); await document.fonts.ready; } catch { /* stand-in font */ }
  const box = document.createElement("div");
  box.style.cssText = `position:fixed;left:-30000px;top:0;width:${scene.canvas.width}px;visibility:hidden;pointer-events:none`;
  document.body.append(box);
  try {
    let size = scene.promo.headline.size;
    const max = scene.promo.headline.maxLines;
    for (let tries = 0; tries < 8; tries++) {
      const probe = { ...scene, id: scene.id + "-measure", elements: scene.elements.filter((e) => e.type === "text") };
      box.innerHTML = render(probe);
      const el = box.querySelector(".ha-e-headline"); if (!el) break;
      const r = document.createRange(); r.selectNodeContents(el);
      const lines = Math.max(1, new Set([...r.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top))).size);
      scene = headlineScene(story, format, { image, size, lines: Math.min(lines, max) });
      if (lines <= max) break;
      size = Math.round(size * 0.9 * 10) / 10; // too long for the frame: a size smaller, then measure again
      scene = headlineScene(story, format, { image, size, lines: max });
    }
  } finally { box.remove(); }
  // any face of the headline's font that arrived (the story's file, or the client kit's copy) counts
  scene.promo.fontLoaded = got.some((f) => f.status === "loaded") || [...document.fonts].some((f) => f.family.replace(/["']/g, "") === hl.family && f.status === "loaded");
  return scene;
}

/** Turn a finished promo story into the piece, keeping what made it so it can be remade in another format. */
export async function makePromo(story, format) {
  useFonts(story.brand?.fonts);
  const image = await analyseImage(story.image);
  const scene = await promoScene(story, format, image, api.render);
  scene.promo.input = JSON.parse(JSON.stringify(story));
  if (story.kit) scene.kit = { id: story.kit, ...(story.kitLabel ? { label: story.kitLabel } : {}) }; // its colours as swatches while adjusting
  scene.promo.readColours = !!image?.n;
  scene.promo.fontLoaded ??= true; // no headline: nothing to check
  return scene;
}

// ---------------------------------------------------------------- the dialog
const F = (label, input, help) => h("label", { class: "pf" }, h("span", {}, label), input, help ? h("small", { class: "helper" }, help) : null);
function inp(key, attrs = {}) {
  const el = h("input", { type: "text", ...attrs, "data-k": key });
  el.addEventListener("input", () => { set(key, el.type === "number" ? (el.value === "" ? undefined : +el.value) : el.value); if (key === "image") drawFocus(); });
  return el;
}
const get = (k) => k.split(".").reduce((o, p) => o?.[p], form);
function set(k, v) {
  const ps = k.split("."); let o = form;
  ps.slice(0, -1).forEach((p) => { o = o[p] ||= {}; });
  if (v === undefined || v === "") delete o[ps.at(-1)]; else o[ps.at(-1)] = v;
}
function fill() { // form → boxes
  document.querySelectorAll("#promoModal [data-k]").forEach((el) => {
    const v = get(el.dataset.k);
    if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? "";
  });
  const fams = [...new Set([...(form.brand?.fonts || []).map((f) => f.family), ...(form.kitFonts || [])])];
  $("#promoFonts").replaceChildren(...fams.map((f) => h("option", { value: f })));
  drawFocus();
}
function drawFocus() {
  const wrap = $("#promoFocus"), src = form.image;
  wrap.hidden = !src;
  if (!src) return;
  const img = $("img", wrap);
  if (img.dataset.src !== src) { // load it readable across sites (so the colour check can reuse it); plainly if the site refuses
    img.dataset.src = src; img.crossOrigin = "anonymous";
    img.onerror = () => { if (img.crossOrigin) { img.removeAttribute("crossorigin"); img.src = src; } };
    img.src = src;
  }
  const f = form.focus || [0.5, 0.5];
  $(".pf-dot", wrap).style.cssText = `left:${f[0] * 100}%;top:${f[1] * 100}%`;
}

async function readLink() {
  const url = $("#promoUrl").value.trim();
  if (!/^https?:\/\//i.test(url)) return api.toast("Paste the story's web address first");
  const btn = $("#promoRead"); btn.disabled = true; btn.textContent = "Reading…";
  try {
    const s = await readStory(url);
    const sameSite = form.url && new URL(form.url).host === new URL(s.url).host;
    Object.assign(form, { url: s.url, headline: s.headline, byline: s.byline, image: s.image, imageAlt: s.imageAlt });
    if (!sameSite || !form.kicker) form.kicker = s.kicker;
    delete form.focus;
    form.pageFonts = s.fonts.length > 0 || s.tokenFonts;
    if (!sameSite && !s.fonts.length && form.brand) { delete form.brand.fonts; delete form.brand.headingFont; delete form.brand.bodyFont; }
    if (s.tokenFonts && !s.fonts.length) { // fonts named by the page's tokens (Google Fonts, or the kit's own)
      form.brand = { ...(form.brand || {}), headingFont: s.headingFont, bodyFont: s.bodyFont };
    }
    if (s.fonts.length) {
      form.brand = { ...(form.brand || {}), fonts: s.fonts };
      if (!sameSite || !form.brand.headingFont) form.brand.headingFont = s.headingFont;
      if (!sameSite || !form.brand.bodyFont) form.brand.bodyFont = s.bodyFont;
    }
    useFonts(s.fonts);
    fill();
    if (s.kit && s.kit !== form.kit) { // HSE stories name their client kit
      const sel = document.querySelector("#promoModal [data-k=kit]");
      if (sel && [...sel.options].some((o) => o.value === s.kit)) { sel.value = s.kit; await chooseKit(s.kit); }
    }
    api.toast(`Read “${s.headline}”${s.byline ? "" : " — no byline found"}${s.imageAlt ? "" : " — add the picture's alt text"}`, 3000);
  } catch (e) { api.toast(e.message, 4000); }
  finally { btn.disabled = false; btn.textContent = "Read story"; }
}

async function chooseKit(id) {
  const changed = id !== form.kit;
  form.kit = id || undefined;
  if (!id) return;
  try {
    const k = await api.loadKit(id);
    const sw = (t) => k.swatches.find((s) => s.token === t)?.hex;
    form.brand = { ...(form.brand || {}) };
    if (sw("accent")) form.brand.accent = form.brand.bar = sw("accent");
    if (sw("ink")) form.brand.darkInk = sw("ink");
    form.kitFonts = [k.fonts.display.family, k.fonts.body.family].filter(Boolean);
    form.kitLabel = k.label;
    api.loadKitFonts(k); // the kit's own copies stand in when the story's site won't share its font files
    // a different client: its fonts (unless this story's page has its own) and its logo replace the last client's
    if (!form.pageFonts && (changed || !form.brand.headingFont)) { form.brand.fonts = []; form.brand.headingFont = k.fonts.display.family; form.brand.bodyFont = k.fonts.body.family; }
    if (changed || !form.logo?.src) { if (k.logo) form.logo = { src: k.logo, alt: k.label }; else delete form.logo; }
    fill();
  } catch (e) { api.toast(`Couldn't load that kit: ${e.message}`); }
}

// what the template needs from the form: font sources, the logo's shape, an id
async function storyFromForm() {
  const s = JSON.parse(JSON.stringify(form));
  s.id = slug(s.headline);
  const b = (s.brand ||= {});
  const storyFams = new Set((b.fonts || []).map((f) => f.family));
  const source = (fam) => (storyFams.has(fam) ? "story" : api.googleFont(fam) ? "google" : "story");
  if (b.headingFont) { b.headingSource = source(b.headingFont); b.headingFallback ||= "Helvetica, Arial, sans-serif"; }
  if (b.bodyFont) b.bodySource = source(b.bodyFont);
  b.fonts = (b.fonts || []).filter((f) => f.family === b.headingFont || f.family === b.bodyFont);
  if (!b.barOn) delete b.bar; else b.bar = b.accent;
  if (s.logo?.src) s.logo.aspect = (await imageSize(s.logo.src)) || s.logo.aspect || 4; else delete s.logo;
  delete s.kitFonts; delete s.pageFonts;
  return s;
}

async function make() {
  if (!form.headline?.trim()) return api.toast("The promo needs a headline");
  if (!form.image) return api.toast("Choose the lead image (or read it from the story link)");
  const format = document.querySelector("#promoModal [name=promoFormat]:checked")?.value || "square";
  const btn = $("#promoMake"); btn.disabled = true; btn.textContent = "Making…";
  try {
    const story = await storyFromForm();
    const scene = await makePromo(story, format);
    api.store.set(LAST_KEY, JSON.stringify(story));
    api.closeModals();
    api.setScene(scene);
    const notes = [];
    if (!scene.promo.readColours && !story.tone) notes.push("the picture's site wouldn't let Fluke read its colours, so it assumes a dark picture — choose Light under Change story or look if it isn't");
    if (!scene.promo.fontLoaded) notes.push(`“${story.brand.headingFont}” didn't load here, so the headline is spaced for a stand-in font — check the line breaks in the video files`);
    api.toast(`${FORMATS[format].width} × ${FORMATS[format].height} promo made${notes.length ? " — " + notes.join("; ") : ""}`, notes.length ? 7000 : 2500);
  } catch (e) { api.toast(e.message, 4000); }
  finally { btn.disabled = false; btn.textContent = "Make promo"; }
}

function build() {
  if (built) return; built = true;
  const kitSel = h("select", { "data-k": "kit" }, h("option", { value: "" }, "No kit — set colours below"));
  kitSel.addEventListener("change", () => chooseKit(kitSel.value));
  api.loadRegistry().then((sets) => sets.forEach((k) => kitSel.append(h("option", { value: k.id }, k.label || k.id)))).then(() => { kitSel.value = form?.kit || ""; }).catch(() => {});
  const tone = h("select", { "data-k": "tone" }, ...[["", "Decide from the picture"], ["dark", "Dark — light words on a dark shade"], ["light", "Light — dark words on a pale shade"]].map(([v, l]) => h("option", { value: v }, l)));
  tone.addEventListener("change", () => set("tone", tone.value));
  const fit = h("select", { "data-k": "fit" }, h("option", { value: "" }, "Fill the frame (crop)"), h("option", { value: "width" }, "Show its whole width (wide pictures)"));
  fit.addEventListener("change", () => set("fit", fit.value));
  const barOn = h("input", { type: "checkbox", "data-k": "brand.barOn" });
  barOn.addEventListener("change", () => set("brand.barOn", barOn.checked || undefined));
  const pick = (target) => h("button", { type: "button", class: "secondary mini", onclick: () => api.openUploader({ promo: target }) }, "Choose…");
  const focusBox = h("div", { class: "pf-focus", id: "promoFocus", title: "Click the part of the picture to keep in view when it's cropped" },
    h("img", { alt: "" }), h("span", { class: "pf-dot" }));
  focusBox.addEventListener("click", (ev) => {
    const r = $("img", focusBox).getBoundingClientRect();
    form.focus = [Math.round(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * 100) / 100, Math.round(Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) * 100) / 100];
    drawFocus();
  });
  const modal = h("div", { class: "modal", id: "promoModal", "aria-hidden": "true" },
    h("div", { class: "modal__box", role: "dialog", "aria-modal": "true", "aria-labelledby": "promoTitle" },
      h("div", { class: "modal__head" }, h("h2", { id: "promoTitle" }, "Promo for social media"), h("button", { type: "button", class: "secondary mini", onclick: () => api.closeModals() }, "Cancel")),
      h("div", { class: "modal__body promo-form" },
        h("p", { class: "helper" }, "Makes an animated promo from a story: its picture, headline and byline in the client's colours and fonts. One format at a time — the Promo section in Scene settings remakes it in the others and gives you the video files."),
        h("section", {}, h("h3", {}, "Story"),
          h("div", { class: "link-row" }, h("input", { type: "url", id: "promoUrl", placeholder: "https://… the published story", "aria-label": "Story link",
            onkeydown: (ev) => { if (ev.key === "Enter") readLink(); } }),
            h("button", { type: "button", class: "primary", id: "promoRead", onclick: readLink }, "Read story")),
          h("p", { class: "helper" }, "Fills the boxes below from the page. Change anything you like."),
          F("Headline", inp("headline")),
          h("div", { class: "grid2" }, F("Kicker (small line above)", inp("kicker", { placeholder: "e.g. Portico Winter 2026/27" })), F("Byline", inp("byline", { placeholder: "optional" })))),
        h("section", {}, h("h3", {}, "Picture"),
          h("div", { class: "link-row" }, inp("image", { type: "url", placeholder: "Lead image link", "aria-label": "Lead image link" }), pick("image")),
          F("Alt text", inp("imageAlt", { placeholder: "What the picture shows (leave empty if it's decoration)" })),
          focusBox,
          h("p", { class: "helper" }, "Click the picture on the part that must stay in view when it's cropped."),
          h("div", { class: "grid2" }, F("Picture", fit), F("Zoom (whole-width pictures)", inp("zoom", { type: "number", step: "0.05", min: "1", placeholder: "1" })))),
        h("section", {}, h("h3", {}, "Client look"),
          F("Client kit", kitSel),
          h("div", { class: "grid3" }, F("Accent", inp("brand.accent", { type: "text", placeholder: "#30D6FF" })), F("Words on dark", inp("brand.ink", { placeholder: "#FFFFFF" })), F("Words on light", inp("brand.darkInk", { placeholder: "#111111" }))),
          h("label", { class: "pf-check" }, barOn, " Accent bar across the top (with the logo)"),
          h("div", { class: "link-row" }, inp("logo.src", { type: "url", placeholder: "Logo link (optional)", "aria-label": "Logo link" }), pick("logo")),
          h("div", { class: "grid2" }, F("Headline font", inp("brand.headingFont", { list: "promoFonts" })), F("Kicker and byline font", inp("brand.bodyFont", { list: "promoFonts" }))),
          h("datalist", { id: "promoFonts" }),
          F("Light or dark", tone)),
        h("section", {}, h("h3", {}, "Format"),
          h("div", { class: "pf-formats" }, ...Object.entries(FORMATS).map(([k, f], i) =>
            h("label", {}, h("input", { type: "radio", name: "promoFormat", value: k, checked: i === 1 ? "" : null }),
              h("strong", {}, `${k[0].toUpperCase() + k.slice(1)} ${f.width}×${f.height}`), h("small", {}, f.use)))))),
      h("div", { class: "modal__foot" }, h("button", { type: "button", class: "primary", id: "promoMake", onclick: make }, "Make promo"))));
  modal.addEventListener("click", (e) => { if (e.target === modal) api.closeModals(); });
  document.body.append(modal);
}

/** Open the dialog: blank (remembering the last client's look), or filled from a promo piece to change or remake it. */
export function openPromo(a, { story = null, format = null } = {}) {
  api = a; build();
  let last = null; try { last = JSON.parse(api.store.get(LAST_KEY) || "null"); } catch { /* none */ }
  form = story ? JSON.parse(JSON.stringify(story))
    : last ? { kit: last.kit, kicker: last.kicker, logo: last.logo, url: last.url, brand: { ...last.brand, fonts: last.brand?.fonts }, tone: undefined }
    : { brand: { barOn: true } };
  if (form.brand?.bar) form.brand.barOn = true;
  useFonts(form.brand?.fonts);
  $("#promoUrl").value = story?.url || "";
  if (format) { const r = document.querySelector(`#promoModal [name=promoFormat][value="${format}"]`); if (r) r.checked = true; }
  fill();
  const k = document.querySelector("#promoModal [data-k=kit]"); if (k) k.value = form.kit || "";
  api.openModal("#promoModal");
  $("#promoUrl").focus();
}
/** A picture chosen in Harpoon Upload for the dialog. */
export function promoPicked(target, url) {
  if (!form) return;
  if (target === "image") { form.image = url; delete form.focus; }
  if (target === "logo") form.logo = { ...(form.logo || {}), src: url };
  fill();
}
/** Remake a promo piece in another format, from what made it. */
export async function remake(a, scene, format) {
  api = a;
  return makePromo(scene.promo.input, format);
}

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
  }
  kids.flat().forEach((k) => k != null && el.append(k));
  return el;
}
