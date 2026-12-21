const Base = globalThis.HTMLElement ?? class {};

/// Text that changes by flickering through random glyphs, character by character —
/// `<flicker-text>`.
///
/// Each slot cycles a few random characters before settling on its final one, staggered
/// left-to-right, so the word resolves rather than cuts.
///
/// **The glyph pool is deliberately narrow.** Random characters have random widths, and a centred
/// line whose letters change width every frame jitters horribly; these are all roughly one advance
/// wide. Give the element a fixed `width` so the block itself cannot shift.
///
/// Font and colour are inherited: style the element, or set `font` / `colour`.
export class FlickerText extends Base {
  static pool = [..."ABCDEFGHKMNOPQRSTUVWXYZabcdefghkmnopqrstuvwxyz0123456789#%&@$"];
  static frameDuration = 34;       // ms — ~30fps, fast enough to read as a flicker
  static staggerFrames = 1;
  static flickerFrames = 4;

  static observedAttributes = ["text"];

  #text = "";
  #displayed = "";
  #span;
  #run = 0;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host { display: block; text-align: center; }
      span { white-space: pre-wrap; }
    </style><span aria-hidden="true"></span>`;
    this.#span = root.querySelector("span");
  }

  connectedCallback() {
    for (const name of ["text", "width", "alignment", "font", "colour"]) {
      if (Object.prototype.hasOwnProperty.call(this, name)) {
        const value = this[name];
        delete this[name];
        this[name] = value;
      }
    }
    // Arriving on screen is not a change: show the text, flicker only when it is replaced.
    this.#show(this.#text);
  }

  disconnectedCallback() { this.#run++; }

  attributeChangedCallback(name, _, value) { if (name === "text") this.text = value ?? ""; }

  get text() { return this.#text; }
  set text(value) {
    value = String(value ?? "");
    if (value === this.#text) return;
    this.#text = value;
    // A screen reader hears the word, not the flicker.
    this.setAttribute("aria-label", value);
    if (this.isConnected && this.#displayed) this.#flicker(value); else this.#show(value);
  }

  set width(value) { this.style.width = typeof value === "number" ? `${value}px` : value; }
  get width() { return this.style.width; }
  set alignment(value) { this.style.textAlign = value === "leading" ? "start" : value; }
  get alignment() { return this.style.textAlign; }
  set font(value) { this.style.font = value; }
  get font() { return this.style.font; }
  set colour(value) { this.style.color = value; }
  get colour() { return this.style.color; }

  #show(line) { this.#displayed = line; this.#span.textContent = line; }

  async #flicker(target) {
    const run = ++this.#run;
    const previous = [...this.#displayed], final = [...target];
    // Slots beyond the new string still have to flicker out, or a shorter word would simply
    // truncate on the first frame.
    const slots = Math.max(previous.length, final.length);
    const { pool, staggerFrames, flickerFrames, frameDuration } = FlickerText;
    const total = slots * staggerFrames + flickerFrames;
    for (let frame = 0; frame <= total; frame++) {
      let line = "";
      for (let slot = 0; slot < slots; slot++) {
        const start = slot * staggerFrames;
        if (frame < start) line += previous[slot] ?? " ";
        else if (frame < start + flickerFrames) line += pool[Math.floor(Math.random() * pool.length)];
        else line += final[slot] ?? " ";
      }
      this.#show(line);
      await new Promise(resolve => setTimeout(resolve, frameDuration));
      if (run !== this.#run) return;       // a newer change, or the element left the page
    }
    this.#show(target);
  }
}

globalThis.customElements?.get("flicker-text")
  ?? globalThis.customElements?.define("flicker-text", FlickerText);
