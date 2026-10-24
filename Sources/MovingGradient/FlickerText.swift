import SwiftUI

/// Text that changes by flickering through random glyphs, character by character.
///
/// Each slot cycles a few random characters before settling on its final one, staggered
/// left-to-right, so the word resolves rather than cuts. Chosen over a cross-dissolve because the
/// splash's other motion is all soft and slow — this gives the words their own beat.
///
/// **The glyph pool is deliberately narrow.** Random characters have random widths, and a centred
/// line whose letters change width every frame jitters horribly; these are all roughly one advance
/// wide. The line is also laid out in a fixed-width frame so the block itself cannot shift.
public struct FlickerText: View {
    public let text: String
    public let font: Font
    public let colour: Color
    public var width: CGFloat
    public var alignment: TextAlignment = .center

    @State private var displayed: String = ""

    private static let pool = Array("ABCDEFGHKMNOPQRSTUVWXYZabcdefghkmnopqrstuvwxyz0123456789#%&@$")
    private static let frameDuration = Duration.milliseconds(34)   // ~30fps, fast enough to read as a flicker
    private static let staggerFrames = 1
    private static let flickerFrames = 4

    public init(text: String, font: Font, colour: Color, width: CGFloat,
                alignment: TextAlignment = .center) {
        self.text = text; self.font = font; self.colour = colour
        self.width = width; self.alignment = alignment
    }

    public var body: some View {
        Text(displayed.isEmpty ? text : displayed)
            .font(font)
            .foregroundStyle(colour)
            .multilineTextAlignment(alignment)
            .frame(width: width, alignment: alignment == .center ? .center : .leading)
            .task(id: text) { await flicker(to: text) }
    }

    private func flicker(to target: String) async {
        let previous = Array(displayed.isEmpty ? target : displayed)
        let final = Array(target)
        // Slots beyond the new string still have to flicker out, or a shorter word would simply
        // truncate on the first frame.
        let slots = max(previous.count, final.count)
        guard slots > 0, previous != final else { displayed = target; return }

        let total = slots * Self.staggerFrames + Self.flickerFrames
        for frame in 0...total {
            var line = ""
            for slot in 0..<slots {
                let start = slot * Self.staggerFrames
                if frame < start {
                    line.append(slot < previous.count ? previous[slot] : " ")
                } else if frame < start + Self.flickerFrames {
                    line.append(Self.pool.randomElement() ?? "#")
                } else {
                    line.append(slot < final.count ? final[slot] : " ")
                }
            }
            displayed = line
            if Task.isCancelled { break }
            try? await Task.sleep(for: Self.frameDuration)
        }
        displayed = target
    }
}
