// swift-tools-version: 6.0
import PackageDescription

// The repo root is the package root, so the repo URL *is* the package URL — the SPM
// convention, and what lets a consumer add this with nothing but the GitHub address.
let package = Package(
    name: "GradientKit",
    // **iOS only.** `MovingGradientView` is a `UIViewRepresentable` around `MTKView` and reads
    // `UIScreen`, so there is no macOS build to claim. The cross-platform version of this shader is
    // the WebGL port in `build/moving-gradient.js`, not a macOS target.
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "MovingGradient", targets: ["MovingGradient"]),
        .library(name: "Conversation", targets: ["Conversation"]),
    ],
    targets: [
        .target(
            name: "MovingGradient",
            // **The `.metal` file is a resource, not a source.** SwiftPM compiles shaders in a
            // target into a `default.metallib` inside the module's own bundle — which is why the
            // renderer has to ask `Bundle.module` for its library rather than `Bundle.main` the
            // way it did when it lived inside an app target.
            resources: [.process("MovingGradient.metal")]
        ),
        // **The flow is a separate target from the shader on purpose.** A consumer may want the
        // conversation over its own background, or the gradient with no conversation at all; the
        // two are only married by the view that composes them.
        .target(name: "Conversation", dependencies: ["MovingGradient"]),
    ]
)
