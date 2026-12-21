# `<gradient-orb>` — the animated orb thumbnail

One file, no dependencies, no build step: `gradient-orb.js` (50 KB, ~17 KB gzipped). It is a plain
script (not a module) that defines the `<gradient-orb>` custom element, drawn with WebGL2.

## Use

Copy `gradient-orb.js` into the site's static files and:

```html
<script src="/path/to/gradient-orb.js" defer></script>
<gradient-orb style="width:300px;height:300px"></gradient-orb>
```

- **Size it with CSS.** The element has no size of its own; it covers whatever box it is given
  (any aspect ratio, the orb stays centred). `border-radius` on the element clips it.
- `theme="dark"` — the dark treatment (dark ground instead of `#f2f2f9`).
- `crop="350"` — the side of the square shown, in design units. Smaller is closer: 260 fills
  most of the box with the orb, 350 (default) leaves the wash around it.
- It has `pointer-events` of its own; inside a link, add `style="pointer-events:none"`.

## Notes for whoever embeds it

- **Fallback:** without WebGL2 the element draws nothing, so keep a still behind it — put the
  element on top of an `<img>` of the same size, or give the element a `background-image`.
- It animates only while on the page; all orbs on a page share one animation loop.
- With "reduce motion" on, it holds a still frame.
- Regenerate from source with `python3 tools/bundle.py` (in `web/`); do not edit the file.
- `orb-example.html` in this folder shows the three variants.
