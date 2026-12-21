import test from "node:test";
import assert from "node:assert/strict";
import { Conversation, Question, Input, Motion, Pose } from "../src/conversation/conversation.js";
import { Spring, SpringValue } from "../src/conversation/spring.js";
import { MovingGradientLayer } from "../src/moving-gradient/layer.js";
import * as everything from "../src/index.js";

const FRAME = { width: 402, height: 874 };
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const ask = (id, height) => new Question({ id, ask: id, height, input: Input.choice([{ title: "A", answer: "A" }]) });
const flow = (...questions) => new Conversation({ questions, signOff: "Done." });

test("the whole package imports where there is no DOM", () => {
  assert.equal(typeof everything.ConversationView, "function");
  assert.equal(typeof everything.MovingGradientView, "function");
});

test("progress runs 0 at the first question to 1 at the sign-off", () => {
  const c = flow(ask("a"), ask("b"), ask("c"));
  assert.equal(c.stepCount, 4);
  assert.equal(c.progress(0), 0);
  near(c.progress(1), 1 / 3);
  assert.equal(c.progress(3), 1);
  assert.equal(c.isSignOff(2), false);
  assert.equal(c.isSignOff(3), true);
  assert.equal(c.question(3), null);
});

test("with the design's three questions, the live question lands on the measured tops", () => {
  const c = flow(ask("a"), ask("b"), ask("c"));
  const m = c.motion;
  [576, 601, 574, 644].forEach((y, step) => near(m.value(m.liveY, c.progress(step)), y));
});

test("the newest answered entry sits one gap above the live question", () => {
  const c = flow(ask("a"), ask("b"), ask("c"));
  near(c.entryY(0, 1), 601 - 155);
  near(c.entryY(1, 2), 574 - 155);
  near(c.entryY(0, 2), 574 - 155 - 155);
  // The sign-off needs more, because the rule sits in the gap.
  near(c.entryY(2, 3), 644 - 221);
  near(c.entryY(0, 3), 644 - 221 - 155 - 155);
});

test("each entry steps by its own height, so a three-line question cannot crowd the one above", () => {
  const c = flow(ask("a"), ask("b", 78), ask("c"));
  near(c.entryY(0, 3), 644 - 221 - 155 - (155 + 26));
});

test("a fourth question re-spaces the travel rather than falling off a table", () => {
  const c = flow(ask("a"), ask("b"), ask("c"), ask("d"));
  const m = c.motion;
  // Halfway through five steps is halfway between the second and third control points.
  near(m.value(m.liveY, c.progress(2)), (601 + 574) / 2);
  const pose = m.pose(m.front, c.progress(2));
  near(pose.zoom, (224 / 230 + 178 / 230) / 2);
  near(pose.rise, ((249 - 429) + (175 - 429)) / 2);
});

test("curves clamp outside 0…1 and survive a single control point", () => {
  const m = Motion.figma;
  assert.equal(m.value(m.liveY, -1), 576);
  assert.equal(m.value(m.liveY, 2), 644);
  assert.deepEqual(m.pose([new Pose(2, 3)], 0.5), new Pose(2, 3));
  assert.equal(m.value([], 0.5), 0);
});

test("entries dissolve as they leave the top", () => {
  assert.equal(Conversation.entryOpacity(8), 0);
  assert.equal(Conversation.entryOpacity(48), 0.5);
  assert.equal(Conversation.entryOpacity(400), 1);
});

test("the rising layer's first pose is the one the original shipped by hand", () => {
  assert.deepEqual(Motion.figma.rising[0], new Pose(1, 0));
});

test("the gentle spring has a damping ratio of 0.75, starts at rest and settles", () => {
  const s = Spring.gentle;
  near(s.zeta, 0.75);
  assert.equal(s.remaining(0), 1);
  // Starts from rest: no distance covered in the first instant.
  near(s.remaining(1e-4), 1, 1e-6);
  assert.ok(Math.min(...Array.from({ length: 200 }, (_, i) => s.remaining(i / 100))) < 0, "it overshoots");
  assert.equal(s.remaining(s.settleTime), 0);
  assert.ok(Math.abs(s.remaining(s.settleTime - 1e-6)) < 1e-3);
});

test("retargeting a value mid-flight adds a spring rather than snapping", () => {
  const v = new SpringValue(0);
  v.set(10, 0);
  const before = v.at(0.1);
  v.set(20, 0.1);
  near(v.at(0.1), before);              // continuous at the moment of retargeting
  assert.equal(v.at(5), 20);
  assert.equal(v.active, false);
  v.set(3, 6, false);
  assert.equal(v.at(6), 3);
});

test("the background draws only the frame; a blurred layer keeps the frame grown by its padding", () => {
  const { background, front, rising } = MovingGradientLayer;
  assert.equal(background.needsPostPasses, false);
  assert.deepEqual(background.visibleRect(FRAME), { x: 322, y: 94, width: 402, height: 874 });
  assert.equal(front.padding, 135);
  assert.deepEqual(front.visibleRect(FRAME), { x: -135, y: -135, width: 500, height: 500 });
  assert.equal(rising.padding, 157);
  assert.deepEqual(rising.visibleRect(FRAME), { x: -13, y: 146, width: 716, height: 701 });
});

test("a layer nowhere near the frame falls back to its whole square", () => {
  const away = MovingGradientLayer.background.with({ origin: { x: 5000, y: 5000 } });
  assert.deepEqual(away.visibleRect(FRAME), away.wholeRect);
});

test("zoom is remapped against the layer's aspect; speed is a share of a 0.25 ceiling", () => {
  near(MovingGradientLayer.front.resolvedZoom, 7.1, 0.1);
  near(MovingGradientLayer.front.rotationSpeed, 0.03);
  assert.equal(MovingGradientLayer.front.with({ speedPercent: 400 }).rotationSpeed, 0.25);
});

test("presets are values: deriving one leaves the original alone", () => {
  const { front, rising } = MovingGradientLayer;
  assert.equal(front.size, 230);
  assert.equal(rising.size, 690);
  near(rising.blurSigma, 52.2);
  assert.equal(rising.shadowSigma, front.shadowSigma);
  assert.notEqual(rising.origin, front.origin);
});
