// Fluke editor — client kits, read from the HSE token system.
// The Token Generator publishes each client's brand tokens to the harpoon-story-engine repo:
//   tokens/registry.json      list of token sets
//   css/tokens.css            platform base values
//   css/tokens-{id}.css       the client's overrides (canonical brand identity across Harpoon products)
// That repo is private, so Fluke reads them through the Token Generator's read-only /api/kits endpoints (which hold
// the GitHub key and leave out licensed font files). Edit time only: pieces never load anything from here.

// kept for parsing token files and tests; nothing is fetched from it any more
export const HSE_RAW = "https://raw.githubusercontent.com/HarpoonProductions/harpoon-story-engine/main/";
export const KITS_API = (() => {
  try { // local testing only: ?kits=http://localhost:3002
    const q = new URLSearchParams(location.search).get("kits");
    if (q && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return new URL(q).origin;
  } catch { /* not in a browser */ }
  return "https://harpoon-token-generator.onrender.com";
})();

const cache = new Map();
let registryPromise = null;

// The Token Generator sleeps when idle and takes up to a minute to wake: remember kits in this browser, use the
// remembered copy if the service can't be reached, and tell the editor when a load is slow.
const STORE = "fluke-kits-cache-v1";
const remember = (key, value) => { try { const all = JSON.parse(localStorage.getItem(STORE) || "{}"); all[key] = value; localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* storage off */ } };
const recall = (key) => { try { return JSON.parse(localStorage.getItem(STORE) || "{}")[key] ?? null; } catch { return null; } };
async function fromKitsApi(path, key) {
  const slow = setTimeout(() => { try { dispatchEvent(new CustomEvent("fluke:kits-slow")); } catch { /* not in a browser */ } }, 3000);
  try {
    const r = await fetch(KITS_API + path);
    if (!r.ok) { let m = `${r.status}`; try { m = (await r.json()).error || m; } catch { /* not JSON */ } throw new Error(m); }
    const j = await r.json();
    remember(key, j);
    return j;
  } catch (e) {
    const old = recall(key);
    if (old) return old; // the copy from last time is better than nothing
    throw e;
  } finally { clearTimeout(slow); }
}

export function loadRegistry() {
  registryPromise ||= fromKitsApi("/api/kits", "registry")
    .then((j) => j.token_sets || [])
    .catch((e) => { registryPromise = null; throw e; });
  return registryPromise;
}

// --hse-* custom properties declared in :root blocks
export function parseTokens(css) {
  const out = {};
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const block of noComments.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const m of block[1].matchAll(/--hse-([a-z0-9-]+)\s*:\s*([^;]+);/gi)) out[m[1]] = m[2].trim();
  }
  return out;
}
export function fontFaces(css, base = HSE_RAW) {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...noComments.matchAll(/@font-face\s*\{[^}]*\}/g)].map((m) => m[0].replace(/url\((['"]?)([^'")]+)\1\)/g, (all, q, u) => {
    if (/^(https?:|data:)/.test(u)) return all;
    // token CSS is inlined into story pages, so plain relative paths are relative to the repo root
    return `url('${new URL(u.replace(/^\.\.\//, ""), base).href}')`;
  }));
}
// "'Montserrat', Arial, sans-serif" → { family: "Montserrat", fallback: "Arial, sans-serif" }
export function splitStack(stack) {
  const parts = String(stack || "").split(",").map((s) => s.trim()).filter(Boolean);
  const first = (parts.shift() || "").replace(/^['"]|['"]$/g, "");
  return { family: first, fallback: parts.join(", ") || "system-ui, sans-serif" };
}
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const fullHex = (v) => { v = v.trim(); if (!HEX.test(v)) return null; if (v.length === 4) v = "#" + [...v.slice(1)].map((c) => c + c).join(""); return v.toUpperCase(); };
const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

const SWATCHES = [["accent", "Accent"], ["accent-2", "Accent 2"], ["ink", "Ink"], ["ink-2", "Ink 2"], ["ink-3", "Ink 3"],
  ["warm", "Warm"], ["warm-2", "Warm 2"], ["warm-3", "Warm 3"]];

export async function loadKit(id) {
  if (cache.has(id)) return cache.get(id);
  const p = (async () => {
    if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(id)) throw new Error(`No token set called “${id}”`);
    const kit = await fromKitsApi(`/api/kits/${id}`, `kit:${id}`);
    const entry = kit.entry || {};
    const baseCss = kit.base || "", clientCss = kit.css || "";
    const t = { ...parseTokens(baseCss), ...parseTokens(clientCss) };
    const swatches = SWATCHES.map(([token, name]) => ({ token, name, hex: fullHex(t[token] || "") })).filter((s) => s.hex);
    const display = splitStack(t["font-display"]), body = splitStack(t["font-body"]);
    const gf = entry.google_fonts_url || "";
    const inGoogle = (fam) => !!fam && gf.includes("family=" + encodeURIComponent(fam).replace(/%20/g, "+"));
    return {
      id, label: entry.label, description: entry.description, logo: entry.logo_url ? KITS_API + entry.logo_url : null, googleFontsUrl: gf || null,
      swatches, tokens: t, fonts: { display, body },
      fontSource: (fam) => (inGoogle(fam) ? "google" : "story"),
      fontFaces: fontFaces(clientCss),
      weights: { light: num(t["font-weight-light"], 300), normal: num(t["font-weight-normal"], 400), medium: num(t["font-weight-medium"], 500), bold: num(t["font-weight-bold"], 700) },
      leading: { tight: num(t["leading-tight"], 1.1), heading: num(t["leading-heading"], 1.15), snug: num(t["leading-snug"], 1.4) },
      tracking: num(t["tracking-sm"], 0.14),
    };
  })();
  cache.set(id, p);
  p.catch(() => cache.delete(id));
  return p;
}

// Type styles built from a kit, in canvas units for a 1000-wide canvas (scaled for other widths)
export function kitStyles(kit, canvasWidth = 1000) {
  const k = canvasWidth / 1000;
  const ink = kit.swatches.find((s) => s.token === "ink"), accent = kit.swatches.find((s) => s.token === "accent");
  const colour = (sw, dflt) => (sw ? `var(--hse-${sw.token}, ${sw.hex})` : dflt);
  const face = (f) => ({ family: f.family, source: kit.fontSource(f.family), fallback: f.fallback });
  const r = (n) => Math.round(n * k * 10) / 10;
  return {
    display: { ...face(kit.fonts.display), weight: kit.weights.bold, size: r(72), lineHeight: kit.leading.tight, color: colour(ink, "#000000") },
    heading: { ...face(kit.fonts.display), weight: kit.weights.bold, size: r(48), lineHeight: kit.leading.heading, color: colour(ink, "#000000") },
    body: { ...face(kit.fonts.body), weight: kit.weights.normal, size: r(28), lineHeight: kit.leading.snug, color: colour(ink, "#000000") },
    caption: { ...face(kit.fonts.body), weight: kit.weights.medium, size: r(20), lineHeight: kit.leading.snug, color: colour(ink, "#000000") },
    kicker: { ...face(kit.fonts.body), weight: kit.weights.bold, size: r(18), lineHeight: 1.2, letterSpacing: kit.tracking, color: colour(accent, "#000000") },
  };
}

// Make the kit's fonts show in the editor preview (Google link + any @font-face the token file carries)
const loadedFonts = new Set();
export function loadKitFonts(kit) {
  if (loadedFonts.has(kit.id)) return;
  loadedFonts.add(kit.id);
  if (kit.googleFontsUrl) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = kit.googleFontsUrl; document.head.append(l);
  }
  if (kit.fontFaces.length) {
    const s = document.createElement("style"); s.dataset.kit = kit.id; s.textContent = kit.fontFaces.join("\n"); document.head.append(s);
  }
}
