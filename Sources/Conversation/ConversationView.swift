import MovingGradient
import SwiftUI

/// A conversation asked over the moving gradient: the field retracting as it advances, the
/// transcript building beneath it, and the question being asked at the bottom.
///
/// **Everything is positioned in the design's own 402 × 874 units** and scaled to the device. The
/// host owns whatever comes *before* the conversation — a splash, a sign-in — and composes this
/// where it wants it; the package deliberately does not know about accounts.
public struct ConversationView<Action>: View {
    public let conversation: Conversation<Action>
    @Binding public var step: Int
    @Binding public var answers: [Answer]
    public var palette: GradientPalette
    /// Runs when an answer carries one. The host decides what an action means.
    public var onAction: (Action) -> Void
    /// The text committed from an inline field, with the question that asked for it.
    public var onFieldCommit: (Question<Action>, String) -> Void
    /// Tapped on the sign-off.
    public var onFinish: () -> Void

    @State private var fieldText = ""
    @FocusState private var fieldFocused: Bool

    /// **Figma's "Gentle" smart-animate spring**, transcribed: mass 1, stiffness 100, damping 15 —
    /// a damping ratio of 0.75, so the settle is a lean into place rather than a bounce.
    public static var gentle: Animation { .interpolatingSpring(mass: 1, stiffness: 100, damping: 15) }

    private static var design: CGSize { CGSize(width: 402, height: 874) }

    public init(conversation: Conversation<Action>,
                step: Binding<Int>,
                answers: Binding<[Answer]>,
                palette: GradientPalette = .light,
                onAction: @escaping (Action) -> Void = { _ in },
                onFieldCommit: @escaping (Question<Action>, String) -> Void = { _, _ in },
                onFinish: @escaping () -> Void = {}) {
        self.conversation = conversation
        self._step = step
        self._answers = answers
        self.palette = palette
        self.onAction = onAction
        self.onFieldCommit = onFieldCommit
        self.onFinish = onFinish
    }

    private var progress: CGFloat { conversation.progress(step: step) }
    private var isSignOff: Bool { conversation.isSignOff(step: step) }
    private var liveQuestion: Question<Action>? { conversation.question(at: step) }

    public var body: some View {
        GeometryReader { proxy in
            let scale = min(proxy.size.width / Self.design.width,
                            proxy.size.height / Self.design.height)
            canvas(scale: scale)
                .frame(width: Self.design.width, height: Self.design.height)
                .scaleEffect(scale)
                .position(x: proxy.size.width / 2, y: proxy.size.height / 2)
        }
        .background(palette.ground)
        .ignoresSafeArea()
        // **A fixed treatment, declared once.** Every colour here is explicit, so anything left
        // adaptive would follow the *system* and drift against the rest.
        .environment(\.colorScheme, palette.scheme)
    }

    // MARK: - Composition

    /// **Overlays on a fixed-size base, not a `ZStack`.** A ZStack sizes to its largest child, and
    /// the background layer is 1046pt across — inside a 402×874 stack it inflates the stack and a
    /// `.frame` then *centres* the whole composition instead of anchoring it.
    private func canvas(scale: CGFloat) -> some View {
        Color.clear
            .frame(width: Self.design.width, height: Self.design.height)
            .overlay(alignment: .topLeading) { gradient(palette.backgroundLayer, scale: scale) }
            .overlay(alignment: .topLeading) { risingLayer(scale: scale) }
            .overlay(alignment: .topLeading) { frontLayer(scale: scale) }
            .overlay(alignment: .topLeading) { transcript }
            .overlay(alignment: .topLeading) { question }
            .overlay(alignment: .topLeading) { signOff }
            .clipped()
    }

    /// **The layers animate by transform, never by re-rendering at a new size.** Changing a layer's
    /// size reallocates its textures, which on a spring means reallocating every frame; a scale and
    /// an offset cost nothing and look the same.
    private func frontLayer(scale: CGFloat) -> some View {
        let pose = conversation.motion.pose(conversation.motion.front, at: progress)
        return gradient(.front, scale: scale, zoom: pose.zoom, rise: pose.rise)
    }

    private func risingLayer(scale: CGFloat) -> some View {
        let pose = conversation.motion.pose(conversation.motion.rising, at: progress)
        return gradient(.rising, scale: scale, zoom: pose.zoom, rise: pose.rise)
    }

    /// **The scale anchor is the circle's centre, not the view's.** A clipped layer's view is not
    /// centred on its circle — the background and the rising ellipse both run off the frame — so
    /// scaling about the view would slide the circle sideways as it grew.
    private func gradient(_ layer: MovingGradientLayer, scale: CGFloat,
                          zoom: CGFloat = 1, rise: CGFloat = 0) -> some View {
        let visible = layer.visibleRect(in: Self.design)
        let anchor = UnitPoint(x: (layer.size / 2 - visible.origin.x) / visible.width,
                               y: (layer.size / 2 - visible.origin.y) / visible.height)
        return MovingGradientView(layer: layer, designScale: scale, visible: visible)
            .frame(width: visible.width, height: visible.height)
            .scaleEffect(zoom, anchor: anchor)
            .opacity(layer.opacity)
            .offset(x: layer.origin.x + visible.origin.x,
                    y: layer.origin.y + visible.origin.y + rise)
            .allowsHitTesting(false)
            .animation(Self.gentle, value: step)
    }

    // MARK: - The transcript

    /// What has been answered, oldest first, each with its answer as a pill on the right.
    private var transcript: some View {
        ZStack(alignment: .topLeading) {
            ForEach(Array(answers.enumerated()), id: \.element.id) { index, answer in
                if index < conversation.questions.count {
                    let q = conversation.questions[index]
                    let y = conversation.entryY(index: index, step: step)
                    ZStack(alignment: .topLeading) {
                        Text(q.ask)
                            .font(.system(size: 22))
                            .foregroundStyle(palette.body)
                            .frame(width: 340, alignment: .leading)
                        Text(answer.text)
                            .font(.system(size: 17))
                            .foregroundStyle(palette.body)
                            .frame(width: 105, height: 40)
                            .background(palette.card.opacity(0.9), in: Capsule())
                            .offset(x: 251, y: q.height + 15)
                    }
                    .offset(x: 28, y: y)
                    .opacity(Conversation<Action>.entryOpacity(y: y))
                }
            }
        }
        .animation(Self.gentle, value: step)
        .allowsHitTesting(false)
    }

    // MARK: - The question

    private var question: some View {
        ZStack(alignment: .topLeading) {
            if let q = liveQuestion {
                let y = conversation.motion.value(conversation.motion.liveY, at: progress)
                Text(q.ask)
                    .font(.system(size: 22))
                    .foregroundStyle(palette.body)
                    .frame(width: 321, alignment: .leading)
                    .offset(x: 28, y: y)
                answerCards(for: q)
            }
        }
        .opacity(isSignOff ? 0 : 1)
        .animation(Self.gentle, value: step)
    }

    @ViewBuilder
    private func answerCards(for q: Question<Action>) -> some View {
        switch q.input {
        case .choice(let choices):
            ForEach(Array(choices.enumerated()), id: \.offset) { index, choice in
                card(top: 677 + CGFloat(index) * 77, title: choice.title, detail: choice.detail) {
                    if let action = choice.action { onAction(action) }
                    record(choice.answer, for: q)
                }
            }
        case .field(let placeholder, let skip):
            // **Asked inline**: the answer is a field on this sheet rather than a screen handed off
            // to. Submitting commits it; the card below is still the way past.
            fieldCard(top: 677, placeholder: placeholder, question: q)
            card(top: 754, title: skip, detail: nil) { record(skip, for: q) }
        }
    }

    private func fieldCard(top: CGFloat, placeholder: String, question q: Question<Action>) -> some View {
        ZStack(alignment: .topLeading) {
            RoundedRectangle(cornerRadius: 24)
                .fill(palette.card)
                .overlay {
                    RoundedRectangle(cornerRadius: 24)
                        .strokeBorder(palette.body, lineWidth: fieldFocused ? 2 : 0)
                }
            TextField(placeholder, text: $fieldText)
                .font(.system(size: 18))
                .foregroundStyle(palette.body)
                .textInputAutocapitalization(.words)
                .autocorrectionDisabled()
                .submitLabel(.next)
                .focused($fieldFocused)
                .onSubmit { commitField(for: q) }
                .offset(x: 26, y: 24)
                .frame(width: 240, alignment: .leading)
            Button { commitField(for: q) } label: {
                Image(systemName: "return")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(fieldText.isEmpty ? palette.caption : palette.body)
                    .frame(width: 44, height: 44)
            }
            .buttonStyle(.plain)
            .disabled(fieldText.isEmpty)
            .offset(x: 247, y: 12)
        }
        .frame(width: 325, height: 68)
        .offset(x: 59, y: top)
    }

    private func card(top: CGFloat, title: String, detail: String?,
                      action: @escaping () -> Void) -> some View {
        Button(action: action) {
            ZStack(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: 24).fill(palette.card)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.system(size: 18)).foregroundStyle(palette.body)
                    if let detail {
                        Text(detail).font(.system(size: 14)).foregroundStyle(palette.caption)
                    }
                }
                .offset(x: 26, y: detail == nil ? 24 : 14)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(palette.caption)
                    .offset(x: 297, y: 26)
            }
            .frame(width: 325, height: 68)
        }
        .buttonStyle(.plain)
        .offset(x: 59, y: top)
    }

    // MARK: - The sign-off

    private var signOff: some View {
        ZStack(alignment: .topLeading) {
            Rectangle()
                .fill(palette.caption.opacity(0.3))
                .frame(width: 346, height: 1)
                .offset(x: 28, y: 604)
            Text(conversation.signOff)
                .font(.system(size: 22))
                .foregroundStyle(palette.body)
                .frame(width: 321, alignment: .leading)
                .offset(x: 28, y: 644)
            Button(action: onFinish) {
                ZStack {
                    Capsule().fill(LinearGradient(
                        colors: [Color(red: 1.0, green: 0.57, blue: 0.47),
                                 Color(red: 0.93, green: 0.74, blue: 0.07)],
                        startPoint: .leading, endPoint: .trailing))
                    Text("Done")
                        .font(.system(size: 16, weight: .medium))
                        .foregroundStyle(.white)
                }
                .frame(width: 258, height: 48)
            }
            .buttonStyle(.plain)
            .offset(x: 72, y: 777)
        }
        .opacity(isSignOff ? 1 : 0)
        .animation(Self.gentle, value: step)
        .allowsHitTesting(isSignOff)
    }

    // MARK: - Advancing

    /// An empty field is not an answer — the card below is how you decline, so submitting nothing
    /// should do nothing rather than silently skipping.
    private func commitField(for q: Question<Action>) {
        let text = fieldText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        onFieldCommit(q, text)
        record(text, for: q)
    }

    /// **The transcript and the step move in the same update**, so the entry just added is laid out
    /// by the step it belongs to rather than the one before it.
    private func record(_ text: String, for q: Question<Action>) {
        fieldFocused = false
        fieldText = ""
        withAnimation(Self.gentle) {
            answers.append(Answer(id: q.id, text: text))
            step += 1
        }
    }
}
