import Metal
import MetalKit
import simd

/// Draws one `MovingGradientLayer`: the cube-sphere, then the progressive blur, then the shadow.
///
/// The whole composition is a cube-sphere of 6 × 112² vertices — Figma's own resolution — displaced
/// per vertex by the height field. The mesh is identical for every layer and is built once and
/// shared; see `MovingGradientMesh`.
final class MovingGradientRenderer {
    private let device: MTLDevice
    private let queue: MTLCommandQueue
    private let mesh: MovingGradientMesh

    private let spherePipeline: MTLRenderPipelineState
    private let backdropPipeline: MTLRenderPipelineState
    private let blurPipeline: MTLRenderPipelineState
    private let shadowPipeline: MTLRenderPipelineState
    private let blitPipeline: MTLRenderPipelineState
    private let depthState: MTLDepthStencilState
    private let backdropDepthState: MTLDepthStencilState

    private var scene: MTLTexture?
    private var ping: MTLTexture?
    private var pong: MTLTexture?
    private var depth: MTLTexture?

    init?(device: MTLDevice, mesh: MovingGradientMesh, colourFormat: MTLPixelFormat) {
        guard let queue = device.makeCommandQueue(),
              // **`.module`, not `.main`.** Inside an app target the shaders compiled into the app's
              // own bundle; as a package they compile into this module's resource bundle instead,
              // and asking `.main` for them returns nil with no other symptom than a renderer that
              // silently never draws.
              let library = try? device.makeDefaultLibrary(bundle: .module) else { return nil }
        self.device = device
        self.queue = queue
        self.mesh = mesh

        func pipeline(_ vertex: String, _ fragment: String, blending: Bool) -> MTLRenderPipelineState? {
            let descriptor = MTLRenderPipelineDescriptor()
            descriptor.vertexFunction = library.makeFunction(name: vertex)
            descriptor.fragmentFunction = library.makeFunction(name: fragment)
            descriptor.colorAttachments[0].pixelFormat = colourFormat
            if blending {
                // Premultiplied source-over: the passes all deal in premultiplied colour, and so
                // does CoreAnimation, so nothing has to be divided back out at the end.
                let attachment = descriptor.colorAttachments[0]
                attachment?.isBlendingEnabled = true
                attachment?.rgbBlendOperation = .add
                attachment?.alphaBlendOperation = .add
                attachment?.sourceRGBBlendFactor = .one
                attachment?.sourceAlphaBlendFactor = .one
                attachment?.destinationRGBBlendFactor = .oneMinusSourceAlpha
                attachment?.destinationAlphaBlendFactor = .oneMinusSourceAlpha
            }
            return try? device.makeRenderPipelineState(descriptor: descriptor)
        }

        let sceneDescriptor = MTLRenderPipelineDescriptor()
        sceneDescriptor.vertexFunction = library.makeFunction(name: "sphere_vertex")
        sceneDescriptor.fragmentFunction = library.makeFunction(name: "sphere_fragment")
        sceneDescriptor.colorAttachments[0].pixelFormat = colourFormat
        sceneDescriptor.depthAttachmentPixelFormat = .depth32Float

        let backdropDescriptor = MTLRenderPipelineDescriptor()
        backdropDescriptor.vertexFunction = library.makeFunction(name: "backdrop_vertex")
        backdropDescriptor.fragmentFunction = library.makeFunction(name: "backdrop_fragment")
        backdropDescriptor.colorAttachments[0].pixelFormat = colourFormat
        backdropDescriptor.depthAttachmentPixelFormat = .depth32Float

        guard let sphere = try? device.makeRenderPipelineState(descriptor: sceneDescriptor),
              let backdrop = try? device.makeRenderPipelineState(descriptor: backdropDescriptor),
              let blur = pipeline("post_vertex", "blur_fragment", blending: false),
              let shadow = pipeline("post_vertex", "shadow_fragment", blending: false),
              let blit = pipeline("post_vertex", "blit_fragment", blending: true)
        else { return nil }
        self.spherePipeline = sphere
        self.backdropPipeline = backdrop
        self.blurPipeline = blur
        self.shadowPipeline = shadow
        self.blitPipeline = blit

        let depthDescriptor = MTLDepthStencilDescriptor()
        depthDescriptor.depthCompareFunction = .less
        depthDescriptor.isDepthWriteEnabled = true
        let backdropDepthDescriptor = MTLDepthStencilDescriptor()
        backdropDepthDescriptor.depthCompareFunction = .always
        backdropDepthDescriptor.isDepthWriteEnabled = false
        guard let depthState = device.makeDepthStencilState(descriptor: depthDescriptor),
              let backdropDepthState = device.makeDepthStencilState(descriptor: backdropDepthDescriptor)
        else { return nil }
        self.depthState = depthState
        self.backdropDepthState = backdropDepthState
    }

    private func texture(_ existing: inout MTLTexture?, _ size: Int, format: MTLPixelFormat,
                         renderTarget: Bool = true, height: Int? = nil) -> MTLTexture? {
        let rows = height ?? size
        if let existing, existing.width == size, existing.height == rows,
           existing.pixelFormat == format { return existing }
        let descriptor = MTLTextureDescriptor.texture2DDescriptor(
            pixelFormat: format, width: size, height: rows, mipmapped: false)
        descriptor.usage = renderTarget ? [.renderTarget, .shaderRead] : [.renderTarget]
        descriptor.storageMode = .private
        existing = device.makeTexture(descriptor: descriptor)
        return existing
    }

    /// `scale` is the drawable's pixel scale. Everything inside runs in device pixels, so the
    /// blur's sigma has to be scaled with it — at one texel per point the circle's edge is
    /// quantised to the point grid and reads as jagged whatever the antialiasing does.
    /// `visible` is the part of the layer's square being drawn, in the layer's own coordinates —
    /// the whole padded square for a blurred layer, and just the on-screen intersection otherwise.
    func render(layer: MovingGradientLayer, visible: CGRect, time: Float, scale: CGFloat,
                into drawable: MTLDrawable, descriptor: MTLRenderPassDescriptor,
                colourFormat: MTLPixelFormat) {
        let inner = max(2, Int((layer.size * scale).rounded()))
        let pad = Int((layer.padding * scale).rounded())
        let outer = inner + pad * 2

        // **A layer with no blur goes straight to the drawable through an offset viewport.** Metal
        // accepts a viewport larger than the attachment with a negative origin, so the sphere keeps
        // the projection of the whole square while only the on-screen part is ever rasterised —
        // the same picture for a third of the fragments, and no post passes or textures at all.
        if !layer.needsPostPasses {
            guard let commands = queue.makeCommandBuffer() else { return }
            let originX = -(visible.origin.x + layer.padding) * scale
            let originY = -(visible.origin.y + layer.padding) * scale
            var uniforms = gradientUniforms(for: layer, time: time)
            uniforms[11] = 1                                   // cut the circle in the shader
            uniforms[12] = Float(originX)
            uniforms[13] = Float(originY)
            uniforms[14] = Float(inner)

            descriptor.colorAttachments[0].loadAction = .clear
            descriptor.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
            if let depthTexture = texture(&depth, Int(visible.width * scale), format: .depth32Float,
                                          renderTarget: false, height: Int(visible.height * scale)) {
                descriptor.depthAttachment.texture = depthTexture
                descriptor.depthAttachment.loadAction = .clear
                descriptor.depthAttachment.clearDepth = 1
                descriptor.depthAttachment.storeAction = .dontCare
            }
            if let encoder = commands.makeRenderCommandEncoder(descriptor: descriptor) {
                encoder.setViewport(MTLViewport(originX: Double(originX), originY: Double(originY),
                                                width: Double(inner), height: Double(inner),
                                                znear: 0, zfar: 1))
                encoder.setRenderPipelineState(backdropPipeline)
                encoder.setDepthStencilState(backdropDepthState)
                encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Float>.stride * uniforms.count, index: 1)
                encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)

                encoder.setRenderPipelineState(spherePipeline)
                encoder.setDepthStencilState(depthState)
                encoder.setCullMode(.back)
                encoder.setFrontFacing(.counterClockwise)
                encoder.setVertexBuffer(mesh.vertices, offset: 0, index: 0)
                encoder.setVertexBytes(&uniforms, length: MemoryLayout<Float>.stride * uniforms.count, index: 1)
                encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Float>.stride * uniforms.count, index: 1)
                encoder.drawIndexedPrimitives(type: .triangle, indexCount: mesh.indexCount,
                                              indexType: .uint32, indexBuffer: mesh.indices,
                                              indexBufferOffset: 0)
                encoder.endEncoding()
            }
            report(commands, layer: layer, pixels: Int(visible.width * scale * visible.height * scale))
            commands.present(drawable)
            commands.commit()
            return
        }

        let outWidth = max(2, Int((visible.width * scale).rounded()))
        let outHeight = max(2, Int((visible.height * scale).rounded()))
        let circleOrigin = SIMD2<Float>(Float(-visible.origin.x * scale),
                                        Float(-visible.origin.y * scale))
        guard let commands = queue.makeCommandBuffer(),
              let sceneTexture = texture(&scene, inner, format: colourFormat),
              let depthTexture = texture(&depth, inner, format: .depth32Float, renderTarget: false)
        else { return }

        var uniforms = gradientUniforms(for: layer, time: time)

        // 1. The sphere over its backdrop, into a texture the size of the circle.
        let scenePass = MTLRenderPassDescriptor()
        scenePass.colorAttachments[0].texture = sceneTexture
        scenePass.colorAttachments[0].loadAction = .clear
        scenePass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        scenePass.colorAttachments[0].storeAction = .store
        scenePass.depthAttachment.texture = depthTexture
        scenePass.depthAttachment.loadAction = .clear
        scenePass.depthAttachment.clearDepth = 1
        scenePass.depthAttachment.storeAction = .dontCare
        if let encoder = commands.makeRenderCommandEncoder(descriptor: scenePass) {
            encoder.setRenderPipelineState(backdropPipeline)
            encoder.setDepthStencilState(backdropDepthState)
            encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Float>.stride * uniforms.count, index: 1)
            encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)

            encoder.setRenderPipelineState(spherePipeline)
            encoder.setDepthStencilState(depthState)
            encoder.setCullMode(.back)
            encoder.setFrontFacing(.counterClockwise)
            encoder.setVertexBuffer(mesh.vertices, offset: 0, index: 0)
            encoder.setVertexBytes(&uniforms, length: MemoryLayout<Float>.stride * uniforms.count, index: 1)
            encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Float>.stride * uniforms.count, index: 1)
            encoder.drawIndexedPrimitives(type: .triangle, indexCount: mesh.indexCount,
                                          indexType: .uint32, indexBuffer: mesh.indices,
                                          indexBufferOffset: 0)
            encoder.endEncoding()
        }

        guard let pingTexture = texture(&ping, outWidth, format: colourFormat, height: outHeight),
              let pongTexture = texture(&pong, outWidth, format: colourFormat, height: outHeight)
        else { return }

        // 2. The progressive blur, horizontal then vertical. The circle is cut in the first pass,
        //    before any diffusion — see the shader.
        let geometry = Geometry(width: outWidth, height: outHeight,
                                circleOrigin: circleOrigin, diameter: inner)
        blur(commands, source: sceneTexture, into: pingTexture, layer: layer, scale: scale,
             geometry: geometry, direction: SIMD2(1, 0), sourcePadded: false)
        blur(commands, source: pingTexture, into: pongTexture, layer: layer, scale: scale,
             geometry: geometry, direction: SIMD2(0, 1), sourcePadded: true)

        // 3. The shadow, cast by the blurred result, then the layer over it.
        if layer.shadowOpacity > 0, layer.shadowSigma > 0 {
            shadowBlur(commands, source: pongTexture, into: pingTexture, layer: layer, scale: scale,
                       geometry: geometry, direction: SIMD2(1, 0))
        }

        descriptor.colorAttachments[0].loadAction = .clear
        descriptor.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        if let encoder = commands.makeRenderCommandEncoder(descriptor: descriptor) {
            if layer.shadowOpacity > 0, layer.shadowSigma > 0 {
                var blurUniforms = self.blurUniforms(layer: layer, scale: scale, geometry: geometry,
                                                     direction: SIMD2(0, 1), sourcePadded: true,
                                                     constantSigma: Float(layer.shadowSigma * scale))
                var shadowUniforms = SIMD4<Float>(layer.shadowColour.x, layer.shadowColour.y,
                                                  layer.shadowColour.z, layer.shadowOpacity)
                encoder.setRenderPipelineState(shadowPipeline)
                encoder.setFragmentTexture(pingTexture, index: 0)
                encoder.setFragmentBytes(&blurUniforms, length: MemoryLayout<Float>.stride * blurUniforms.count, index: 0)
                encoder.setFragmentBytes(&shadowUniforms, length: MemoryLayout<SIMD4<Float>>.stride, index: 1)
                encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            }
            encoder.setRenderPipelineState(blitPipeline)
            encoder.setFragmentTexture(pongTexture, index: 0)
            encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            encoder.endEncoding()
        }

        report(commands, layer: layer, pixels: outWidth * outHeight)
        commands.present(drawable)
        commands.commit()
    }

    private func report(_ commands: MTLCommandBuffer, layer: MovingGradientLayer, pixels: Int) {
        guard GradientFrameStats.isEnabled else { return }
        let label = layer.size > 500 ? "background" : "front"
        // `@Sendable` on the closure so it is not inferred `@MainActor` from the target's default
        // isolation — Metal runs this on its own queue. See the note on `record`.
        commands.addCompletedHandler { @Sendable buffer in
            let milliseconds = (buffer.gpuEndTime - buffer.gpuStartTime) * 1000
            GradientFrameStats.shared.record(label, milliseconds: milliseconds, pixels: pixels)
        }
    }

    /// The part of the layer being drawn, in device pixels.
    struct Geometry {
        var width: Int
        var height: Int
        var circleOrigin: SIMD2<Float>
        var diameter: Int
    }

    private func blur(_ commands: MTLCommandBuffer, source: MTLTexture, into destination: MTLTexture,
                      layer: MovingGradientLayer, scale: CGFloat, geometry: Geometry,
                      direction: SIMD2<Float>, sourcePadded: Bool) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = destination
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        var uniforms = blurUniforms(layer: layer, scale: scale, geometry: geometry,
                                    direction: direction, sourcePadded: sourcePadded, constantSigma: 0)
        encoder.setRenderPipelineState(blurPipeline)
        encoder.setFragmentTexture(source, index: 0)
        encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Float>.stride * uniforms.count, index: 0)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
    }

    private func shadowBlur(_ commands: MTLCommandBuffer, source: MTLTexture, into destination: MTLTexture,
                            layer: MovingGradientLayer, scale: CGFloat, geometry: Geometry,
                            direction: SIMD2<Float>) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = destination
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        var uniforms = blurUniforms(layer: layer, scale: scale, geometry: geometry,
                                    direction: direction, sourcePadded: true,
                                    constantSigma: Float(layer.shadowSigma * scale))
        var shadowUniforms = SIMD4<Float>(layer.shadowColour.x, layer.shadowColour.y,
                                          layer.shadowColour.z, layer.shadowOpacity)
        encoder.setRenderPipelineState(shadowPipeline)
        encoder.setFragmentTexture(source, index: 0)
        encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Float>.stride * uniforms.count, index: 0)
        encoder.setFragmentBytes(&shadowUniforms, length: MemoryLayout<SIMD4<Float>>.stride, index: 1)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
    }

    private func blurUniforms(layer: MovingGradientLayer, scale: CGFloat, geometry: Geometry,
                              direction: SIMD2<Float>, sourcePadded: Bool,
                              constantSigma: Float) -> [Float] {
        [Float(geometry.width), Float(geometry.height), direction.x, direction.y,
         geometry.circleOrigin.x, geometry.circleOrigin.y, Float(geometry.diameter),
         Float(layer.blurSigma * scale), layer.blurFrom, layer.blurTo,
         layer.flipContent ? 1 : 0, sourcePadded ? 1 : 0, constantSigma, 0]
    }

    /// Laid out to match `GradientUniforms` in the shader: eleven scalars and a pad, then eight
    /// `float4` colours (which need 16-byte alignment, and 48 is a multiple of 16), then the stop
    /// positions packed into two more.
    private func gradientUniforms(for layer: MovingGradientLayer, time: Float) -> [Float] {
        var values = [Float](repeating: 0, count: 56)
        values[0] = layer.detail
        values[1] = time
        values[2] = 1                      // both layers are square; see resolvedZoom
        values[3] = Float(layer.stops.count)
        values[4] = layer.resolvedZoom
        values[5] = layer.morphSpeed
        values[6] = layer.rotationSpeed
        values[7] = layer.balancePercent / 100
        values[8] = layer.flow
        values[9] = layer.intensity
        values[10] = layer.twist
        // Colours start at 16 (64 bytes in, a multiple of the 16-byte alignment a float4 needs)
        // and the stop positions at 48; indices 11…14 carry the circle cut.
        for (index, stop) in layer.stops.prefix(8).enumerated() {
            values[16 + index * 4] = stop.colour.x
            values[17 + index * 4] = stop.colour.y
            values[18 + index * 4] = stop.colour.z
            values[19 + index * 4] = 1
            values[48 + index] = stop.position
        }
        return values
    }
}

/// The cube-sphere: six 112×112 faces, 76,614 vertices and 150,528 triangles — Figma's own
/// resolution. Identical for every layer, so it is built once and shared.
final class MovingGradientMesh {
    let vertices: MTLBuffer
    let indices: MTLBuffer
    let indexCount: Int

    init?(device: MTLDevice, resolution: Int = 112) {
        let faces: [(right: SIMD3<Float>, up: SIMD3<Float>)] = [
            (SIMD3(0, 0, -1), SIMD3(0, 1, 0)), (SIMD3(0, 0, 1), SIMD3(0, 1, 0)),
            (SIMD3(1, 0, 0), SIMD3(0, 0, -1)), (SIMD3(1, 0, 0), SIMD3(0, 0, 1)),
            (SIMD3(1, 0, 0), SIMD3(0, 1, 0)), (SIMD3(-1, 0, 0), SIMD3(0, 1, 0)),
        ]
        var points: [Float] = []
        var indexList: [UInt32] = []
        points.reserveCapacity(faces.count * (resolution + 1) * (resolution + 1) * 3)
        indexList.reserveCapacity(faces.count * resolution * resolution * 6)

        for face in faces {
            let forward = cross(face.right, face.up)
            let base = UInt32(points.count / 3)
            for row in 0...resolution {
                let v = Float(row) / Float(resolution) * 2 - 1
                for column in 0...resolution {
                    let u = Float(column) / Float(resolution) * 2 - 1
                    let p = forward + face.right * u + face.up * v
                    let s = p * p
                    // The cube-to-sphere mapping Figma uses: it spreads the cube's corners far more
                    // evenly than normalising would.
                    points.append(p.x * (1 - s.y / 2 - s.z / 2 + s.y * s.z / 3).squareRoot())
                    points.append(p.y * (1 - s.z / 2 - s.x / 2 + s.z * s.x / 3).squareRoot())
                    points.append(p.z * (1 - s.x / 2 - s.y / 2 + s.x * s.y / 3).squareRoot())
                }
            }
            let rowSize = UInt32(resolution + 1)
            for row in 0..<UInt32(resolution) {
                for column in 0..<UInt32(resolution) {
                    let a = base + row * rowSize + column, b = a + 1
                    let c = a + rowSize + 1, d = a + rowSize
                    indexList.append(contentsOf: [a, b, c, a, c, d])
                }
            }
        }

        guard let vertexBuffer = device.makeBuffer(bytes: points,
                                                   length: MemoryLayout<Float>.stride * points.count),
              let indexBuffer = device.makeBuffer(bytes: indexList,
                                                  length: MemoryLayout<UInt32>.stride * indexList.count)
        else { return nil }
        self.vertices = vertexBuffer
        self.indices = indexBuffer
        self.indexCount = indexList.count
    }
}
