import CoreGraphics
import Foundation

/// A conversational onboarding flow: the questions, and where the gradient behind them sits while
/// each is being asked.
///
/// **This is values, not views.** The view renders whatever is in here, so adding, cutting or
/// reordering a question is an edit to a list rather than to a layout — and the gradient's travel
/// re-spaces itself to match. That property is not decorative: the flow this was extracted from
/// gained a question late and the motion absorbed it without a line changing.
///
/// Generic over `Action` so a consumer keeps its own typed vocabulary of what an answer *does*.
/// Pass `Never` for a flow that only records answers.
public struct Conversation<Action> {
    public var questions: [Question<Action>]
    /// Shown on the last step, which has no question.
    public var signOff: String
    public var motion: Motion

    public init(questions: [Question<Action>], signOff: String, motion: Motion = .figma) {
        self.questions = questions
        self.signOff = signOff
        self.motion = motion
    }

    /// The sign-off is a step like any other — it is the last one.
    public var stepCount: Int { questions.count + 1 }

    /// Progress through the conversation: 0 at the first question, 1 at the sign-off.
    public func progress(step: Int) -> CGFloat {
        stepCount > 1 ? CGFloat(step) / CGFloat(stepCount - 1) : 1
    }

    public func isSignOff(step: Int) -> Bool { step >= questions.count }

    /// The question being asked, or `nil` on the sign-off.
    public func question(at step: Int) -> Question<Action>? {
        questions.indices.contains(step) ? questions[step] : nil
    }

    /// Where the `index`-th answered question sits while `step` is being asked.
    ///
    /// **Derived from the live question, not tabulated.** The design's own frames all put the newest
    /// answered entry exactly `entryGap` above the live one, so deriving it is what lets a question
    /// be added — a table of tops had a row per frame and nothing to say about one more. Each entry
    /// steps by *its own* height, so a three-line question cannot crowd the one above it.
    ///
    /// Entries run off the top once there are more than the design ever drew. They dissolve into
    /// the field via `entryOpacity` rather than being clipped against it.
    public func entryY(index: Int, step: Int) -> CGFloat {
        let live = motion.value(motion.liveY, at: progress(step: step))
        let gap = isSignOff(step: step) ? motion.signOffGap : motion.entryGap
        var y = live - gap
        for i in stride(from: step - 1, to: index, by: -1) {
            y -= motion.entryGap + (questions[i].height - Question<Action>.twoLineHeight)
        }
        return y
    }

    /// Entries dissolve as they leave the top rather than being cut off by it.
    public static func entryOpacity(y: CGFloat) -> Double {
        Double(min(1, max(0, (y - 8) / 80)))
    }
}

// MARK: - A question

public struct Question<Action>: Identifiable {
    /// What tapping an answer does. `nil` is "nothing, carry on" — the skip path.
    public struct Choice {
        public let title: String
        public let detail: String?
        /// What the pill reads once this has been chosen. Usually shorter than the title.
        public let answer: String
        public let action: Action?

        public init(title: String, detail: String? = nil, answer: String, action: Action? = nil) {
            self.title = title; self.detail = detail; self.answer = answer; self.action = action
        }
    }

    public enum Input {
        /// Cards, one per choice.
        case choice([Choice])
        /// **Asked inline** — a field on the sheet rather than a screen handed off to. `skip` is the
        /// card below it, and its label is also what the pill reads if it is taken.
        case field(placeholder: String, skip: String)
    }

    /// The height a two-line question occupies, and the baseline `entryY` measures against.
    public static var twoLineHeight: CGFloat { 52 }

    public let id: String
    public let ask: String
    /// The question's own text height — 52 for two lines, 78 for three. The answer pill hangs off
    /// it and the entry above steps by it.
    public let height: CGFloat
    public let input: Input

    public init(id: String, ask: String, height: CGFloat = Question.twoLineHeight, input: Input) {
        self.id = id; self.ask = ask; self.height = height; self.input = input
    }
}

/// An answered question: the pill's text, kept beside the question it answers.
public struct Answer: Identifiable, Equatable {
    public let id: String
    public let text: String
    public init(id: String, text: String) { self.id = id; self.text = text }
}

// MARK: - What comes before the first question

/// The screen the conversation opens from, and the greeting it morphs into.
///
/// **One composition that morphs, not two screens that replace each other** — the front circle the
/// start screen is built around is the same one the conversation retracts, so the view has to own
/// both. It still knows nothing about accounts: a button runs whatever the host gives it, and it is
/// the host that decides when to begin, by setting `isStarted`.
public struct Opening {
    public struct Button: Identifiable {
        public enum Style { case primary, secondary, plain }
        public var id: String { title }
        public let title: String
        public let style: Style
        public let action: @MainActor () -> Void
        public init(title: String, style: Style = .primary, action: @escaping @MainActor () -> Void) {
            self.title = title; self.style = style; self.action = action
        }
    }

    /// Shown over the first question, and gone once it is answered.
    public struct Greeting {
        public let title: String
        public let subtitle: String
        public init(title: String, subtitle: String) { self.title = title; self.subtitle = subtitle }
    }

    public let title: String
    public let subtitle: String
    /// Top to bottom.
    public let buttons: [Button]
    public let greeting: Greeting?

    public init(title: String, subtitle: String, buttons: [Button], greeting: Greeting? = nil) {
        self.title = title; self.subtitle = subtitle; self.buttons = buttons; self.greeting = greeting
    }

    /// The rising layer before the conversation begins: 484 across and 330 above where it lands.
    public static var risingRest: Pose { Pose(zoom: 484.0 / 690.0, rise: -330) }
    /// How long the first question waits for the buttons to clear out of its band.
    public static var handoverDelay: TimeInterval { 0.26 }
}

// MARK: - Where the gradient sits

/// One layer's pose: a zoom about the circle's own centre, and a rise.
///
/// **Never a new size.** Changing a layer's size reallocates its textures, which on a spring means
/// reallocating every frame; a scale and an offset cost nothing and look the same.
public struct Pose: Equatable, Sendable {
    public var zoom: CGFloat
    public var rise: CGFloat
    public init(zoom: CGFloat, rise: CGFloat) { self.zoom = zoom; self.rise = rise }
}

/// The travel, as curves rather than per-step tables.
///
/// **Control points on a curve, not a table indexed by step.** The source design drew three
/// questions and a sign-off, so it had exactly four poses. Splitting one question made five steps,
/// and a table would have had nothing to say about the new one. Read as a curve over progress, the
/// travel re-spaces itself whenever a question is added or cut.
public struct Motion: Sendable {
    public var front: [Pose]
    public var rising: [Pose]
    /// Where the question being asked sits, per control point.
    public var liveY: [CGFloat]
    /// A two-line entry and the air under it — how far above the live question the newest
    /// answered one sits.
    public var entryGap: CGFloat
    /// The sign-off needs more, because the rule above it sits in the gap.
    public var signOffGap: CGFloat

    public init(front: [Pose], rising: [Pose], liveY: [CGFloat],
                entryGap: CGFloat = 155, signOffGap: CGFloat = 221) {
        self.front = front; self.rising = rising; self.liveY = liveY
        self.entryGap = entryGap; self.signOffGap = signOffGap
    }

    /// The measured Figma travel, in the design's own 402 × 874 units.
    ///
    /// Derived from node geometry, and the trap on the way in is worth repeating: Figma's
    /// `get_metadata` reports these vertically-flipped ellipses by their **bottom** edge, not their
    /// origin. The tops below are already corrected, and these are the zooms and rises that follow
    /// from them against each layer's own base rect.
    ///
    /// Front — base 230 at (86, 314), centre at rest y 429:
    ///   202 @ centre 299 · 224 @ 249 · 178 @ 175 · 70 @ 78
    ///
    /// Rising — base 690 at (−144, −303), centre at rest y 42:
    ///   690 @ 42 · 690 @ 3 · 690 @ −142 · 616 @ −195
    ///
    /// The rising layer's first control point comes out as zoom 1 / rise 0 — exactly the pose the
    /// original shipped by hand, which is what says the corrected geometry is right.
    public static let figma = Motion(
        front: [
            Pose(zoom: 202.0 / 230.0, rise: 299 - 429),
            Pose(zoom: 224.0 / 230.0, rise: 249 - 429),
            Pose(zoom: 178.0 / 230.0, rise: 175 - 429),
            Pose(zoom:  70.0 / 230.0, rise:  78 - 429),
        ],
        rising: [
            Pose(zoom: 1,             rise:   42 - 42),
            Pose(zoom: 1,             rise:    3 - 42),
            Pose(zoom: 1,             rise: -142 - 42),
            Pose(zoom: 616.0 / 690.0, rise: -195 - 42),
        ],
        liveY: [576, 601, 574, 644]
    )

    /// Sample a pose curve at `progress` in 0…1, control points spread evenly across it.
    public func pose(_ curve: [Pose], at progress: CGFloat) -> Pose {
        guard curve.count > 1 else { return curve.first ?? Pose(zoom: 1, rise: 0) }
        let span = CGFloat(curve.count - 1)
        let x = min(1, max(0, progress)) * span
        let i = min(curve.count - 2, max(0, Int(x)))
        let u = x - CGFloat(i)
        return Pose(zoom: curve[i].zoom + (curve[i + 1].zoom - curve[i].zoom) * u,
                    rise: curve[i].rise + (curve[i + 1].rise - curve[i].rise) * u)
    }

    public func value(_ curve: [CGFloat], at progress: CGFloat) -> CGFloat {
        guard curve.count > 1 else { return curve.first ?? 0 }
        let span = CGFloat(curve.count - 1)
        let x = min(1, max(0, progress)) * span
        let i = min(curve.count - 2, max(0, Int(x)))
        return curve[i] + (curve[i + 1] - curve[i]) * (x - CGFloat(i))
    }
}
