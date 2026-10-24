import Foundation
import os

/// GPU time per layer, so "the phone is struggling" can be answered with a number.
///
/// Off unless `PLAYDIT_SEED_GPUSTATS=1` is in the environment — the completion handler is cheap but
/// it runs on every frame, and this project has already paid once for test scaffolding left riding
/// on a production view (see the `ScrollPosition` note in DEV.md).
final class GradientFrameStats: Sendable {
    static let shared = GradientFrameStats()

    static let isEnabled = ProcessInfo.processInfo.environment["PLAYDIT_SEED_GPUSTATS"] != nil

    private struct Bucket {
        var totalMilliseconds: Double = 0
        var frames: Int = 0
        var worst: Double = 0
    }

    private let state = OSAllocatedUnfairLock(initialState: [String: Bucket]())
    private let lastReport = OSAllocatedUnfairLock(initialState: Date())

    /// Called from Metal's completion handler, which is not the main thread.
    ///
    /// **`nonisolated` is load-bearing, not decoration.** The target builds with
    /// `SWIFT_DEFAULT_ACTOR_ISOLATION: MainActor`, and `addCompletedHandler` is an ObjC-imported
    /// API whose closure carries no `@Sendable`, so without this the whole call chain — including
    /// the `map` closure below — is inferred `@MainActor`. The compiler cannot prove that
    /// statically, so it emits a *runtime* isolation check, and Metal calls this on its own queue:
    /// `dispatch_assert_queue_fail` → `Trace/BPT trap: 5`, every time the flag is set. The comment
    /// above was always the intent; it just wasn't expressed to the compiler.
    nonisolated func record(_ label: String, milliseconds: Double, pixels: Int) {
        state.withLock { buckets in
            var bucket = buckets[label] ?? Bucket()
            bucket.totalMilliseconds += milliseconds
            bucket.frames += 1
            bucket.worst = max(bucket.worst, milliseconds)
            buckets[label] = bucket
        }
        let due = lastReport.withLock { last -> Bool in
            guard Date().timeIntervalSince(last) >= 1 else { return false }
            last = Date()
            return true
        }
        guard due else { return }
        let snapshot = state.withLock { buckets -> [String: Bucket] in
            let copy = buckets
            buckets.removeAll()
            return copy
        }
        let line = snapshot.keys.sorted().map { key -> String in
            let bucket = snapshot[key]!
            let mean = bucket.totalMilliseconds / Double(max(bucket.frames, 1))
            return String(format: "%@ %.2fms avg / %.2fms worst over %d frames",
                          key, mean, bucket.worst, bucket.frames)
        }.joined(separator: " | ")
        // `NSLog`, not `print` — stdout is not carried by the unified log, so a `print` here is
        // invisible to `log stream` on a device and only shows if something happens to be
        // attached to the process's console. Same reason the seeder uses it.
        NSLog("GPUSTATS %@ | %dk px", line, pixels / 1000)
    }
}
