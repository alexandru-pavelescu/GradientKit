// The demo as one element — `<gradientkit-demo>` — so a page can carry it as a section:
//
//   <script type="module" src="https://alexandru-pavelescu.github.io/GradientKit/web/demo/section.js"></script>
//   <gradientkit-demo></gradientkit-demo>
//
// It brings the kit with it (this module imports it), sizes itself to the width it is given, and
// takes its text colour from the page, so it sits on a light or a dark one.
//
//   theme="dark"            start in the dark treatment
//   questionnaire="off"     start with the questionnaire hidden
//   seed="7"                draw the same words every time (they are random otherwise)
//   controls="off"          the phone alone, without the panel beside it
import { GradientPalette } from "../src/index.js";
import { draw, seeded, fitHeights } from "./wording.js";

const REPO = "https://github.com/alexandru-pavelescu/GradientKit";

const STYLE = `
:host { display: block; font: 14px/1.45 -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, sans-serif;
        color: inherit; container-type: inline-size; }
/* **The phone is centred in the section, and the panel hangs off its right** — three columns, the
   outer two equal, so the panel does not pull the phone off centre. Where there is not room for
   that the left column gives way first, and the pair simply sits as far left as it must. */
main { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(330px, 1fr); align-items: center; }
.phone { grid-column: 2; }
aside { grid-column: 3; margin-left: 40px; }
/* The phone: the design's own aspect, as tall as the window allows. */
.phone { height: min(874px, 100dvh - 48px); aspect-ratio: 402 / 874; flex: none;
         border-radius: 44px; overflow: hidden; box-shadow: 0 30px 80px rgb(0 0 0 / .28); }
/* The questions at 18px rather than the design's 22; their heights are measured to match. */
gradient-conversation { --gk-ask-size: 18px; --gk-ask-line: 23px; }
aside { width: 290px; display: grid; gap: 10px; }
flicker-text { font: 600 20px/1.2 ui-monospace, "SF Mono", Menlo, monospace; text-align: start; margin-bottom: 6px; }
.product { margin: 0 0 8px; opacity: .6; }
button { font: inherit; color: inherit; border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
         background: color-mix(in srgb, currentColor 6%, transparent); border-radius: 10px;
         padding: 9px 12px; text-align: left; cursor: pointer; display: flex; justify-content: space-between; gap: 12px; }
button:hover { background: color-mix(in srgb, currentColor 12%, transparent); }
button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
button .state { opacity: .6; }
.kit { margin: 14px 0 0; padding-top: 14px; border-top: 1px solid color-mix(in srgb, currentColor 18%, transparent); }
.kit span { display: block; opacity: .6; }
a { color: inherit; text-underline-offset: 3px; white-space: nowrap; }
/* Narrow: the panel goes under the phone, and the phone takes the width. */
@container (max-width: 720px) {
  main { grid-template-columns: minmax(0, 1fr); justify-items: center; row-gap: 24px; }
  .phone { grid-column: 1; height: auto; width: min(100%, 402px); }
  aside { grid-column: 1; margin-left: 0; width: min(100%, 402px); }
}
:host([controls="off"]) aside { display: none; }
:host([controls="off"]) main { grid-template-columns: minmax(0, 1fr); justify-items: center; }
:host([controls="off"]) .phone { grid-column: 1; }
`;

export class GradientKitDemo extends HTMLElement {
  #view; #caption; #product; #dark = false; #questionnaire = true; #words = null; #draws = 0;
  #appearance; #toggle;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${STYLE}</style>
      <main>
        <div class="phone"><gradient-conversation></gradient-conversation></div>
        <aside>
          <flicker-text text="Start screen"></flicker-text>
          <p class="product"></p>
          <button type="button" data-do="questionnaire"><span>Questionnaire</span><span class="state"></span></button>
          <button type="button" data-do="appearance"><span>Appearance</span><span class="state"></span></button>
          <button type="button" data-do="restart"><span>Restart, reset</span></button>
          <p class="kit"><span>Build with GradientKit</span><a href="${REPO}" target="_blank" rel="noopener">${REPO.replace("https://", "")}</a></p>
        </aside>
      </main>`;
    this.#view = root.querySelector("gradient-conversation");
    this.#caption = root.querySelector("flicker-text");
    this.#product = root.querySelector(".product");
    this.#toggle = root.querySelector('[data-do="questionnaire"] .state');
    this.#appearance = root.querySelector('[data-do="appearance"] .state');
    root.addEventListener("click", event => {
      const action = event.target.closest("button[data-do]")?.dataset.do;
      if (action === "questionnaire") this.questionnaire = !this.#questionnaire;
      if (action === "appearance") this.dark = !this.#dark;
      if (action === "restart") this.restart();
    });
  }

  connectedCallback() {
    if (this.#words) return;
    this.#dark = this.getAttribute("theme") === "dark";
    this.#questionnaire = this.getAttribute("questionnaire") !== "off";
    const view = this.#view;
    // Nothing here signs anyone in: every start button simply begins.
    view.onOpening = () => { view.begin(); this.#describe(); };
    view.addEventListener("change", () => this.#describe());
    this.reword();
  }

  /// The `<gradient-conversation>` inside, for a host that wants to drive it.
  get view() { return this.#view; }

  get dark() { return this.#dark; }
  set dark(value) { this.#dark = Boolean(value); this.#apply(); }

  /// **Whether the questions are part of the flow.** Hidden, the start screen opens straight into
  /// the typed conversation.
  get questionnaire() { return this.#questionnaire; }
  set questionnaire(value) {
    this.#questionnaire = Boolean(value);
    const started = this.#view.started;
    this.#load();
    // Stay where the person was: past the start screen if they had left it.
    this.#view.started = started;
    this.#describe();
  }

  /// Draw new words. The view is put on the start screen with them.
  reword() {
    const seed = this.getAttribute("seed");
    // A seeded section still changes when asked to: each redraw moves one along from the seed.
    this.#words = draw(seed != null ? seeded(Number(seed) + this.#draws++) : Math.random,
                       this.#words?.product);
    fitHeights(this.#words.conversation.questions);
    this.#product.textContent = `Topic: ${this.#words.product} — a made-up product, new on every load and restart`;
    this.#view.opening = this.#words.opening;
    this.#load();
    this.#apply();
    this.#describe();
  }

  /// **Back to the start screen with new words**, wherever the demo has got to — including when
  /// it has not left the start screen at all, where the redraw is the whole point of the button.
  restart() {
    this.#view.restart();
    this.reword();
  }

  #load() {
    this.#words.reset();
    this.#view.conversation = this.#questionnaire ? this.#words.conversation : this.#words.chatOnly;
    this.#view.answers = [];
    this.#view.step = 0;
    this.#toggle.textContent = this.#questionnaire ? "Shown" : "Hidden";
  }

  #apply() {
    this.#view.palette = this.#dark ? GradientPalette.dark : GradientPalette.light;
    this.#appearance.textContent = this.#dark ? "Dark" : "Light";
  }

  #describe() {
    const view = this.#view, conversation = view.conversation;
    this.#caption.text = !view.started ? "Start screen"
      : conversation.isSignOff(view.step) ? "Conversation"
      : `Question ${view.step + 1} of ${conversation.questions.length}`;
  }
}

customElements.get("gradientkit-demo") ?? customElements.define("gradientkit-demo", GradientKitDemo);
