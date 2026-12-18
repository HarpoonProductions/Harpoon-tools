# Fluke — scene format (v1)

*(Fluke was called Fluke; the format id stays `harpoon-animate/1`.)*

A **scene** is one animated piece (a quotebox, an animated title, a stat panel…). It is stored as JSON
(the editable source, kept in the library) and rendered to plain HTML that is pasted into the story.
Readers only ever receive the rendered HTML — nothing is fetched at read time.

```jsonc
{
  "format": "harpoon-animate/1",
  "id": "ardalan-quote",               // used to scope CSS: #ha-ardalan-quote
  "title": "UCL Winter Giving – Ardalan quote",
  "root": "figure",                    // "div" (default) | "figure" | "section" | "header" | "h1" | "h2" | "h3"
  "label": null,                       // optional aria-label for the whole piece

  "canvas": { "width": 1000, "height": 543, "background": null,   // background null = transparent
              "fit": "column" },                               // "column" (default) | "contain" | "cover" — see below
  "mobile": { "below": 560, "width": 375, "height": 520 },   // optional phone layout (see below)
  "page": "#F4EFE6",                   // editor only: the story's page colour, shown behind the preview

  "trigger": { "on": "view", "threshold": 0.25, "replay": true },  // "view" | "load"

  "styles": {                          // type presets: how text LOOKS (not what it IS)
    "quote": { "family": "UCL Sans", "source": "story", "weight": 600, "size": 56.8, "lineHeight": 1.2, "color": "#000000" }
  },

  "elements": [ /* in READING ORDER — this is the order screen readers follow */ ]
}
```

## Units and responsiveness
All positions and sizes are in **canvas units**. The scene scales with the width of the column it sits in
(container query units), so a 1000-wide canvas shown in a 500px column draws everything at half size.

**Phone layout:** if `mobile` is set, then when the piece is narrower than `mobile.below` px it switches to a
second canvas (`mobile.width` × `mobile.height`). Each element can override its box or text size there with an
`m` object (`{ "x", "y", "w", "h", "size", "hidden" }`) in phone-canvas units. Elements without `m` are scaled
from the desktop layout.

**Full screen** (`canvas.fit` `contain` or `cover`): for a whole section, e.g. a 2560 × 1440 canvas with a 1440 × 2560
phone layout. The piece is as tall as the window (`100svh`) and as wide as its block (set the Shorthand section to full
width). The canvas is centred and scaled — `contain`: all of it shows, and the bands left on screens of a different shape
take the background colour; `cover`: it fills edge to edge and the edges are cropped, so keep text away from them. The
phone layout is used whenever the screen is taller than it is wide (`mobile.below` is ignored). Text keeps its tags, so
headings and paragraphs read in order as in any other piece. The editor previews it as a plain canvas.

## Elements
Common fields:

| field | meaning |
|---|---|
| `id` | short name, unique in the scene |
| `type` | `text` \| `rect` \| `ellipse` \| `line` \| `image` \| `chart` \| `group` (a placed piece — see below) |
| `x`, `y`, `w`, `h` | box in canvas units |
| `rotate` | degrees (default 0) |
| `opacity` | 0–1 (default 1). Fade animations end (or start, for fade-outs) at this, not at 1 |
| `z` | stacking order (default: position in the list). Independent of reading order. |
| `blend` | how it mixes with what's behind: `normal` (default), `multiply`, `screen`, `darken`, `lighten`, `overlay`, `color-burn`, `soft-light` |
| `animate` | `{ "name", "delay", "duration", "easing", "distance", "loop" }` (seconds) |
| `m` | phone-layout overrides |

**text** — `tag` is what it IS in the page outline: `h1`–`h6`, `p`, `blockquote`, `figcaption`, `span`,
or `"decorative"` (hidden from screen readers). `style` names a preset; any preset field can be overridden on the
element. `text` is plain text; a newline is a line break. `align`: `left` | `center` | `right`.
`nowrap: true` keeps the text on one line (Infogram one-line boxes are exactly as wide as their text, so the
importer sets this for them). `stretch` (optional, default 1) scales the letters sideways relative to their height, as Infogram allows when a text
box is resized unevenly: `1.065` is 6.5% wider. The box still occupies `w`.
Styled words (v0.16): `runs` (optional) splits the same words into pieces with their own look —
`[{ "text": "Thank " }, { "text": "you", "b": true, "i": true }, { "text": "!", "color": "var(--hse-accent, #993BFF)" }]`.
Each run may have `b` (bold, drawn as `<strong>`), `i` (italic, `<em>`), `color`, `family` + `source` + `fallback`,
`weight`, and `size` (a multiple of the layer's size, e.g. `1.5`). `text` must always hold the plain words: runs are
used only while their texts join up to exactly `text`, otherwise they're ignored (with a warning) and the plain text is drawn.
If the scene's `root` is a heading (`h1`–`h3`), its text layers must be `span` (or `decorative`): the words are parts of
one heading, read as one ("It's a" + "gut" + "feeling" → "It's a gut feeling").
H1 is allowed (e.g. an animated story title); validation only warns when a scene has more than one.

**rect / ellipse** — `fill`, `stroke`, `strokeWidth`, `radius` (rect). Decorative: hidden from screen readers.

**line** — drawn across the box's width, centred vertically; `stroke`, `strokeWidth`. Rotate for other angles.

**image** — `src` (absolute URL, e.g. on harpn), `alt` (required unless `decorative: true`), `fit`: `contain` | `cover`.
`focus`: `[x, y]`, the point of the image (fractions, `[0, 0]` top-left) that a `cover` crop keeps in view (default the
centre). With `brushIn` it snaps to the nearest third.
`brush` (only used by the `brushIn` animation): `{ "points": [[x, y], …], "width", "soft" }`. Points are fractions of the
layer's box (`[0, 0]` top-left, `[1, 1]` bottom-right; a little outside is allowed), in the order the brush moved; a smooth
curve is drawn through them. `width` is the brush size as a fraction of the layer's width (default 0.22 with points,
otherwise wide enough to sweep the whole height). `soft` 0–1 blurs the brush edge (default 0.25).

**Blend modes and drawings:** `multiply` makes white see-through and darkens what's underneath, so a pencil drawing on white
paper can sit over (or under) a colour stroke and look printed together, whichever is on top. It mixes with everything
behind the layer, including the story's own background.

**group** (a placed piece — editor: *Open / import → Place a piece inside this one*, or *Place in this piece* in the
library): a copy of another piece, moved, sized and stacked as one layer.
`{ "id", "type": "group", "title", "x", "y", "w", "h", "z", "start", "m", "canvas": { "width", "height" }, "styles", "elements" }`.
`canvas`, `styles` and `elements` are the placed piece's own, in its own canvas units; they are copied when it is placed,
so changing the original later doesn't change the copy. `start` (seconds) is added to every animation inside, to play
several placed pieces in turn. Keep `w`/`h` in the piece's proportions, or its layers pull out of line. `m` gives the
group a phone-layout box (or `hidden`). No rotate, opacity or blend on the group itself; groups can contain groups.
When drawn, its layers are mapped into its box and become ordinary layers with ids `group-layer` (a type style becomes
the text's own settings, scaled), sitting together at the group's place in the stack, in the group's place in reading
order. The embedded source keeps the group.

**chart** — figures drawn as inline SVG when the piece is rendered (no charting library reaches readers).
`chart`: `{ "kind", "data", … }`:
- `kind`: `column` | `bar` | `line` | `donut`.
- `data`: rows as pasted from a spreadsheet — the first row is headings, the first column labels, each other column one
  set of figures (several sets → grouped bars or several lines; a donut uses the first). Figures may be numbers or text
  such as `"£1,200"`; blanks are gaps.
- `prefix`, `suffix`, `decimals`: how figures are written (`£`, `m`, `1` → £4.2m). Scale numbers use only the decimals
  their steps need.
- `values` (figures on the chart; default on for column and bar), `grid` (scale and gridlines; default on for line, and
  for column and bar when values are off), `zero: false` (line: let the scale start near the lowest figure),
  `tooltips: false` (no hover/tap/Tab values), `thickness` (donut ring, 0.1–0.9, default 0.36).
- `colors`: one per set of figures (donut: per slice); kit colours are stored linked (`var(--hse-accent, #E6213E)`).
  `ink`: text and axis colour (default the type style's colour); `gridColor`.
- `size`: label size in canvas units (default 2% of the canvas width); `mSize`: on phones (default 3.4% of the phone
  canvas width). With a phone layout the chart is drawn a second time for its phone box, so labels stay readable.
The labels use the layer's `style` (or its own `family`, `source`, `weight`). `alt` describes the chart for screen
readers; left blank, every figure is read out. Each bar, point or slice is also reachable with Tab and announces its value.

## Client kit and colours
`kit` (optional) records which client kit the piece was made with: `{ "id": "uksi", "label": "UK Sport" }`.
Kits are the HSE token sets published by the Token Generator (`harpoon-story-engine/tokens/registry.json`).
Any colour can be a plain value (`#E6213E`) or a **linked kit colour**: `var(--hse-accent, #E6213E)`. In HSE stories,
which load the client's tokens, it follows the token; everywhere else (Shorthand) the colour after the comma is used.

## Fonts
`source: "story"` — the family is already loaded by the story (e.g. UCL Sans in UCL's Shorthand stories).
`source: "google"` — the renderer adds a Google Fonts link for each family and weight that text in the piece uses.
Fallback stack is always appended so text shows while fonts load.

## Animations
`name` is one of:
- **in:** fadeIn, fadeInUp, fadeInDown, fadeInLeft, fadeInRight, slideInUp, slideInDown, slideInLeft, slideInRight,
  zoomIn, bounceIn, wipeInLeft, wipeInRight, wipeInUp, wipeInDown, brushIn *(images only)*
- **out:** fadeOut, fadeOutUp, fadeOutDown, fadeOutLeft, fadeOutRight, slideOutUp, slideOutDown, slideOutLeft,
  slideOutRight, zoomOut, wipeOutLeft, wipeOutRight, wipeOutUp, wipeOutDown
- **attention:** bounce, flash, pulse, shake, headShake, wobble (set `loop: true` to repeat)

Direction words follow Infogram/Animate.css: `fadeInRight` comes *from* the right; `slideOutLeft` leaves *to* the left.
Wipes reveal with a moving edge: `wipeInLeft` grows from the left edge; `wipeOutLeft` shrinks away towards the left.
`growIn` (charts only) grows the marks in turn: bars from the baseline, lines drawn along their length, donut slices
swept round, figures fading in after their bar; tooltips switch on once it has finished. Any other animation moves the
chart as one layer.

`brushIn` paints an image on as if with a brush: the image is drawn as inline SVG and revealed through a mask, a soft
round brush that travels along the layer's `brush` path (see **image**). Without a path it sweeps straight across from the
left. When it isn't animating (reduced motion, no animation) the image is shown whole.
`distance` (fade-ins/outs only) is how far it travels as a fraction of its own size (default 0.1; Infogram's
default is 1, which the importer writes in explicitly).
`bounce` and `shake` move in canvas units, like Infogram and Animate.css: bounce rises 30, 15 then 4 units; shake
moves 10 units each way. They scale with the piece.

## Behaviour (runtime)
- **load:** pure CSS. Animations start as soon as the browser paints the element — no script involved.
- **view:** held at the first frame until `threshold` of the piece is visible, then played. With `replay`, it
  resets once fully off screen and plays again next time.
- **Reduced motion:** no animation; elements with an *out* animation are simply not shown.
- **No JavaScript:** a view-triggered piece plays on load instead.
