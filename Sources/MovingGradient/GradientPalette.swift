import SwiftUI

/// Two treatments for a screen built on the gradient.
///
/// **A screen using this does not follow the system appearance**, it follows this. Every colour on it is an
/// explicit value, so anything left adaptive would drift against the rest — which is exactly how
/// the Skip capsule's material ended up dark behind a dark label. `colorScheme` is then pinned to
/// whichever treatment is showing, so materials and any other adaptive control follow along.
public struct GradientPalette: Sendable {
    public var ground: Color
    public var title: Color
    public var subtitle: Color
    public var body: Color
    public var caption: Color
    public var card: Color
    public var chrome: Color
    public var scheme: ColorScheme
    public var backgroundLayer: MovingGradientLayer

    public static let light = GradientPalette(
        ground: Color(red: 242 / 255, green: 242 / 255, blue: 249 / 255),
        title: .black,
        subtitle: Color(red: 113 / 255, green: 113 / 255, blue: 113 / 255),
        body: Color(red: 43 / 255, green: 43 / 255, blue: 43 / 255),
        caption: Color(red: 131 / 255, green: 131 / 255, blue: 131 / 255),
        card: .white,
        chrome: Color(red: 32 / 255, green: 32 / 255, blue: 32 / 255),
        scheme: .light,
        backgroundLayer: .background
    )

    /// The ground keeps the faint blue lean the light one has (`#f2f2f9` is not neutral), or the
    /// dark treatment reads as a different screen rather than the same one after dark.
    public static let dark = GradientPalette(
        ground: Color(red: 23 / 255, green: 23 / 255, blue: 28 / 255),
        title: .white,
        subtitle: Color(red: 142 / 255, green: 142 / 255, blue: 150 / 255),
        body: Color(red: 230 / 255, green: 230 / 255, blue: 234 / 255),
        caption: Color(red: 133 / 255, green: 133 / 255, blue: 141 / 255),
        card: Color(red: 30 / 255, green: 30 / 255, blue: 36 / 255),
        chrome: Color(red: 240 / 255, green: 240 / 255, blue: 244 / 255),
        scheme: .dark,
        backgroundLayer: .backgroundDark
    )
}
