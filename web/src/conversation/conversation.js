/// A conversational onboarding flow: the questions, and where the gradient behind them sits while
/// each is being asked.
///
/// **This is values, not views.** The view renders whatever is in here, so adding, cutting or
/// reordering a question is an edit to a list rather than to a layout — and the gradient's travel
/// re-spaces itself to match.
///
/// The counterpart of `Conversation.swift`. An answer's `action` is whatever the host wants it to
/// be — a string, an object, a function; the view hands it back untouched.
export class Conversation {
  constructor({ questions, signOff = "", chat = null, motion = Motion.figma }) {
    this.questions = questions;
    /// Shown on the last step, which has no question.
    this.signOff = signOff;
    /// **Instead of the sign-off**: the last step becomes an open exchange, typed rather than
    /// chosen. With one of these there is no Done button and `signOff` is not shown.
    this.chat = chat instanceof Chat || chat == null ? chat : new Chat(chat);
    this.motion = motion;
  }

  /// The sign-off is a step like any other — it is the last one.
  get stepCount() { return this.questions.length + 1; }

  /// Progress through the conversation: 0 at the first question, 1 at the sign-off.
  progress(step) { return this.stepCount > 1 ? step / (this.stepCount - 1) : 1; }

  isSignOff(step) { return step >= this.questions.length; }

  /// The question being asked, or `null` on the sign-off.
  question(step) { return this.questions[step] ?? null; }

  /// Where the `index`-th answered question sits while `step` is being asked.
  ///
  /// **Derived from the live question, not tabulated.** The design's own frames all put the newest
  /// answered entry exactly `entryGap` above the live one, so deriving it is what lets a question
  /// be added. Each entry steps by *its own* height, so a three-line question cannot crowd the one
  /// above it.
  ///
  /// Entries run off the top once there are more than the design ever drew. They dissolve into
  /// the field via `entryOpacity` rather than being clipped against it.
  entryY(index, step) {
    const motion = this.motion;
    const live = motion.value(motion.liveY, this.progress(step));
    let y = live - (this.isSignOff(step) ? motion.signOffGap : motion.entryGap);
    for (let i = step - 1; i > index; i--) {
      y -= motion.entryGap + (this.questions[i].height - Question.twoLineHeight);
    }
    return y;
  }

  /// Entries dissolve as they leave the top rather than being cut off by it.
  static entryOpacity(y) { return Math.min(1, Math.max(0, (y - 8) / 80)); }
}

// MARK: - A question

/// What tapping an answer does. A missing `action` is "nothing, carry on" — the skip path.
export class Choice {
  constructor({ title, detail = null, answer, action = null }) {
    this.title = title;
    this.detail = detail;
    /// What the pill reads once this has been chosen. Usually shorter than the title.
    this.answer = answer;
    this.action = action;
  }
}

export const Input = {
  /// Cards, one per choice.
  choice(choices) {
    return { kind: "choice", choices: choices.map(c => (c instanceof Choice ? c : new Choice(c))) };
  },
  /// **Asked inline** — a field on the sheet rather than a screen handed off to. `skip` is the
  /// card below it, and its label is also what the pill reads if it is taken.
  field({ placeholder, skip }) { return { kind: "field", placeholder, skip }; },
};

export class Question {
  /// The height a two-line question occupies, and the baseline `entryY` measures against.
  static twoLineHeight = 52;

  constructor({ id, ask, height = Question.twoLineHeight, input }) {
    this.id = id;
    this.ask = ask;
    /// The question's own text height — 52 for two lines, 78 for three. The answer pill hangs off
    /// it and the entry above steps by it.
    this.height = height;
    this.input = input;
  }
}

/// An answered question: the pill's text, kept beside the question it answers.
export class Answer {
  constructor({ id, text }) { this.id = id; this.text = text; }
}

// MARK: - What comes after the last question

/// The open conversation the questions hand over to: the agent says something, the person types
/// back.
///
/// **The view does not know who is answering.** `reply` is the host's — a model, a script, a
/// person — and may take as long as it likes; the view shows that it is waiting.
export class Chat {
  constructor({ greeting, placeholder = "Message", reply = null, front, rising, calm }) {
    /// The agent's first line, said as the questions end.
    this.greeting = greeting;
    this.placeholder = placeholder;
    /// `(text, messages) => string | Promise<string>` — what the agent says back. `messages` is
    /// the whole exchange so far, oldest first, as `{ role: "agent" | "user", text }`.
    this.reply = reply;
    /// Where the layers sit for the chat: further up and smaller than the sign-off drew them, so
    /// the field is a mark at the top of the page rather than a third of it.
    this.front = front ?? new Pose(44 / 230, 56 - 429);
    this.rising = rising ?? new Pose(560 / 690, -292);
    /// **The field steps back once there is reading to do.** How much of each layer's own opacity
    /// is left during the chat: the wash behind everything, and the glow at the top.
    this.calm = { background: 0.3, rising: 0.3, ...calm };
  }
}

// MARK: - What comes before the first question

/// The screen the conversation opens from, and the greeting it morphs into.
///
/// **One composition that morphs, not two screens that replace each other** — the front circle the
/// start screen is built around is the same one the conversation retracts, so the view has to own
/// both. It still knows nothing about accounts: a button carries whatever `action` the host gives
/// it, and it is the host that decides when to begin (`started`, or `begin()`).
export class Opening {
  constructor({ title, subtitle = "", buttons = [], greeting = null }) {
    this.title = title;
    this.subtitle = subtitle;
    /// Top to bottom. `style` is "primary" (filled), "secondary" (card) or "plain" (label only).
    this.buttons = buttons.map(b => ({ title: b.title, style: b.style ?? "primary", action: b.action ?? null }));
    /// `{ title, subtitle }` shown over the first question, and gone once it is answered.
    this.greeting = greeting;
  }

  /// The rising layer before the conversation begins: 484 across and 330 above where it lands.
  static risingRest = { zoom: 484 / 690, rise: -330 };
  /// How long the first question waits for the buttons to clear out of its band.
  static handoverDelay = 0.26;
}

// MARK: - Where the gradient sits

/// One layer's pose: a zoom about the circle's own centre, and a rise.
///
/// **Never a new size.** Changing a layer's size reallocates its textures, which on a spring means
/// reallocating every frame; a scale and an offset cost nothing and look the same.
export class Pose {
  constructor(zoom, rise) { this.zoom = zoom; this.rise = rise; }
}

/// The travel, as curves rather than per-step tables.
///
/// **Control points on a curve, not a table indexed by step.** The source design drew three
/// questions and a sign-off, so it had exactly four poses. Read as a curve over progress, the
/// travel re-spaces itself whenever a question is added or cut.
export class Motion {
  constructor({ front, rising, liveY, entryGap = 155, signOffGap = 221 }) {
    this.front = front;
    this.rising = rising;
    /// Where the question being asked sits, per control point.
    this.liveY = liveY;
    /// A two-line entry and the air under it — how far above the live question the newest
    /// answered one sits.
    this.entryGap = entryGap;
    /// The sign-off needs more, because the rule above it sits in the gap.
    this.signOffGap = signOffGap;
  }

  /// Sample a pose curve at `progress` in 0…1, control points spread evenly across it.
  pose(curve, progress) {
    if (curve.length < 2) return curve[0] ?? new Pose(1, 0);
    const { i, u } = segment(curve.length, progress);
    return new Pose(curve[i].zoom + (curve[i + 1].zoom - curve[i].zoom) * u,
                    curve[i].rise + (curve[i + 1].rise - curve[i].rise) * u);
  }

  value(curve, progress) {
    if (curve.length < 2) return curve[0] ?? 0;
    const { i, u } = segment(curve.length, progress);
    return curve[i] + (curve[i + 1] - curve[i]) * u;
  }
}

function segment(count, progress) {
  const x = Math.min(1, Math.max(0, progress)) * (count - 1);
  const i = Math.min(count - 2, Math.max(0, Math.trunc(x)));
  return { i, u: x - i };
}

/// The measured Figma travel, in the design's own 402 × 874 units.
///
/// Front — base 230 at (86, 314), centre at rest y 429:
///   202 @ centre 299 · 224 @ 249 · 178 @ 175 · 70 @ 78
///
/// Rising — base 690 at (−144, −303), centre at rest y 42:
///   690 @ 42 · 690 @ 3 · 690 @ −142 · 616 @ −195
///
/// See `Conversation.swift` for how these were derived and the trap on the way in.
Motion.figma = new Motion({
  front: [
    new Pose(202 / 230, 299 - 429),
    new Pose(224 / 230, 249 - 429),
    new Pose(178 / 230, 175 - 429),
    new Pose(70 / 230, 78 - 429),
  ],
  rising: [
    new Pose(1, 42 - 42),
    new Pose(1, 3 - 42),
    new Pose(1, -142 - 42),
    new Pose(616 / 690, -195 - 42),
  ],
  liveY: [576, 601, 574, 644],
});
