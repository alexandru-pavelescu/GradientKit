import { MovingGradientLayer } from "./layer.js";
import { MovingGradientRenderer } from "./renderer.js";

// Importing this module on a server must not throw: there is no `HTMLElement` there, and the
// classes below are never constructed.
const Base = globalThis.HTMLElement ?? class {};
const DRAW = Symbol("draw");

// **One clock and one frame loop for every layer.** Layers created at different moments would
// otherwise show the same field at different phases, and N layers would schedule N callbacks.
const epoch = globalThis.performance?.now() ?? 0;
const views = new Set();
let frame = 0;
const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
reducedMotion?.addEventListener?.("change", () => { for (const view of views) view.invalidate(); });

function frozen() {
  return MovingGradientView.pinnedTime != null
      || (MovingGradientView.respectsReducedMotion && !!reducedMotion?.matches);
}

function schedule() {
  if (!frame && views.size) frame = requestAnimationFrame(tick);
}

function tick() {
  frame = 0;
  const still = frozen();
  const time = MovingGradientView.pinnedTime ?? (still ? 0 : (performance.now() - epoch) / 1000);
  for (const view of views) view[DRAW](time, still);
  // A still field has nothing to redraw until something invalidates it.
  if (!still) schedule();
}

/// Hosts one `MovingGradientLayer` in a canvas — `<moving-gradient>`.
///
/// The element is `visible.width × visible.height` CSS pixels, in the design's units; the host
/// positions it at `layer.origin + visible.origin` and applies any scale. It never positions
/// itself, the same division of labour as `MovingGradientView` in SwiftUI.
export class MovingGradientView extends Base {
  /// **Pins the shader clock**, so two captures can be compared at all. The field animates, so a
  /// screenshot taken a second later differs from one taken now for reasons that have nothing to
  /// do with the change being judged.
  static pinnedTime = null;

  /// With the system's reduce-motion setting on, the field holds a still frame. iOS has no
  /// counterpart; on the web a looping full-screen animation is expected to honour it.
  static respectsReducedMotion = true;

  static observedAttributes = ["layer"];

  #layer = MovingGradientLayer.background;
  #designScale = 1;
  #visible = null;
  #isActive = true;
  #canvas;
  #renderer = null;
  #unavailable = false;
  #dirty = true;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host { display: block; position: relative; }
      canvas { display: block; width: 100%; height: 100%; }
    </style><canvas aria-hidden="true"></canvas>`;
    this.#canvas = root.querySelector("canvas");
    // A lost context is not a crash: the browser reclaims GPU memory from background tabs, and
    // the copy over the top has to stay readable either way.
    this.#canvas.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      this.#renderer = null;
    });
    this.#canvas.addEventListener("webglcontextrestored", () => this.invalidate());
  }

  /// Properties set before the element was defined land on the instance and hide the accessors.
  #adopt(name) {
    if (Object.prototype.hasOwnProperty.call(this, name)) {
      const value = this[name];
      delete this[name];
      this[name] = value;
    }
  }

  connectedCallback() {
    for (const name of ["layer", "designScale", "visible", "isActive", "label"]) this.#adopt(name);
    this.#layout();
    if (this.#isActive) { views.add(this); this.invalidate(); }
  }

  disconnectedCallback() { views.delete(this); }

  attributeChangedCallback(name, _, value) {
    if (name === "layer" && MovingGradientLayer[value] instanceof MovingGradientLayer) {
      this.layer = MovingGradientLayer[value];
    }
  }

  /// The parameters can change under a running view — the background layer swaps its gradient
  /// stops when the appearance is toggled. Only a change of geometry resizes anything.
  get layer() { return this.#layer; }
  set layer(value) { this.#layer = value; this.#layout(); this.invalidate(); }

  /// CSS pixels per design unit — the frame is authored at 402×874 and scaled to the viewport.
  get designScale() { return this.#designScale; }
  set designScale(value) {
    if (value === this.#designScale) return;
    this.#designScale = value;
    this.invalidate();
  }

  /// The on-screen part of the layer, in the layer's own coordinates. Defaults to the whole
  /// padded square.
  get visible() { return this.#visible ?? this.#layer.wholeRect; }
  set visible(value) { this.#visible = value; this.#layout(); this.invalidate(); }

  /// **Idle, but still in the tree.** A paused view keeps its context and its textures, so
  /// resuming costs nothing; existing is cheap, drawing is not.
  get isActive() { return this.#isActive; }
  set isActive(value) {
    value = !!value;
    if (value === this.#isActive) return;
    this.#isActive = value;
    if (value && this.isConnected) { views.add(this); this.invalidate(); }
    else views.delete(this);
  }

  /// Redraw on the next frame. Needed only while the clock is pinned or motion is reduced —
  /// otherwise every frame is drawn anyway.
  invalidate() { this.#dirty = true; schedule(); }

  /// Give the GPU memory back now rather than at garbage collection. The element can be reused;
  /// it makes a new context on its next frame.
  dispose() {
    views.delete(this);
    this.#renderer?.dispose();
    this.#renderer?.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.#renderer = null;
  }

  #layout() {
    const visible = this.visible;
    this.style.width = `${visible.width}px`;
    this.style.height = `${visible.height}px`;
  }

  #prepare() {
    if (this.#renderer || this.#unavailable) return this.#renderer;
    const gl = this.#canvas.getContext("webgl2", MovingGradientRenderer.contextAttributes);
    // No WebGL2 is not a crash — it is a device this layer cannot draw on.
    if (!gl) { this.#unavailable = true; return null; }
    if (gl.isContextLost()) return null;
    try {
      this.#renderer = new MovingGradientRenderer(gl);
    } catch (error) {
      this.#unavailable = true;
      console.warn("MovingGradient: the shader did not compile on this device.", error);
    }
    return this.#renderer;
  }

  [DRAW](time, still) {
    if (still && !this.#dirty) return;
    const renderer = this.#prepare();
    if (!renderer) return;
    const layer = this.#layer, visible = this.visible;
    if (!(visible.width > 0 && visible.height > 0)) return;

    // Device pixels per design unit: the display's density, the design's scale, and the layer's
    // own `renderScale` — capped so the square never exceeds what the GPU can address.
    const largest = Math.max(layer.size + layer.padding * 2, visible.width, visible.height);
    const scale = Math.min((globalThis.devicePixelRatio || 1) * this.#designScale * layer.renderScale,
                           renderer.maxDimension / largest);
    const width = Math.max(2, Math.round(visible.width * scale));
    const height = Math.max(2, Math.round(visible.height * scale));
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;

    renderer.render({ layer, visible, time, scale, label: this.label });
    this.#dirty = false;
  }
}

globalThis.customElements?.get("moving-gradient")
  ?? globalThis.customElements?.define("moving-gradient", MovingGradientView);
