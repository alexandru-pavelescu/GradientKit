import Foundation
import simd

/// One "Moving gradient" layer, with the numbers straight off the Figma panel.
///
/// The frame is **402 × 874** and every position is measured against it — `SplashView` scales the
/// whole composition to whatever the device gives it, so these stay in the design's own units.
public struct MovingGradientLayer: Sendable {
    public var size: CGFloat
    public var origin: CGPoint
    public var opacity: CGFloat

    public var detail: Float
    public var intensity: Float
    public var twist: Float
    public var flow: Float          // Figma calls it Flow; the shader calls it warp
    public var zoomPercent: Float
    public var speedPercent: Float
    public var morphSpeed: Float
    public var balancePercent: Float
    public var stops: [(position: Float, colour: SIMD3<Float>)]

    /// Figma's front layer carries a vertical flip (`-scale-y-100` in its own export).
    public var flipContent: Bool = false

    /// Pixels per point for this layer's own render, before the screen's scale. Below 1 trades
    /// detail for fill rate — worth it only on a layer that is large and soft.
    public var renderScale: CGFloat = 1

    // Progressive blur, in the circle's own 0…1 coordinates. Measured against the frame: sharp to
    // 48% of the circle's height, then ramping to sigma 45pt at its bottom edge. See docs/SHADER.md
    // — the earlier 38%→49% guess was wrong in placement, not in sigma.
    public var blurSigma: CGFloat = 0
    public var blurFrom: Float = 0
    public var blurTo: Float = 1

    // Drop shadow. Figma: X0 Y0 B100 S16 #FE9276. The opacity is not in the panel and was fitted.
    public var shadowBlur: CGFloat = 0
    public var shadowSpread: CGFloat = 0
    public var shadowOpacity: Float = 0
    public var shadowColour: SIMD3<Float> = .zero

    /// Room around the circle for the blur to spill into. A blur with nowhere to go leaves a hard
    /// silhouette exactly where it should be dissolving.
    public var padding: CGFloat { ceil(3 * blurSigma) }

    /// A layer with no blur and no shadow needs no post passes at all: the circle can be cut in the
    /// sphere's own fragment shader and the result drawn straight to the drawable. That is two
    /// full-resolution passes and two textures saved — on the background layer, ~78MB and two
    /// 9.85-megapixel passes per frame.
    public var needsPostPasses: Bool { blurSigma > 0 || (shadowOpacity > 0 && shadowSigma > 0) }

    /// **The part of the layer that is actually on screen.**
    ///
    /// The background circle is 1046pt across inside a 402×874 frame, so two thirds of it is
    /// outside and gets clipped away after being rendered at full cost — 9.85 megapixels for a
    /// 3.16-megapixel frame. This is the visible intersection, in the layer's own coordinates.
    /// Layers that need post passes keep their whole padded square, because the blur has to see the
    /// parts that spill in from outside.
    public func visibleRect(in frame: CGSize) -> CGRect {
        let whole = CGRect(x: -padding, y: -padding,
                           width: size + padding * 2, height: size + padding * 2)
        var onScreen = CGRect(x: -origin.x, y: -origin.y, width: frame.width, height: frame.height)
        // A blurred layer still has to see what lies just outside the frame, because a pixel at the
        // edge gathers samples from up to 3σ away — so the kept region is the frame grown by the
        // padding, not the frame itself.
        if needsPostPasses { onScreen = onScreen.insetBy(dx: -padding, dy: -padding) }
        let clipped = whole.intersection(onScreen)
        return clipped.isNull ? whole : clipped.integral
    }

    public var shadowSigma: CGFloat { shadowBlur / 2 + shadowSpread }

    public static let background = MovingGradientLayer(
        size: 1046, origin: CGPoint(x: -322, y: -94), opacity: 0.20,
        detail: 5, intensity: 5, twist: 2.1, flow: 0.68,
        zoomPercent: 19, speedPercent: 12, morphSpeed: 5, balancePercent: 0,
        stops: [(0, SIMD3(0.74462890625, 0.74462890625, 0.74462890625)),
                (0.5, SIMD3(0.760422945022583, 0.7161399126052856, 0.7061988115310669)),
                (1, SIMD3(0.2782076299190521, 0.2782076299190521, 0.2782076299190521))]
    )

    /// The background layer in its dark treatment: the same shader, the same motion, darker greys.
    /// The middle stop keeps its warm lean — dropping it to a neutral grey takes all the colour out
    /// of the wash and it stops reading as the same material.
    public static let backgroundDark: MovingGradientLayer = {
        var layer = background
        layer.stops = [(0, SIMD3(0.300, 0.300, 0.310)),
                       (0.5, SIMD3(0.285, 0.262, 0.256)),
                       (1, SIMD3(0.070, 0.070, 0.078))]
        return layer
    }()

    public static let front = MovingGradientLayer(
        size: 230, origin: CGPoint(x: 86, y: 314), opacity: 1.0,
        detail: 5, intensity: 3.9, twist: 0.46, flow: 1.37,
        zoomPercent: 72, speedPercent: 12, morphSpeed: 3.74, balancePercent: 0,
        stops: [(0, SIMD3(0.9315467476844788, 0.7366352677345276, 0.07216478139162064)),
                (0.5, SIMD3(1, 0.5676470398902893, 0.47058823704719543)),
                (1, SIMD3(1, 0, 0.6078431606292725))],
        flipContent: true,
        blurSigma: 45, blurFrom: 0.48, blurTo: 1.00,
        shadowBlur: 100, shadowSpread: 16, shadowOpacity: 0.08,
        shadowColour: SIMD3(254.0 / 255, 146.0 / 255, 118.0 / 255)
    )

    /// The same ellipse again, the size it reaches in the Welcome frame: 690 at (−144, −303).
    ///
    /// **Identical shader parameters to `front`** — in Figma it is a duplicate of the same layer, so
    /// it shows the same field at a different size.
    ///
    /// **The blur does not scale with the circle.** Figma's export pads the shader fill by 100pt on
    /// the 230 circle and 116pt on this 690 one — near enough the same absolute reach, not three
    /// times it. Scaling sigma with the size instead gave 405pt of spill, and the layer flooded the
    /// whole screen with colour rather than occupying the top of it. 116/100 of the fitted 45 is
    /// the figure here; the shadow stays absolute for the same reason.
    ///
    /// `renderScale` is deliberately below 1: it is the largest thing on screen, mostly blurred and
    /// mostly outside the frame, and at full density it is by far the most expensive layer.
    public static let rising: MovingGradientLayer = {
        var layer = front
        layer.size = 690
        layer.origin = CGPoint(x: -144, y: -303)
        layer.blurSigma = 45 * (116.0 / 100.0)
        layer.renderScale = 0.5
        return layer
    }()

    /// Figma remaps the 0–100% Zoom slider against **the layer's own aspect, which is 1** — both
    /// layers are square. Feeding the screen's aspect lands the zoom somewhere else entirely.
    public var resolvedZoom: Float {
        let maximumZoom: Float = 10, safeRadius: Float = 0.72
        let cameraDistance: Float = 3, baseFocalLength: Float = 1.73
        let aspect: Float = 1
        let diagonal = (1 + aspect * aspect).squareRoot()
        let targetFocalLength = baseFocalLength * 4
        let requiredRadius = cameraDistance * diagonal
            / (targetFocalLength * targetFocalLength + diagonal * diagonal).squareRoot()
        let sphereScale = max(0.82, requiredRadius / safeRadius)
        let conservativeRadius = min(cameraDistance - 0.001, sphereScale * safeRadius)
        let depth = max(0.0001, cameraDistance * cameraDistance - conservativeRadius * conservativeRadius)
            .squareRoot()
        let unclamped = (diagonal * depth / (baseFocalLength * conservativeRadius)) * 1.12
        let minimumZoom = min(maximumZoom, max(0.5, min(maximumZoom, max(0.5, unclamped)) * 0.65))
        let progress = min(100, max(0, zoomPercent)) / 100
        return min(maximumZoom, max(minimumZoom, minimumZoom * pow(maximumZoom / minimumZoom, progress)))
    }

    /// Figma's Speed is a percentage of a 0.25 ceiling, not a multiplier.
    public var rotationSpeed: Float { min(0.25, (speedPercent / 100) * 0.25) }
}
