# The login screen's moving gradient

Written 2026-09-14, **blur matched and settled the same day**. Source material: Figma's exported
`bg-shader-main.ts` / `front-shader-main.ts` (**byte-identical**, same md5 — Figma ships one shader
and the layers differ only in parameters), a 19.7s 120fps reference recording, and panel screenshots.
The frame itself is
<https://www.figma.com/design/DV10MSIAU3H9AS5cesE9fP/Playdit?node-id=210-259> ("playback MODE"),
exported to `build/design/shader-ref.png` — pull it again with the Figma MCP rather than working
from a screenshot of a panel.

**Not built yet.** The WebGL lab is at
<https://claude.ai/code/artifact/eb905613-1285-4c70-9c3b-d702388dbd90>; the source now lives at
**`build/design/shader-lab.html`**, in the project rather than in a session scratchpad — it was kept
in scratch once and had to be recovered from the artifact when the scratchpad was collected.
Nothing Swift exists.

## What it actually is

**A 3D pipeline, not a 2D effect.** A 76,614-vertex cube-sphere (6 faces × 112²) whose every vertex
is displaced by a 3-octave Perlin FBM, then twisted about a fixed axis and rotated on three axes;
rendered with a depth buffer and 4× MSAA, over a separate full-screen backdrop pass that fills the
layer with a linear gradient from the same ramp. Colour comes from the height field through an
**Oklab**-interpolated gradient.

This rules out SwiftUI's `colorEffect` / `layerEffect` — they are per-pixel 2D functions with no
geometry. It needs a real Metal render pipeline: `MTKView`, vertex + fragment stages, index buffer,
depth attachment.

## The two layers

Both: material **None**, colour method **Height**, blend Pass through. Concentric — centres coincide
at (201, 429.7) in a **402×874** frame (an iPhone 16 Pro, read off the node; the 390×844 everything
was positioned against was wrong).

**`get_metadata` reports Ellipse 5 at y=544, and that is its *bottom* edge, not its origin.** The
pixels put the circle at y 314…544, centre (201, 429.7), radius 115.9 — which agrees with the panel's
y=314 and with a 230 diameter. Measure before believing either number; they disagree by a full
diameter and only one of them draws the picture.

| | Background · Ellipse 4 | Front · Ellipse 5 |
| --- | --- | --- |
| Size / position | 1046 at (−322, −94) | 230 at (86, 314) |
| Opacity | 20% | 100% |
| Stops | BEBEBE · C2B7B4 · 474747 | EEBC12 · FF9178 · FF009B |
| Detail / Intensity | 5 / 5 | 5 / 3.9 |
| Twist / Flow | 2.1 / 0.68 | 0.46 / 1.37 |
| Zoom / Speed / Morph | 19% / 12% / 5 | 72% / 12% / 3.74 |
| Effects | — | Layer blur progressive 100→0 (vertical, sharp at top); drop shadow X0 Y0 B100 S16, **FE9276 at ~8%** |

The shadow's **alpha was never recorded** and the panel screenshots do not show it. At full strength
its halo is about eight times the one in the frame (mean saturation 32.8 against the frame's 4.30 in
the band just above the circle). Fitted to **8%**, which lands on 4.32. It is a fitted parameter, not
a transcribed one — if the Figma panel is ever reopened, read the real value off it.

## Porting facts that cost time

- **`material = None` deletes half the shader.** No normals, no key/fill/specular, none of the five
  extra surface evaluations per fragment. What remains is vertex displacement plus one height-field
  lookup per pixel. Do not port the lighting branches.
- **Zoom is remapped against the *layer's* aspect, which is 1.0** — both layers are square. Feeding
  the screen's aspect lands the zoom somewhere else entirely. The remap is non-linear and depends on
  a minimum-zoom calculation; 72% resolves to roughly 7.1, i.e. focal length ~12.
- **The visible circular edge is the ellipse layer's own outline**, not the sphere's silhouette. At
  that focal length the geometry fills the frame.
- **WebGPU clip space puts z in [0,1]; so does Metal. Only WebGL is [−1,1].** The original builds
  clip coordinates by hand, so the projection ports to Metal **verbatim** — the `2z − w` rewrite is
  needed by the WebGL lab and nowhere else. (An earlier version of this note said Metal was
  [−1,1]. That is OpenGL, and following it would have pushed the whole sphere through the near
  plane.)
- **WebGL needs `preserveDrawingBuffer: true`** if anything reads the canvas back with `drawImage` —
  otherwise the buffer is gone after compositing and the copy is silently empty.
- **Half resolution is NOT invisible.** It was assumed to be, on the grounds that both layers are
  soft gradients. It is not: it erases the vertical striations that are most of the look. Render at
  full resolution until measured otherwise on the device.

## The progressive blur — matched

**Settled 2026-09-14 against the Figma frame: sharp until 48% of the circle's height, ramping
linearly to σ = 45px at 100% (the circle's bottom edge), drop shadow at 8%.** The silhouette's
spread now agrees with the frame to **0.94px RMS** down the whole circle, and the halo above it to
0.02 of a saturation level.

### The CSS approach is dead — do not go back to it

CSS cannot vary a blur radius across an element, so the lab used to fake it with stacked pre-blurred
copies cross-faded by gradient masks. Three faults, in the order they were found, and the third
kills the technique outright:

1. **Two copies cannot make a ramp.** A sharp copy cross-faded against a fully-blurred one shows, in
   the crossfade band, sharp detail *and* full diffusion at once — a double exposure, not a medium
   blur. The symptom is a hard silhouette running down the circle's sides and then stopping dead.
2. **A mask is clipped to its element's box**, so a blurred copy the exact size of the circle has its
   diffusion cut off at the edge. Every copy needs a box padded by 3σ, with the blur and mask on the
   wrapper and the stops restated against it.
3. **Stacked copies composite source-over, so masks that sum to one in alpha do not sum to one on
   screen.** Two layers at 0.5 give 0.75, not 1 — the background shows through as a **pale seam at
   every crossfade**. Seven taps drew six visible lines across the circle. Widening the bands, adding
   taps and reordering the stack all leave them; it is a property of the compositing, not a tuning
   problem. (The other arrangement — each tap opaque from its band downward, nothing windowed — has
   no seams but never reaches full blur, because every sharper copy underneath shows through the
   blurrier one's semi-transparent edge. Measured: a stack asking for σ 50 produced an edge of 37.)

### What it does now, and what Metal should do

The lab renders the sphere to a texture and then runs a **separable two-pass gaussian whose σ is a
function of height**, sampled per pixel — the same thing Figma does and the same thing the Metal port
should do. The horizontal pass is exact (σ is constant along a row); the vertical one uses the output
pixel's σ, the usual approximation for a monotonic ramp. 32 samples either side, stepping 3σ/32.
Two details that are load-bearing:

- **The circle is cut in the shader, before the blur.** A CSS `border-radius` on the canvas clips the
  diffusion off again, which is fault 2 above by another route.
- **That clip must be a coverage ramp, not an inside/outside test** —
  `1.0 - smoothstep(r - 0.5, r + 0.5, d)`, multiplied into the premultiplied colour. A hard
  `d > r` discard gives every pixel all or nothing and the arc stair-steps. It is invisible under
  the blurred half and obvious across the sharp top, where this is the only edge on screen. The
  browser hid it for as long as the cut was a CSS `border-radius`, which is antialiased for free;
  moving the clip into the shader took that away. **Metal needs the same ramp** — a hard discard
  aliases there identically.
- **Render at the display's pixel scale, not at one texel per point.** The canvas was 230 CSS px on
  a 2x screen, so every texel covered two device pixels and the edge read as jagged whatever the
  antialiasing did. Measured at DPR 2 across the arc's 45° point: rendering at device scale puts
  the whole transition in **1–2 device pixels**, rendering at 1x and letting the browser upscale
  spreads it over **~6**. In Metal this is the drawable's `contentsScale` (3 on the 16 Pro), and
  the blur's sigma has to be scaled by it too, since the passes work in device pixels.
- **Blur premultiplied, unpremultiply at the end**, or the edges fringe.
- **GL's framebuffer y runs upward.** `pixel.y` is distance from the *bottom*, so reading it as
  distance from the top renders the ramp upside down — diffuse at the top, sharp at the bottom. It
  looks like a content flip and is not one; the content was correct throughout.

Figma's Blur value is a radius and the gaussian takes a standard deviation: **100 → σ 45, about
2.2:1.** The ratio was roughly right all along. What was badly wrong was the *placement* — the ramp
was assumed to finish at 49% of the circle when it actually runs all the way to 100%.

## Measuring a blur, and the metric that lied

**Do not measure a blurred edge by its 10–90 transition width.** The obvious method — take the row's
peak value, find where the profile crosses 90% and 10% of it, divide by 2.563 — fails here because
the peak saturation sits in the *middle of the disc*, not at its edge, so the measurement spans the
disc's own interior colour gradient and reports that instead. It gave a floor of 20 on an image with
no blur at all, a calibration curve that was flat above σ≈10, and a confident reading of σ≈46 at a
height where the true blur is nearly zero. Every conclusion drawn from it was wrong.

**The metric that works is the silhouette's excess width over the ideal circle.** At each height,
find where saturation crosses a threshold set at 25% of *that image's own* peak (so a more saturated
palette does not read as a wider spread), and subtract the geometric half-width
`sqrt(r² − dy²)`. For a gaussian-blurred edge the 25% crossing sits **0.674σ** outside the true edge,
so `σ ≈ excess × 1.483`. It is robust to which colours are where, which matters because the port's
noise field is not Figma's.

That profile is what revealed the real shape: the frame's excess **grows steadily with depth**
(+0.1px at 50% of the circle to +15.6px at 90%), where a ramp finishing at 49% gives a flat excess.
`build/design/spread.py` and `score.py` do this; `score.py` prints the profile against the frame's
and an RMS.

**A whole-image difference cannot be the objective.** The port reimplements Figma's hash, so the
noise pattern differs and mean absolute error bottoms out around 16/255 no matter what — it is
dominated by *where* the colours are, not by the blur. Region means agree to a few levels, which is
the right check for colour; the blur has to be fitted on geometry.

## Verifying without asking Pava to look

`simctl` cannot show an HTML sim and the Chrome extension was not connected, but **headless Chrome
screenshots the file directly**:

```
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
  --enable-unsafe-swiftshader --virtual-time-budget=5000 --window-size=520,900 \
  --screenshot=/tmp/lab.png "file:///path/to/lab.html"
```

**Syntax-check the script after every edit.** A backtick inside one of the GLSL strings ends the
template literal, and the whole script dies before it runs — the page renders its static markup with
empty panels and a zero-size phone, and **logs nothing at all to the console**. It looks like a
rendering failure, not a syntax error. A comment reading ``d > r`` cost a round exactly this way:
```
python3 -c "import re;open('/tmp/x.js','w').write(re.search(r'<script>(.*)</script>', open('build/design/shader-lab.html').read(), re.S).group(1))"
node --check /tmp/x.js
```
An empty console is evidence of this, not of health — the shader compile errors are logged through
`console.error`, so no output means nothing ran.

**Pin the clock or nothing is comparable.** The shader animates, so two screenshots differ even
with every parameter identical, and "did that change help?" cannot be answered. `?t=<seconds>`
renders exactly one frame at a fixed time and stops; two runs at the same `t` are byte-identical
(checked — unpinned runs are not).

**Every state field is settable from the URL**: `?fg.blurSigma=45&fg.blurFrom=48&bg.opacity=20`.
That is the whole iteration loop — a parameter sweep is a shell `for` loop, and nothing has to be
edited in the file, which is where a silent no-op gets in. Also `?ref=<url>` to lay the exported
frame inside the phone, `?refOpacity=`, `?blend=difference` (right is black, not "close"),
`?hideCopy=1` to take the mock text off the circle, `?hideUI=1` to drop the control panels.

**Judge the edge at a phase where the edge is saturated.** `t=2` minimises whole-image error but the
circle's rim is nearly grey there, so every edge measurement taken on it is noise; `t=6` has a
saturated rim and is the one to measure on. The two questions want different frames.

Three rounds were lost before this was set up. Two lessons, both mine:

- **Edits that silently do not apply.** Python `str.replace` with a mis-indented match is a no-op and
  reports nothing; three published builds carried `undefined` into the CSS mask because of it. Grep
  for the changed value after every scripted edit.
- **Check the whole picture, not the half you changed.** The hard bottom edge was in a screenshot I
  had already looked at; I checked the top because the top was what I had been fixing.

## Built (2026-09-14, build 39)

It is in the app: `Playdit/Splash/` — `MovingGradient.metal` (the shader and the blur passes),
`MovingGradientRenderer.swift` (passes, mesh), `MovingGradientLayer.swift` (the panel's numbers),
`MovingGradientView.swift` (the `MTKView` host), `SplashView.swift` (the screen). Measured against
the frame from a device-scale simulator capture: **2.08px RMS** on the silhouette's spread, against
the lab's 0.94 — most of the difference is the 3× → 1× resampling the comparison needs, not the port.

Facts that only turned up once it was real:

- **Figma's own WGSL is available**, via `get_design_context` on the frame — it returns the shader
  source, not just a picture. It is the authority for the uniform layout, the zoom remap and the
  stop handling; the hand-port was checked against it rather than the other way round.
- **The frame's background is `#f2f2f9`**, not a neutral grey. This is the ~5-level blue deficit the
  lab measured and put down to mock chrome — it was the real fill all along.
- **Type, exactly**: "Sequence" SF Pro Display Semibold 42 / `#000000`; "Better writing" Medium 18 /
  `#606060`; all three button labels Medium 16. Buttons are 258 × 48 at x=72, corner radius **19**,
  tops at 682 / 740 / 798; Google `#202020` with white text, Apple white with `#202020`, and the
  third is drawn **at zero opacity** — a text link with a button's tap target.
- **iOS picks the Display optical size itself at 20pt and above.** The 42pt title gets Display; the
  16 and 18pt labels get Text, which is Apple's intended behaviour and what the system font does in
  every other app. Forcing Display at those sizes needs a bundled font file — there is no public API
  for it. Flagged rather than faked.
- **`MTKViewDelegate` is a fight under `SWIFT_DEFAULT_ACTOR_ISOLATION: MainActor`.** Overriding
  `UIView.draw(_:)` on an `MTKView` subclass is already main-actor and sidesteps it; MTKView still
  drives frames from its own `CADisplayLink`.
- **A `ZStack` sizes to its largest child.** The background layer is 1046pt across, so inside a
  402×874 stack it inflated the stack and `.frame()` then *centred* the whole composition. Laying
  the elements out as `.overlay`s on a fixed-size base fixes it — overlay content cannot resize what
  it sits on.
- **The Metal toolchain is a separate download in Xcode 26**: `xcodebuild -downloadComponent
  MetalToolchain` (~700MB). Without it the build fails on `cannot execute tool 'metal'`.
- Do not shadow `UIView.layer` with an init parameter called `layer`; `layer.isOpaque` then silently
  means the wrong thing.

## The settled numbers

```
frame   402 × 874
bg      Ellipse 4  1046 at (−322, −94)  opacity 20%
fg      Ellipse 5   230 at (86, 314)    opacity 100%
        blurFrom 48%   blurTo 100%   blurSigma 45px
        shadow  B100 S16  FE9276 @ 8%
```
Agreement with the frame: silhouette spread 0.94px RMS over 50–90% of the circle; halo above the
circle 4.32 against 4.30. `build/design/shader-lab.html` carries these as its defaults.

## Open

- **The colour field still differs.** The frame is yellow-dominant with magenta only at the far left
  rim; the port at any phase tried puts a large magenta mass across the left half. Mean colour per
  region agrees to a few levels, so it is *where* the field is, not what colour it is — the
  reimplemented hash is not Figma's. Worth deciding whether it has to match exactly or only in
  character, because matching it exactly means porting Figma's hash verbatim.
- The mock's background reads ~5 levels short of the frame in blue. Probably the `.phone` base fill
  (`#F2F1F3`) rather than the shader; it is mock chrome, not the design.
- The copy's positions are now the frame's own (Sequence y=526, Better writing y=586, buttons at
  682/740/798, x=72 w=258). The button labels render bolder than the frame's — mock detail.
- **None of this is on a phone yet.** Nothing Swift exists; the next step is transcribing the
  two-pass blur to Metal, where it is a per-pixel radius and not a stack of anything.
