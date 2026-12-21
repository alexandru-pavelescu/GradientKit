/// Time per layer, so "the phone is struggling" can be answered with a number.
///
/// Off unless `GradientFrameStats.isEnabled` is set before the first frame. Where the browser
/// offers `EXT_disjoint_timer_query_webgl2` the figure is GPU time, as on iOS; elsewhere it is the
/// CPU time spent issuing the frame, which is a floor, and the line says which.
export const GradientFrameStats = {
  isEnabled: false,

  /** @type {Map<string, {total: number, frames: number, worst: number, pixels: number, kind: string}>} */
  buckets: new Map(),
  lastReport: 0,

  record(label, milliseconds, pixels, kind = "gpu") {
    const bucket = this.buckets.get(label) ?? { total: 0, frames: 0, worst: 0, pixels: 0, kind };
    bucket.total += milliseconds;
    bucket.frames += 1;
    bucket.worst = Math.max(bucket.worst, milliseconds);
    bucket.pixels = pixels;
    bucket.kind = kind;
    this.buckets.set(label, bucket);

    const now = performance.now();
    if (now - this.lastReport < 1000) return;
    this.lastReport = now;
    const line = [...this.buckets.keys()].sort().map(key => {
      const b = this.buckets.get(key);
      return `${key} ${(b.total / Math.max(b.frames, 1)).toFixed(2)}ms avg / ${b.worst.toFixed(2)}ms worst `
           + `over ${b.frames} frames (${b.kind}, ${Math.round(b.pixels / 1000)}k px)`;
    }).join(" | ");
    this.buckets.clear();
    console.log(`GPUSTATS ${line}`);
  },
};
