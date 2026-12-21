import { MovingGradientLayer, MovingGradientView, GradientPalette } from "../moving-gradient/index.js";
import { Conversation, Answer, Opening } from "./conversation.js";
import { Spring, SpringValue } from "./spring.js";

const Base = globalThis.HTMLElement ?? class {};
const DESIGN = { width: 402, height: 874 };
const clamp01 = value => Math.min(1, Math.max(0, value));
const seconds = () => performance.now() / 1000;

const STYLE = `
:host {
  display: block; position: relative; overflow: hidden; width: 100%; height: 100%;
  background: var(--gk-ground);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%;
}
/* **Absolutely placed children of a fixed-size stage**, never a flow layout: the background layer
   is 1046 across, and anything that sized to its children would be inflated by it. */
.stage {
  position: absolute; left: 50%; top: 50%; width: ${DESIGN.width}px; height: ${DESIGN.height}px;
  margin: ${-DESIGN.height / 2}px 0 0 ${-DESIGN.width / 2}px; overflow: hidden;
}
moving-gradient { position: absolute; pointer-events: none; will-change: transform; }
.transcript, .live, .signoff, .block, .opening { position: absolute; inset: 0; }
.heading { position: absolute; left: 0; top: 0; width: ${DESIGN.width}px; pointer-events: none;
           will-change: transform, opacity; white-space: nowrap; }
.heading.head { height: 50px; font-size: 42px; line-height: 50px; font-weight: 600; color: var(--gk-title); }
.heading.sub { height: 21px; font-size: 18px; line-height: 21px; font-weight: 500; color: var(--gk-subtitle); }
.heading.sub.greeting { height: 26px; font-size: 22px; line-height: 26px; font-weight: 400; }
.opening { will-change: transform, opacity; transition: opacity 0.22s ease-in; }
.opening.gone { opacity: 0; }
.start {
  position: absolute; left: 72px; width: 258px; height: 48px; margin: 0; padding: 0; border: 0;
  border-radius: 19px; font: inherit; font-size: 16px; font-weight: 500;
  -webkit-tap-highlight-color: transparent;
}
.start.primary { background: var(--gk-chrome); color: var(--gk-ground); }
.start.secondary { background: var(--gk-card); color: var(--gk-body); }
.start.plain { background: transparent; color: var(--gk-chrome); }
.start:active { opacity: 0.6; }
.live { will-change: transform, opacity; }
.transcript { pointer-events: none; }
/* The question's type is the host's to turn down: --gk-ask-size / --gk-ask-line. A question's
   declared height has to follow it — the transcript is laid out from those heights. */
.ask { margin: 0; font-size: var(--gk-ask-size, 22px); line-height: var(--gk-ask-line, 26px);
       font-weight: 400; color: var(--gk-body); }

/* The chat: a thread that grows from the bottom, and the field it is typed into. */
.chat { position: absolute; inset: 0; will-change: opacity; }
.messages { position: absolute; left: 0; right: 0; top: 84px; bottom: 104px; overflow-y: auto;
            display: flex; flex-direction: column; scrollbar-width: none; overscroll-behavior: contain;
            -webkit-mask-image: linear-gradient(transparent, #000 72px); mask-image: linear-gradient(transparent, #000 72px); }
.messages::-webkit-scrollbar { display: none; }
.thread { margin-top: auto; padding: 72px 28px 0; display: flex; flex-direction: column; gap: 14px;
          will-change: transform; }
.msg { margin: 0; font-size: 18px; line-height: 23px; color: var(--gk-body); max-width: 300px;
       align-self: flex-start; white-space: pre-wrap; overflow-wrap: anywhere;
       animation: arrive 0.45s cubic-bezier(.2, .7, .2, 1) both; }
.msg.user { align-self: flex-end; max-width: 260px; padding: 9px 16px; border-radius: 20px;
            font-size: 17px; line-height: 22px;
            background: color-mix(in srgb, var(--gk-card) 90%, transparent); }
.msg.seed { animation: none; }
.msg.typing { display: flex; gap: 5px; align-items: center; height: 23px; }
.msg.typing i { width: 6px; height: 6px; border-radius: 3px; background: var(--gk-caption);
                animation: blink 1.1s infinite both; }
.msg.typing i:nth-child(2) { animation-delay: 0.16s; }
.msg.typing i:nth-child(3) { animation-delay: 0.32s; }
@keyframes arrive { from { opacity: 0; transform: translateY(10px); } }
@keyframes blink { 0%, 60%, 100% { opacity: 0.25; } 30% { opacity: 1; } }
.composer { position: absolute; left: 28px; top: 786px; width: 346px; height: 60px; box-sizing: border-box;
            margin: 0; border-radius: 24px; background: var(--gk-card); }
.composer:focus-within { box-shadow: inset 0 0 0 2px var(--gk-body); }
.composer input { position: absolute; left: 22px; top: 19px; width: 262px; height: 22px; margin: 0; padding: 0;
                  border: 0; outline: 0; background: transparent; font: inherit; font-size: 18px; color: var(--gk-body); }
.composer input::placeholder { color: var(--gk-caption); opacity: 1; }
.composer .return { left: 294px; top: 8px; border-radius: 16px; }
@media (prefers-reduced-motion: reduce) { .msg, .msg.typing i { animation: none; } }

.entry { position: absolute; left: 0; top: 0; width: 356px; will-change: transform, opacity; }
.entry .ask { width: 340px; }
.pill {
  position: absolute; left: 251px; width: 105px; height: 40px; box-sizing: border-box; padding: 0 10px;
  border-radius: 20px; background: color-mix(in srgb, var(--gk-card) 90%, transparent);
  font-size: 17px; line-height: 40px; text-align: center; color: var(--gk-body);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

.block { will-change: opacity; }
.block .ask { position: absolute; left: 0; top: 0; width: 321px; will-change: transform; }
.card {
  position: absolute; left: 59px; width: 325px; height: 68px; box-sizing: border-box;
  margin: 0; padding: 0; border: 0; border-radius: 24px; background: var(--gk-card);
  font: inherit; text-align: left; color: var(--gk-body);
  -webkit-tap-highlight-color: transparent;
}
button { cursor: pointer; touch-action: manipulation; }
button.card:active, .done:active { opacity: 0.6; }
button:focus-visible { outline: 2px solid var(--gk-body); outline-offset: 2px; }
.title { position: absolute; left: 26px; top: 24px; font-size: 18px; line-height: 21px; white-space: nowrap; }
.detailed .title { top: 14px; }
.detail { position: absolute; left: 26px; top: 37px; font-size: 14px; line-height: 17px;
          color: var(--gk-caption); white-space: nowrap; }
.chevron { position: absolute; left: 297px; top: 27px; color: var(--gk-caption); }

.field:focus-within { box-shadow: inset 0 0 0 2px var(--gk-body); }
.field input {
  position: absolute; left: 26px; top: 23px; width: 216px; height: 22px; margin: 0; padding: 0;
  border: 0; outline: 0; background: transparent; font: inherit; font-size: 18px; color: var(--gk-body);
}
.field input::placeholder { color: var(--gk-caption); opacity: 1; }
/* **A button inside the field, drawn as one**: outlined, with the card's corner minus its inset,
   so the way to send is not a glyph floating in the field. */
.return {
  position: absolute; left: 269px; top: 12px; width: 44px; height: 44px; box-sizing: border-box;
  margin: 0; padding: 0; border: 1.5px solid currentColor; border-radius: 12px;
  background: transparent; color: var(--gk-body); display: grid; place-items: center;
}
.return:disabled { color: color-mix(in srgb, var(--gk-caption) 55%, transparent); cursor: default; }
.return:disabled svg { color: var(--gk-caption); }
.return:not(:disabled):active { opacity: 0.6; }

.signoff { will-change: opacity; }
.rule { position: absolute; left: 28px; top: 604px; width: 346px; height: 1px;
        background: color-mix(in srgb, var(--gk-caption) 30%, transparent); }
.signoff .ask { position: absolute; left: 28px; top: 644px; width: 321px; }
.done {
  position: absolute; left: 72px; top: 777px; width: 258px; height: 48px; margin: 0; padding: 0;
  border: 0; border-radius: 24px; font: inherit; font-size: 16px; font-weight: 500; color: #fff;
  background: linear-gradient(to right, rgb(255 145 120), rgb(237 189 18));
}
[inert] { pointer-events: none; }
`;

const CHEVRON = `<svg class="chevron" width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 1.5 7 7l-5.5 5.5"/></svg>`;
const RETURN = `<svg width="18" height="16" viewBox="0 0 18 16" fill="none" stroke="currentColor" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 2v5a3 3 0 0 1-3 3H3"/><path d="M6.5 6.5 3 10l3.5 3.5"/></svg>`;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/// A conversation asked over the moving gradient: the field retracting as it advances, the
/// transcript building beneath it, and the question being asked at the bottom —
/// `<gradient-conversation>`.
///
/// **Everything is positioned in the design's own 402 × 874 units** and scaled to the element. The
/// host owns whatever comes *before* the conversation — a splash, a sign-in — and composes this
/// where it wants it; the package deliberately does not know about accounts.
///
/// The element holds `step` and `answers` and announces every move with a `change` event; assign
/// either to drive it from outside. What an answer *does* comes back through `onAction` /
/// `onFieldCommit` / `onFinish`, or the `action` / `fieldcommit` / `finish` events.
export class ConversationView extends Base {
  static gentle = Spring.gentle;
  static design = DESIGN;

  #conversation = null;
  #step = 0;
  #answers = [];
  #palette = GradientPalette.light;
  #onAction = null;
  #onFieldCommit = null;
  #onFinish = null;
  #opening = null;
  #started = true;
  #onOpening = null;

  #title; #subtitle; #buttons; #handover = 0;
  #chat; #messages; #thread; #composer; #chatInput;
  #chatLog = null;               // the exchange, once the questions have handed over to it
  #chatRun = 0;
  #onMessage = null;
  #stage; #background; #rising; #front; #transcript; #live; #signOff; #signOffText;
  #entries = new Map();          // question index → { node, pill, y, presence }
  #blocks = [];                  // the question being asked, and any still fading out
  #liveKey = undefined;
  #springs = {
    frontZoom: new SpringValue(1), frontRise: new SpringValue(0),
    risingZoom: new SpringValue(1), risingRise: new SpringValue(0),
    liveY: new SpringValue(0), signOff: new SpringValue(0),
    risingOpacity: new SpringValue(1), titleY: new SpringValue(429), subtitleY: new SpringValue(479),
    heading: new SpringValue(0), buttons: new SpringValue(0), handover: new SpringValue(1),
    chat: new SpringValue(0), push: new SpringValue(0),
  };
  #frame = 0;
  #resize = null;
  #keyboard = false;
  #answeredAt = -Infinity;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.append(element("style", null, STYLE));
    this.#stage = element("div", "stage");
    this.#background = document.createElement("moving-gradient");
    this.#rising = document.createElement("moving-gradient");
    this.#front = document.createElement("moving-gradient");
    this.#transcript = element("div", "transcript");
    this.#live = element("div", "live");
    this.#live.setAttribute("aria-live", "polite");
    this.#signOff = element("div", "signoff");
    this.#signOffText = element("p", "ask");
    const done = element("button", "done", "Done");
    done.type = "button";
    done.addEventListener("click", () => {
      this.#onFinish?.();
      this.dispatchEvent(new CustomEvent("finish"));
    });
    this.#signOff.append(element("div", "rule"), this.#signOffText, done);
    // Names for `GradientFrameStats`, which otherwise tells layers apart only by size.
    this.#background.label = "background";
    this.#rising.label = "rising";
    this.#front.label = "front";
    this.#title = document.createElement("flicker-text");
    this.#title.className = "heading head";
    this.#subtitle = document.createElement("flicker-text");
    this.#subtitle.className = "heading sub";
    this.#buttons = element("div", "opening");
    this.#chat = element("div", "chat");
    this.#messages = element("div", "messages");
    this.#messages.setAttribute("role", "log");
    this.#messages.setAttribute("aria-live", "polite");
    this.#thread = element("div", "thread");
    this.#messages.append(this.#thread);
    this.#composer = element("form", "composer");
    this.#composer.noValidate = true;
    this.#chatInput = element("input");
    this.#chatInput.type = "text";
    this.#chatInput.autocomplete = "off";
    this.#chatInput.enterKeyHint = "send";
    const send = element("button", "return");
    send.type = "submit";
    send.disabled = true;
    send.setAttribute("aria-label", "Send");
    send.innerHTML = RETURN;
    this.#chatInput.addEventListener("input", () => { send.disabled = this.#chatInput.value.trim() === ""; });
    this.#composer.addEventListener("submit", event => {
      event.preventDefault();
      const text = this.#chatInput.value.trim();
      if (!text) return;
      this.#chatInput.value = "";
      send.disabled = true;
      this.#say(text);
    });
    this.#composer.append(this.#chatInput, send);
    this.#chat.append(this.#messages, this.#composer);
    this.#stage.append(this.#background, this.#rising, this.#front, this.#title, this.#subtitle,
                       this.#buttons, this.#transcript, this.#live, this.#signOff, this.#chat);
    root.append(this.#stage);

    // Focus follows the conversation only for someone driving it from the keyboard; on touch,
    // moving focus into the next question's field would raise the keyboard unasked.
    root.addEventListener("keydown", () => { this.#keyboard = true; });
    root.addEventListener("pointerdown", () => { this.#keyboard = false; });
  }

  connectedCallback() {
    for (const name of ["conversation", "step", "answers", "palette", "opening", "started",
                        "onAction", "onFieldCommit", "onFinish", "onOpening", "onMessage"]) {
      if (Object.prototype.hasOwnProperty.call(this, name)) {
        const value = this[name];
        delete this[name];
        this[name] = value;
      }
    }
    this.#applyPalette();
    this.#place(this.#rising, MovingGradientLayer.rising);
    this.#place(this.#front, MovingGradientLayer.front);
    this.#resize = new ResizeObserver(() => this.#measure());
    this.#resize.observe(this);
    this.#measure();
    this.#sync(false);
  }

  disconnectedCallback() {
    this.#resize?.disconnect();
    cancelAnimationFrame(this.#frame);
    clearTimeout(this.#handover);
    this.#frame = 0;
  }

  // MARK: - What the host sets

  /// The start screen the conversation opens from. Assigning one puts the view back on it.
  get opening() { return this.#opening; }
  set opening(value) {
    this.#opening = value instanceof Opening || value == null ? value : new Opening(value);
    const was = this.#started;
    this.#started = this.#opening == null;
    this.#buildOpening();
    // Already on the start screen (or on the way back to it): only the words change.
    this.#sync(was === this.#started);
  }

  /// False while the start screen is showing. Setting it morphs one into the other.
  get started() { return this.#started; }
  set started(value) {
    value = Boolean(value);
    if (value === this.#started) return;
    this.#started = value;
    this.#sync(true);
  }

  /// Leave the start screen for the first question.
  begin() { this.started = true; }

  /// Runs when a start-screen button is tapped. The host decides what it means — and when to
  /// `begin()`.
  get onOpening() { return this.#onOpening; }
  set onOpening(value) { this.#onOpening = value; }

  get conversation() { return this.#conversation; }
  set conversation(value) {
    // The first conversation arrives in place; one that replaces another is travelled to, so a
    // host can swap the words mid-flight without the layers snapping.
    const replacing = this.#conversation != null;
    this.#conversation = value instanceof Conversation || value == null ? value : new Conversation(value);
    this.#reset();
    this.#sync(replacing);
  }

  get step() { return this.#step; }
  set step(value) {
    if (value === this.#step) return;
    this.#step = value;
    this.#sync(true);
  }

  get answers() { return this.#answers; }
  set answers(value) {
    this.#answers = [...(value ?? [])];
    this.#sync(true);
  }

  get palette() { return this.#palette; }
  set palette(value) {
    this.#palette = value ?? GradientPalette.light;
    if (this.isConnected) { this.#applyPalette(); this.#run(); }
  }

  /// Runs when an answer carries an action. The host decides what an action means.
  get onAction() { return this.#onAction; }
  set onAction(value) { this.#onAction = value; }
  /// The text committed from an inline field, with the question that asked for it.
  get onFieldCommit() { return this.#onFieldCommit; }
  set onFieldCommit(value) { this.#onFieldCommit = value; }
  /// Tapped on the sign-off.
  get onFinish() { return this.#onFinish; }
  set onFinish(value) { this.#onFinish = value; }

  /// Every line of the chat as it is said, `{ role, text }` — the person's and the agent's.
  get onMessage() { return this.#onMessage; }
  set onMessage(value) { this.#onMessage = value; }
  /// The chat so far, oldest first; empty until the questions have handed over to it.
  get messages() { return this.#chatLog ? [...this.#chatLog] : []; }

  /// Back to the first question, with nothing answered.
  restart() {
    this.#answers = [];
    this.#step = 0;
    if (this.#opening) this.#started = false;
    this.#sync(true);
    this.#announce();
  }

  // MARK: - Composition

  /// **A fixed treatment, declared once.** Every colour here is explicit, so anything left
  /// adaptive would follow the *system* and drift against the rest.
  #applyPalette() {
    const palette = this.#palette;
    for (const name of ["ground", "title", "subtitle", "body", "caption", "card", "chrome"]) {
      this.style.setProperty(`--gk-${name}`, palette[name]);
    }
    this.style.colorScheme = palette.scheme;
    this.#place(this.#background, palette.backgroundLayer);
  }

  /// **The scale anchor is the circle's centre, not the element's.** A clipped layer's element is
  /// not centred on its circle — the background and the rising ellipse both run off the frame —
  /// so scaling about the element would slide the circle sideways as it grew.
  #place(view, layer) {
    const visible = layer.visibleRect(DESIGN);
    view.layer = layer;
    view.visible = visible;
    view.style.left = `${layer.origin.x + visible.x}px`;
    view.style.top = `${layer.origin.y + visible.y}px`;
    view.style.transformOrigin = `${layer.size / 2 - visible.x}px ${layer.size / 2 - visible.y}px`;
    view.style.opacity = layer.opacity;
  }

  #measure() {
    const width = this.clientWidth, height = this.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(width / DESIGN.width, height / DESIGN.height);
    this.#stage.style.transform = `scale(${scale})`;
    // The layers render at the density they are shown at, not the density they were authored at.
    for (const view of [this.#background, this.#rising, this.#front]) view.designScale = scale;
  }

  #buildOpening() {
    this.#buttons.replaceChildren();
    (this.#opening?.buttons ?? []).forEach((button, index) => {
      const node = element("button", `start ${button.style}`, button.title);
      node.type = "button";
      node.style.top = `${682 + index * 58}px`;
      node.addEventListener("click", () => {
        if (this.#started) return;
        this.#onOpening?.(button.action, button);
        this.dispatchEvent(new CustomEvent("opening", { detail: { action: button.action, button } }));
      });
      this.#buttons.append(node);
    });
  }

  #reset() {
    for (const entry of this.#entries.values()) entry.node.remove();
    this.#entries.clear();
    for (const block of this.#blocks) block.node.remove();
    this.#blocks = [];
    this.#liveKey = undefined;
  }

  /// Lay everything out for the current step. Every moving thing is a spring's target; nothing is
  /// positioned by hand twice.
  #sync(animated) {
    const conversation = this.#conversation;
    if (!conversation || !this.isConnected) return;
    if (MovingGradientView.respectsReducedMotion
        && globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) animated = false;
    const now = seconds();
    const step = Math.min(Math.max(0, this.#step), conversation.stepCount - 1);
    const progress = conversation.progress(step);
    const motion = conversation.motion, springs = this.#springs;

    // **The layers animate by transform, never by re-rendering at a new size.**
    // Before it begins the front circle sits at rest and the rising one waits above the frame.
    const started = this.#started, opening = this.#opening;
    const chat = started && conversation.isSignOff(step) ? conversation.chat : null;
    const front = chat ? chat.front : started ? motion.pose(motion.front, progress) : { zoom: 1, rise: 0 };
    const rising = chat ? chat.rising : started ? motion.pose(motion.rising, progress) : Opening.risingRest;
    springs.frontZoom.set(front.zoom, now, animated);
    springs.frontRise.set(front.rise, now, animated);
    springs.risingZoom.set(rising.zoom, now, animated);
    springs.risingRise.set(rising.rise, now, animated);
    springs.risingOpacity.set(started ? 1 : 0, now, animated);
    // **It idles rather than being removed** — nothing is drawn for a layer nobody can see.
    this.#rising.isActive = started || animated;
    springs.liveY.set(motion.value(motion.liveY, progress), now, animated);
    springs.signOff.set(started && !chat && conversation.isSignOff(step) ? 1 : 0, now, animated);

    // **The chat takes the transcript over rather than sitting beside it**: what was asked and
    // answered becomes the top of the thread, so the exchange reads as one conversation that
    // simply stopped offering cards.
    springs.chat.set(chat ? 1 : 0, now, animated);
    this.#chat.inert = !chat;
    if (chat && !this.#chatLog) this.#openChat(chat, animated);
    if (!chat && this.#chatLog) { this.#chatLog = null; this.#chatRun++; }

    // **Welcome only greets; it does not stay.** Once the first question is answered the heading
    // would sit in the band the transcript is moving into.
    const heading = started ? opening?.greeting : opening;
    this.#title.text = heading?.title ?? "";
    this.#subtitle.text = heading?.subtitle ?? "";
    this.#subtitle.classList.toggle("greeting", started);
    springs.titleY.set(started ? 429 : 526, now, animated);
    springs.subtitleY.set(started ? 479 : 586, now, animated);
    springs.heading.set(heading && step === 0 && !chat ? 1 : 0, now, animated);

    // The buttons leave through the bottom edge, fading ahead of their travel; the question comes
    // in **only once they have gone** — they occupy overlapping bands, and crossing in flight
    // reads as two screens fighting rather than one handing over.
    springs.buttons.set(started ? 260 : 0, now, animated);
    this.#buttons.classList.toggle("gone", started);
    this.#buttons.inert = started;
    this.#live.inert = !started;
    clearTimeout(this.#handover);
    if (started && animated && springs.handover.target !== 1) {
      this.#handover = setTimeout(() => {
        springs.handover.set(1, seconds(), true);
        this.#run();
      }, Opening.handoverDelay * 1000);
    } else {
      springs.handover.set(started ? 1 : 0, now, animated);
    }

    // The transcript: what has been answered, oldest first, each with its answer as a pill.
    const answered = Math.min(this.#answers.length, conversation.questions.length);
    for (const [index, entry] of this.#entries) {
      if (index >= answered) { entry.node.remove(); this.#entries.delete(index); }
    }
    for (let index = 0; index < answered; index++) {
      const question = conversation.questions[index];
      const y = conversation.entryY(index, step);
      let entry = this.#entries.get(index);
      if (!entry) {
        // **A new entry arrives in place and fades in**; it is the older ones that travel.
        const node = element("div", "entry");
        const pill = element("span", "pill");
        pill.style.top = `${question.height + 15}px`;
        node.append(element("p", "ask", question.ask), pill);
        this.#transcript.append(node);
        entry = { node, pill, y: new SpringValue(y), presence: new SpringValue(animated ? 0 : 1) };
        entry.presence.set(1, now, animated);
        this.#entries.set(index, entry);
      }
      entry.pill.textContent = this.#answers[index].text;
      entry.y.set(y, now, animated);
    }

    // The question being asked. The one it replaces fades out underneath it.
    const question = conversation.question(step);
    const key = question ? question.id : null;
    if (key !== this.#liveKey) {
      const hadFocus = this.#keyboard && this.shadowRoot.activeElement != null;
      for (const block of this.#blocks) {
        block.leaving = true;
        block.node.inert = true;
        block.presence.set(0, now, animated);
      }
      this.#liveKey = key;
      let block = null;
      if (question) {
        block = this.#buildBlock(question);
        block.presence = new SpringValue(animated ? 0 : 1);
        block.presence.set(1, now, animated);
        this.#blocks.push(block);
        this.#live.append(block.node);
      }
      this.#signOffText.textContent = conversation.signOff;
      if (hadFocus) {
        (block?.node ?? this.#signOff).querySelector("button, input")?.focus({ preventScroll: true });
      }
    }

    this.#signOff.inert = !(started && !chat && conversation.isSignOff(step));
    this.#run();
  }

  #run() {
    cancelAnimationFrame(this.#frame);
    const loop = () => {
      this.#frame = this.#apply(seconds()) ? requestAnimationFrame(loop) : 0;
    };
    loop();
  }

  /// Read every spring and write it to the page. Returns whether anything is still moving.
  #apply(now) {
    let moving = false;
    const read = spring => { const value = spring.at(now); moving ||= spring.active; return value; };
    const springs = this.#springs;

    this.#front.style.transform =
      `translate3d(0, ${read(springs.frontRise)}px, 0) scale(${read(springs.frontZoom)})`;
    this.#rising.style.transform =
      `translate3d(0, ${read(springs.risingRise)}px, 0) scale(${read(springs.risingZoom)})`;
    const risingOpacity = clamp01(read(springs.risingOpacity));
    const chatting = clamp01(read(springs.chat));
    const calm = this.#conversation?.chat?.calm ?? { background: 1, rising: 1 };
    const ease = share => 1 + (share - 1) * chatting;
    this.#rising.style.opacity = MovingGradientLayer.rising.opacity * risingOpacity * ease(calm.rising);
    this.#background.style.opacity = this.#palette.backgroundLayer.opacity * ease(calm.background);
    if (!this.#started && risingOpacity === 0) this.#rising.isActive = false;

    const heading = clamp01(read(springs.heading));
    this.#title.style.transform = `translate3d(0, ${read(springs.titleY)}px, 0)`;
    this.#subtitle.style.transform = `translate3d(0, ${read(springs.subtitleY)}px, 0)`;
    this.#title.style.opacity = this.#subtitle.style.opacity = heading;
    this.#buttons.style.transform = `translate3d(0, ${read(springs.buttons)}px, 0)`;
    const handover = read(springs.handover);
    this.#live.style.transform = `translate3d(0, ${(1 - handover) * 320}px, 0)`;
    this.#live.style.opacity = clamp01(handover);

    this.#chat.style.opacity = chatting;
    this.#thread.style.transform = `translate3d(0, ${read(springs.push)}px, 0)`;
    if (chatting === 0 && !this.#chatLog && this.#thread.firstChild) this.#thread.replaceChildren();

    for (const entry of this.#entries.values()) {
      const y = read(entry.y);
      entry.node.style.transform = `translate3d(28px, ${y}px, 0)`;
      entry.node.style.opacity = Conversation.entryOpacity(y) * clamp01(read(entry.presence)) * (1 - chatting);
    }

    const liveY = read(springs.liveY);
    this.#blocks = this.#blocks.filter(block => {
      block.node.style.opacity = clamp01(read(block.presence));
      block.ask.style.transform = `translate3d(28px, ${liveY}px, 0)`;
      if (block.leaving && !block.presence.active) { block.node.remove(); return false; }
      return true;
    });

    this.#signOff.style.opacity = clamp01(read(springs.signOff));
    return moving;
  }

  // MARK: - The question

  #buildBlock(question) {
    const node = element("div", "block");
    const ask = element("p", "ask", question.ask);
    node.append(ask);
    const input = question.input;
    if (input.kind === "choice") {
      input.choices.forEach((choice, index) => {
        node.append(this.#card(677 + index * 77, choice.title, choice.detail, () => {
          this.#record(choice.answer, question, () => {
            if (choice.action == null) return;
            this.#onAction?.(choice.action, question, choice);
            this.dispatchEvent(new CustomEvent("action", { detail: { action: choice.action, question, choice } }));
          });
        }));
      });
    } else {
      // **Asked inline**: the answer is a field on this sheet rather than a screen handed off to.
      // Submitting commits it; the card below is still the way past.
      node.append(this.#fieldCard(677, question));
      node.append(this.#card(754, input.skip, null, () => this.#record(input.skip, question)));
    }
    return { node, ask, leaving: false };
  }

  #card(top, title, detail, action) {
    const card = element("button", detail ? "card detailed" : "card");
    card.type = "button";
    card.style.top = `${top}px`;
    card.append(element("span", "title", title));
    if (detail) card.append(element("span", "detail", detail));
    card.insertAdjacentHTML("beforeend", CHEVRON);
    card.addEventListener("click", action);
    return card;
  }

  #fieldCard(top, question) {
    const card = element("form", "card field");
    card.style.top = `${top}px`;
    card.noValidate = true;
    const field = element("input");
    field.type = "text";
    field.placeholder = question.input.placeholder;
    field.setAttribute("aria-label", question.ask);
    field.autocapitalize = "words";
    field.autocomplete = "off";
    field.setAttribute("autocorrect", "off");
    field.spellcheck = false;
    field.enterKeyHint = "next";
    const commit = element("button", "return");
    commit.type = "submit";
    commit.disabled = true;
    commit.setAttribute("aria-label", "Continue");
    commit.innerHTML = RETURN;
    field.addEventListener("input", () => { commit.disabled = field.value.trim() === ""; });
    card.addEventListener("submit", event => {
      event.preventDefault();
      // An empty field is not an answer — the card below is how you decline, so submitting
      // nothing does nothing rather than silently skipping.
      const text = field.value.trim();
      if (!text) return;
      this.#record(text, question, () => {
        this.#onFieldCommit?.(question, text);
        this.dispatchEvent(new CustomEvent("fieldcommit", { detail: { question, text } }));
      });
    });
    card.append(field, commit);
    return card;
  }

  // MARK: - The chat

  #openChat(chat, animated) {
    const conversation = this.#conversation;
    this.#chatLog = [];
    this.#chatRun++;
    this.#thread.replaceChildren();
    this.#chatInput.placeholder = chat.placeholder;
    this.#chatInput.setAttribute("aria-label", chat.placeholder);
    this.#chatInput.value = "";
    // What the questions already settled, as the thread's beginning.
    this.#answers.slice(0, conversation.questions.length).forEach((answer, index) => {
      this.#line("agent", conversation.questions[index].ask, { seed: true });
      this.#line("user", answer.text, { seed: true });
    });
    this.#line("agent", chat.greeting, { animated });
    if (this.#keyboard) this.#chatInput.focus({ preventScroll: true });
  }

  /// Add a line to the thread. **The thread is pushed up by a spring, not by layout**: the new
  /// line takes its room at once and everything is offset down by exactly that much, then let go.
  #line(role, text, { seed = false, animated = true, typing = false, replacing = null } = {}) {
    const node = element("p", `msg ${role}${seed ? " seed" : ""}${typing ? " typing" : ""}`, typing ? null : text);
    if (typing) node.append(element("i"), element("i"), element("i"));
    const before = this.#thread.offsetHeight;
    replacing?.remove();
    this.#thread.append(node);
    this.#messages.scrollTop = this.#messages.scrollHeight;
    if (!typing) {
      const line = { role, text };
      this.#chatLog.push(line);
      if (!seed) {
        this.#onMessage?.(line);
        this.dispatchEvent(new CustomEvent("message", { detail: line }));
      }
    }
    if (!seed && animated) {
      const now = seconds(), springs = this.#springs;
      const grown = this.#thread.offsetHeight - before;
      springs.push.set(springs.push.at(now) + grown, now, false);
      springs.push.set(0, now, true);
      this.#run();
    }
    return node;
  }

  async #say(text) {
    const chat = this.#conversation?.chat;
    if (!chat || !this.#chatLog) return;
    this.#line("user", text);
    if (!chat.reply) return;
    const run = ++this.#chatRun;
    const waiting = this.#line("agent", "", { typing: true });
    let answer = null;
    try { answer = await chat.reply(text, [...this.#chatLog]); } catch (error) { console.error(error); }
    // The conversation was restarted, or a newer line overtook this one, while it was being answered.
    if (run !== this.#chatRun || !this.#chatLog) { waiting.remove(); return; }
    if (answer) this.#line("agent", String(answer), { replacing: waiting }); else waiting.remove();
  }

  // MARK: - Advancing

  /// **The transcript and the step move in the same update**, so the entry just added is laid out
  /// by the step it belongs to rather than the one before it.
  ///
  /// `effect` is what the answer does — the host's action, the field's commit. It runs only once
  /// the answer has been accepted, so a refused tap has no side effects either.
  #record(text, question, effect) {
    // A second tap on a card that is already on its way out is not a second answer — and nor is
    // one that lands on the next question's card, which arrives in the same place under the same
    // finger before anyone could have read it.
    const now = seconds();
    if (this.#conversation?.question(this.#step) !== question || now - this.#answeredAt < 0.3) return;
    this.#answeredAt = now;
    effect?.();
    this.shadowRoot.activeElement?.blur?.();
    this.#answers = [...this.#answers, new Answer({ id: question.id, text })];
    this.#step += 1;
    this.#sync(true);
    this.#announce();
  }

  #announce() {
    this.dispatchEvent(new CustomEvent("change", {
      detail: { step: this.#step, answers: [...this.#answers] },
    }));
  }
}

globalThis.customElements?.get("gradient-conversation")
  ?? globalThis.customElements?.define("gradient-conversation", ConversationView);
