import { MovingGradientLayer } from "./layer.js";
import { GradientPalette } from "./palette.js";
import { MovingGradientView } from "./view.js";

const Base = globalThis.HTMLElement ?? class {};
const DESIGN = { width: 402, height: 874 };

/// The orb from the start screen, alone — `<gradient-orb>`. For a thumbnail.
///
/// The background wash and the front circle, cropped to a square around the circle and scaled to
/// cover whatever box the element is given. Give the element a size; it has none of its own.
///
///   theme="dark"   the dark treatment
///   crop="350"     the side of the square shown, in the design's units — smaller is closer
export class GradientOrb extends Base {
  static observedAttributes = ["theme", "crop"];
  /// The circle is 230 at (86, 314); its lower half dissolves downward, so the picture's middle
  /// sits a little under the circle's own.
  static centre = { x: 201, y: 440 };

  #stage; #views = []; #resize = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host { display: block; position: relative; overflow: hidden; background: var(--gk-ground); }
      div { position: absolute; left: 0; top: 0; width: ${DESIGN.width}px; height: ${DESIGN.height}px;
            transform-origin: 0 0; }
      moving-gradient { position: absolute; pointer-events: none; }
    </style><div></div>`;
    this.#stage = root.querySelector("div");
  }

  connectedCallback() {
    this.#build();
    this.#resize = new ResizeObserver(() => this.#fit());
    this.#resize.observe(this);
    this.#fit();
  }

  disconnectedCallback() { this.#resize?.disconnect(); }

  attributeChangedCallback(name) {
    if (!this.isConnected) return;
    if (name === "theme") this.#build();
    this.#fit();
  }

  #build() {
    const palette = this.getAttribute("theme") === "dark" ? GradientPalette.dark : GradientPalette.light;
    this.style.setProperty("--gk-ground", palette.ground);
    this.#stage.replaceChildren();
    this.#views = [palette.backgroundLayer, MovingGradientLayer.front].map(layer => {
      const view = document.createElement("moving-gradient");
      const visible = layer.visibleRect(DESIGN);
      view.layer = layer;
      view.visible = visible;
      view.style.left = `${layer.origin.x + visible.x}px`;
      view.style.top = `${layer.origin.y + visible.y}px`;
      view.style.opacity = layer.opacity;
      this.#stage.append(view);
      return view;
    });
  }

  #fit() {
    const width = this.clientWidth, height = this.clientHeight;
    if (!width || !height) return;
    const crop = parseFloat(this.getAttribute("crop")) || 350;
    const scale = Math.max(width, height) / crop, { x, y } = GradientOrb.centre;
    this.#stage.style.transform =
      `translate(${width / 2 - x * scale}px, ${height / 2 - y * scale}px) scale(${scale})`;
    for (const view of this.#views) view.designScale = scale;
  }
}

globalThis.customElements?.get("gradient-orb")
  ?? globalThis.customElements?.define("gradient-orb", GradientOrb);

// Kept referenced so a bundler cannot drop the element this one is built from.
void MovingGradientView;
