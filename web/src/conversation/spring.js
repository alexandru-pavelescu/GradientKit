/// A spring, solved in closed form rather than stepped.
///
/// SwiftUI's `interpolatingSpring` is what moves the native screen, and the web has no equivalent
/// that can be retargeted mid-flight — a CSS transition restarts from wherever it was, with its
/// velocity thrown away. This is the same spring, evaluated exactly at whatever time a frame asks.
export class Spring {
  /// **Figma's "Gentle" smart-animate spring**, transcribed: mass 1, stiffness 100, damping 15 —
  /// a damping ratio of 0.75, so the settle is a lean into place rather than a bounce.
  static gentle = new Spring({ mass: 1, stiffness: 100, damping: 15 });

  constructor({ mass = 1, stiffness = 100, damping = 15 } = {}) {
    this.omega = Math.sqrt(stiffness / mass);
    this.zeta = damping / (2 * Math.sqrt(stiffness * mass));
    // How long until what is left is under a thousandth of the distance.
    const slowest = this.zeta <= 1 ? this.zeta * this.omega
                                   : this.omega * (this.zeta - Math.sqrt(this.zeta * this.zeta - 1));
    this.settleTime = Math.log(1000) / slowest;
  }

  /// The fraction of the distance still to cover `t` seconds after starting from rest: 1 at zero,
  /// tending to 0, and briefly negative when the spring overshoots.
  remaining(t) {
    if (t <= 0) return 1;
    if (t >= this.settleTime) return 0;
    const { omega, zeta } = this;
    if (zeta < 1) {
      const damped = omega * Math.sqrt(1 - zeta * zeta);
      return Math.exp(-zeta * omega * t)
           * (Math.cos(damped * t) + (zeta * omega / damped) * Math.sin(damped * t));
    }
    if (zeta === 1) return Math.exp(-omega * t) * (1 + omega * t);
    const root = Math.sqrt(zeta * zeta - 1);
    const fast = omega * (zeta + root), slow = omega * (zeta - root);
    return (fast * Math.exp(-slow * t) - slow * Math.exp(-fast * t)) / (fast - slow);
  }
}

/// One animated number.
///
/// **Retargeting adds a spring rather than replacing one**, which is what makes
/// `interpolatingSpring` interpolating: answer two questions in quick succession and the second
/// motion is laid over the first, with nothing snapping.
export class SpringValue {
  #runs = [];

  constructor(value, spring = Spring.gentle) {
    this.target = value;
    this.spring = spring;
  }

  set(target, now, animated = true) {
    if (!animated) { this.#runs = []; this.target = target; return; }
    if (target === this.target) return;
    this.#runs.push({ delta: target - this.target, start: now });
    this.target = target;
  }

  at(now) {
    const settle = this.spring.settleTime;
    this.#runs = this.#runs.filter(run => now - run.start < settle);
    let value = this.target;
    for (const run of this.#runs) value -= run.delta * this.spring.remaining(now - run.start);
    return value;
  }

  /// False once every spring has settled. Only meaningful after `at`.
  get active() { return this.#runs.length > 0; }
}
