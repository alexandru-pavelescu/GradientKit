import Conversation
import MovingGradient
import SwiftUI

/// A preview app for the package: the start screen, its morph into the conversation, and the
/// conversation itself. Nothing here signs anyone in — every start button simply begins.
@main
struct GradientKitApp: App {
    var body: some Scene {
        WindowGroup { PreviewScreen() }
    }
}

enum PreviewAction {
    case importMusic, importLyrics
}

struct PreviewScreen: View {
    @State private var step = 0
    @State private var answers: [Answer] = []
    @State private var isStarted = false

    var body: some View {
        ConversationView(conversation: Self.conversation,
                         step: $step,
                         answers: $answers,
                         opening: opening,
                         isStarted: $isStarted,
                         onFinish: restart)
            // **The morph is only reachable by tapping, which `simctl` cannot do.** These open the
            // app part-way so a simulator screenshot can show more than the first frame.
            .task {
                let environment = ProcessInfo.processInfo.environment
                if let seeded = environment["GK_SEED_STEP"].flatMap(Int.init) {
                    answers = Self.conversation.questions.prefix(seeded).map { Answer(id: $0.id, text: "Not now") }
                    step = min(seeded, Self.conversation.stepCount - 1)
                    isStarted = true
                } else if let delay = environment["GK_START_AFTER"].flatMap(Double.init) {
                    try? await Task.sleep(for: .seconds(delay))
                    isStarted = true
                }
            }
    }

    private var opening: Opening {
        Opening(title: "Sequence",
                subtitle: "Better writing",
                buttons: [
                    .init(title: "Continue with Google", style: .primary) { isStarted = true },
                    .init(title: "Continue with Apple", style: .secondary) { isStarted = true },
                    .init(title: "Old fashion login", style: .plain) { isStarted = true },
                ],
                greeting: .init(title: "Welcome", subtitle: "Let\u{2019}s help you get started"))
    }

    /// Done on the sign-off goes back to the start screen, so the whole thing can be watched again.
    private func restart() {
        withAnimation(ConversationView<PreviewAction>.gentle) {
            answers = []
            step = 0
            isStarted = false
        }
    }

    static let conversation = Conversation<PreviewAction>(
        questions: [
            Question(id: "audio",
                     ask: "Do you have any songs you\u{2019}re working on already?",
                     input: .choice([
                        .init(title: "Yes! Import songs", detail: "Files, Google Drive, Youtube link",
                              answer: "Imported", action: .importMusic),
                        .init(title: "Not now", detail: nil, answer: "Not now", action: nil),
                     ])),
            Question(id: "artist",
                     ask: "Ok! Should we define an artist name?",
                     input: .field(placeholder: "Artist or band", skip: "Not now")),
            Question(id: "lyrics",
                     ask: "Gotcha. Do you have lyrics somewhere you want to import, "
                        + "or are you starting from scratch?",
                     height: 78,
                     input: .choice([
                        .init(title: "Import lyrics", detail: "Files, Google Drive",
                              answer: "Imported", action: .importLyrics),
                        .init(title: "Starting from scratch", detail: nil,
                              answer: "From scratch", action: nil),
                     ])),
        ],
        signOff: "That is everything. You are all set."
    )
}
