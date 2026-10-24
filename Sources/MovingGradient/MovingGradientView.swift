import MetalKit
import SwiftUI

/// Hosts one `MovingGradientLayer` in a `MTKView`.
///
/// **Not a `MTKViewDelegate`.** The delegate protocol's callbacks are nonisolated while the app
/// builds with `MainActor` as its default isolation, which makes conforming a fight; overriding
/// `UIView.draw(_:)` is already main-actor and sidesteps it entirely. MTKView still drives the
/// frames from its own `CADisplayLink`.
public final class MovingGradientMTKView: MTKView {
    private var renderer: MovingGradientRenderer?
    private var layerParameters: MovingGradientLayer

    /// Swapping the parameters only needs a redraw; it does not resize anything unless the geometry
    /// itself changed, which `updateDrawableSize` checks for.
    var parameters: MovingGradientLayer {
        get { layerParameters }
        set {
            layerParameters = newValue
            updateDrawableSize()
            if isPaused { setNeedsDisplay() }
        }
    }
    private let start = CACurrentMediaTime()

    /// **Pins the shader clock**, so two captures can be compared at all. The field animates, so a
    /// screenshot taken a second later differs from one taken now for reasons that have nothing to
    /// do with the change being judged — the WebGL lab needed exactly this (`?t=`) and for exactly
    /// the same reason, and without it an optimisation and a phase shift are indistinguishable.
    private static let pinnedTime: Double? =
        ProcessInfo.processInfo.environment["PLAYDIT_SEED_GRADIENT_TIME"].flatMap(Double.init)

    /// The parameter is deliberately not called `layer` — that is `UIView.layer`, and shadowing it
    /// here makes `layer.isOpaque` silently mean the wrong thing.
    init(parameters: MovingGradientLayer, mesh: MovingGradientMesh?, device: MTLDevice?) {
        self.layerParameters = parameters
        super.init(frame: .zero, device: device)
        colorPixelFormat = .bgra8Unorm
        // The passes deal in premultiplied colour and so does CoreAnimation, so nothing is divided
        // back out; the view has to be told it is not opaque or the alpha is ignored.
        isOpaque = false
        backgroundColor = .clear
        layer.isOpaque = false
        // The drawable is sized by hand so it agrees exactly with the renderer's own arithmetic —
        // rounding the padding and the diameter separately can otherwise land a pixel apart.
        autoResizeDrawable = false
        preferredFramesPerSecond = 60
        if let device, let mesh {
            renderer = MovingGradientRenderer(device: device, mesh: mesh, colourFormat: colorPixelFormat)
        }
        // Nothing to draw without a device: stop the display link rather than spin at 60fps
        // deciding not to render.
        isPaused = renderer == nil
        enableSetNeedsDisplay = renderer == nil
    }

    /// A device with no Metal support gets an empty view, not a crash — the copy over the top has
    /// to stay readable either way.
    static func unavailable() -> MovingGradientMTKView {
        MovingGradientMTKView(parameters: .background, mesh: nil, device: nil)
    }

    @available(*, unavailable)
    required init(coder: NSCoder) { fatalError("not used") }

    /// The whole composition is laid out in the Figma frame's units and then scaled, so the
    /// renderer is told the *effective* pixel scale rather than the screen's.
    var contentScale: CGFloat = UIScreen.main.scale {
        didSet { updateDrawableSize() }
    }

    /// The part of the layer being drawn, in the layer's own coordinates. For a blurred layer this
    /// is its whole padded square; for an unblurred one it is only what lands on screen.
    var visible: CGRect = .zero {
        didSet { if visible != oldValue { updateDrawableSize() } }
    }

    /// **Idle, but still in the view tree.** A layer that is not on screen yet has to exist before
    /// the transition starts, or SwiftUI has no previous value to animate from and it arrives
    /// already in place (the same trap the landscape waveform stage records in DEV.md). Existing is
    /// cheap; drawing is not — so while it is inactive the display link stops and `draw` returns.
    var isActive: Bool = true {
        didSet {
            guard isActive != oldValue else { return }
            isPaused = !isActive || renderer == nil
            if isActive { setNeedsDisplay() }
        }
    }

    /// Points-to-pixels for this layer's own render: the screen's scale, the design's scale, and
    /// the layer's own `renderScale`, which buys back fill rate on a large soft layer.
    private var effectiveScale: CGFloat { contentScale * layerParameters.renderScale }

    private func updateDrawableSize() {
        guard visible.width > 0, visible.height > 0 else { return }
        let width = max(2, Int((visible.width * effectiveScale).rounded()))
        let height = max(2, Int((visible.height * effectiveScale).rounded()))
        if drawableSize != CGSize(width: width, height: height) {
            drawableSize = CGSize(width: width, height: height)
        }
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        updateDrawableSize()
    }

    public override func draw(_ rect: CGRect) {
        guard isActive, let renderer, let drawable = currentDrawable,
              let descriptor = currentRenderPassDescriptor else { return }
        renderer.render(layer: layerParameters,
                        visible: visible,
                        time: Float(Self.pinnedTime ?? (CACurrentMediaTime() - start)),
                        scale: effectiveScale,
                        into: drawable,
                        descriptor: descriptor,
                        colourFormat: colorPixelFormat)
    }
}

/// One shared device and one shared mesh: the cube-sphere is 76,614 vertices and identical for
/// every layer, so building it per layer would cost ~4.5MB and a visible pause for nothing.
@MainActor
enum MovingGradientResources {
    static let device: MTLDevice? = MTLCreateSystemDefaultDevice()
    static let mesh: MovingGradientMesh? = {
        guard let device else { return nil }
        return MovingGradientMesh(device: device)
    }()
}

public struct MovingGradientView: UIViewRepresentable {
    public let layer: MovingGradientLayer
    /// Points per design unit — the frame is authored at 402×874 and scaled to the device.
    public let designScale: CGFloat
    /// The on-screen part of the layer, in the layer's own coordinates.
    public let visible: CGRect
    /// False keeps the layer in the tree but stops it drawing.
    public var isActive: Bool = true

    /// `isActive` false idles the layer without tearing it down — a paused `MTKView` keeps its
    /// textures, so resuming costs nothing.
    public init(layer: MovingGradientLayer, designScale: CGFloat, visible: CGRect, isActive: Bool = true) {
        self.layer = layer; self.designScale = designScale
        self.visible = visible; self.isActive = isActive
    }

    public func makeUIView(context: Context) -> MovingGradientMTKView {
        guard let device = MovingGradientResources.device,
              let mesh = MovingGradientResources.mesh else {
            // No Metal device is not a crash — it is a device this screen cannot draw on, and the
            // copy over the top still has to be readable.
            return MovingGradientMTKView.unavailable()
        }
        let view = MovingGradientMTKView(parameters: layer, mesh: mesh, device: device)
        view.contentScale = UIScreen.main.scale * designScale
        view.visible = visible
        view.isActive = isActive
        return view
    }

    public func updateUIView(_ view: MovingGradientMTKView, context: Context) {
        // The parameters can change under a running view — the background layer swaps its gradient
        // stops when the appearance is toggled — so they are pushed on every update, not just at
        // creation.
        view.parameters = layer
        view.contentScale = UIScreen.main.scale * designScale
        view.visible = visible
        view.isActive = isActive
    }
}
