# Moving gradient — spec for reuse

Figma's "Moving gradient" shader, as used on Playdit's splash screen. `moving-gradient.js` is a
standalone WebGL2 port with no dependencies and no build step; `moving-gradient-demo.html` composes
the splash with it. `shader-lab.html` is the tuning rig (sliders for every parameter).

## What it actually is

**A 3D pipeline, not a 2D effect.** A cube-sphere of 6 × 112² vertices (76,614 of them) whose every
vertex is displaced by a 3-octave Perlin FBM, then twisted about a fixed axis and rotated on three,
rendered with a depth buffer over a separate full-screen backdrop pass drawn from the same ramp.
Colour comes from the height field through an **Oklab**-interpolated gradient.

No CSS gradient, `filter`, or 2D-canvas trick approximates it. It needs a real pipeline.

Both layers use Figma's material **None** and colour method **Height**, which deletes the entire
lighting half of the original shader — no normals, no key/fill/specular, none of the five extra
surface evaluations per fragment. Do not port those branches back in.

## The numbers

Positions are in a **402 × 874** frame (iPhone 16 Pro), background `#f2f2f9`.

| | Background | Front |
| --- | --- | --- |
| Size / position | 1046 at (−322, −94) | 230 at (86, 314) |
| Opacity | 20% | 100% |
| Stops | `#BEBEBE` · `#C2B7B4` · `#474747` | `#EEBC12` · `#FF9178` · `#FF009B` |
| Detail / Intensity | 5 / 5 | 5 / 3.9 |
| Twist / Flow | 2.1 / 0.68 | 0.46 / 1.37 |
| Zoom / Speed / Morph | 19% / 12% / 5 | 72% / 12% / 3.74 |
| Progressive blur | — | sharp to 48% of the circle's height, ramping to **σ 45px** at its bottom |
| Drop shadow | — | X0 Y0 B100 S16 `#FE9276` at **8%** |
| Vertical flip | — | yes (Figma's `-scale-y-100`) |

A second, larger instance of the front layer appears on the next screen: **690 at (−144, −303)**,
σ 52.2. Note the blur is near enough **absolute, not proportional** — Figma pads the 230 circle by
100pt and the 690 one by 116. Scaling σ with the size gives 405pt of spill and floods the frame.

The shadow's alpha is **not in Figma's panel**; 8% was fitted against the exported frame (at full
strength the halo is about eight times the frame's).

## Traps, each of which cost real time

- **Zoom is remapped against the *layer's* aspect, which is 1** — both layers are square. Feeding
  the screen's aspect lands the zoom somewhere else entirely. `resolveZoom()` does this; 72%
  resolves to about 7.1.
- **Speed is a percentage of a 0.25 ceiling**, not a multiplier.
- **The visible circular edge is the ellipse's own outline**, not the sphere's silhouette. At that
  focal length the geometry fills the frame.
- **The circle must be cut before the blur, and as a coverage ramp.** Clipping afterwards (a CSS
  `border-radius`, a mask) removes the diffusion the blur just produced and restores a hard
  silhouette. And a hard inside/outside test stair-steps the arc — it needs a one-pixel
  `smoothstep`. Invisible under the blurred half, obvious across the sharp top.
- **Render at device pixel density.** At one texel per CSS pixel the arc is quantised to the CSS
  grid and reads as jagged on any retina screen. Measured at DPR 2: the whole edge transition is
  1–2 device pixels at device scale, ~6 when rendered at 1× and upscaled.
- **The canvas is the circle plus 3σ of padding on every side**, and is positioned back by the same
  amount. A blur with nowhere to spill leaves a hard silhouette exactly where it should dissolve.
- **The final pass hands back unpremultiplied colour**, so the context needs
  `premultipliedAlpha: false`. Claiming premultiplied composites the padded canvas as a visible
  rectangle around the blur.
- **GL's framebuffer y runs upward**, so the blur ramp reads its height from the *high* end. Getting
  this backwards renders the ramp upside down — diffuse at the top, sharp at the bottom. (Metal and
  WebGPU are the other way; their texture origin is top-left.)
- **Clip space**: WebGPU and Metal put z in [0,1], WebGL in [−1,1]. The original builds clip
  coordinates by hand, so a WebGL port needs `2z − w` and a Metal one does not.

## Do not use stacked pre-blurred copies

The obvious way to fake a progressive blur — N copies at increasing radii, cross-faded by gradient
masks — **cannot work**. They composite source-over, so two masks summing to one in alpha composite
to 0.75 and the background shows through as a pale seam at every crossfade. Seven taps drew six
visible lines across the circle, and no amount of tuning removes them. The blur here is a separable
two-pass gaussian whose σ is sampled per pixel, which is what Figma does.

## Measuring it

The field animates, so **two screenshots differ even with every parameter identical** — pin the
clock before comparing anything (`?t=<seconds>` in the demo and the lab). Without that an
improvement and a phase shift are indistinguishable.

To compare against a reference, do **not** use a whole-image difference: a reimplemented hash gives
a different noise pattern, so the error bottoms out around 16/255 regardless. And do not measure a
blurred edge by its 10–90 transition width — the peak value sits in the middle of the disc, so that
measures the disc's own colour gradient instead. It read σ≈20 on an unblurred image.

What works is the **silhouette's excess width over the ideal circle**, with a threshold set at 25%
of that image's own peak saturation. For a gaussian edge the crossing sits 0.674σ outside the true
edge, so `σ ≈ excess × 1.483`. That is robust to which colours are where.

## Usage

```js
import { MovingGradient, PRESETS, buildSphere, shadowFilter } from "./moving-gradient.js";

const shared = { mesh: buildSphere(112) };          // 76,614 vertices — build once, share
const layer = new MovingGradient(canvas, PRESETS.front, shared);
const pad = layer.padding;                          // 3σ
canvas.style.left = (PRESETS.front.x - pad) + "px";
canvas.style.top  = (PRESETS.front.y - pad) + "px";
canvas.style.width = canvas.style.height = (PRESETS.front.size + pad * 2) + "px";
canvas.style.filter = shadowFilter(PRESETS.front.shadow);
layer.start();                                      // or layer.render(seconds) to draw one frame
```

## Cost

It is not cheap, and the background layer is the expensive one — it is 1046pt across in a 402×874
frame, so most of it is off screen. Two things pay for themselves immediately:

- **Do not render what is clipped away.** Draw only the on-screen intersection.
- **A layer with no blur needs no post passes at all** — cut the circle in the sphere's own fragment
  shader and go straight to the canvas.

In the iOS port those two took the background from 9.85 megapixels across three passes to 3.16
across one, and its textures from ~158MB to ~25MB. `moving-gradient.js` does **not** do this yet —
it always runs the full path. If you are putting this on a phone, do it.

## Known difference from Figma

The colour *field* does not match Figma's exactly: the hash is reimplemented, so the pattern lands
differently even though the palette and character are right (region means agree to a few levels).
Matching it exactly means porting Figma's hash verbatim. The geometry, blur and shadow **do** match —
the silhouette's spread agrees with the exported frame to under a pixel RMS.
