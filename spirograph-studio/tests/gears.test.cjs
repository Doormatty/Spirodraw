const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const path = require("node:path");

const source = readFileSync(path.join(__dirname, "../dist/mechanism.js"), "utf8");
const model = runInNewContext(source + "\nSpiro");
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test("every numbered hole completes its pattern after the first common gear period", () => {
  let combinations = 0;
  for (const [track, fixed] of Object.entries(model.tracks)) {
    for (const mode of fixed.inner ? ["inside", "outside"] : ["outside"]) {
      for (const [wheel, holes] of model.wheels) {
        for (let hole = 1; hole <= holes; hole++) {
          const s = { ...model.base, track, mode, wheel, hole };
          const n = model.laps(s);
          const start = model.pose(s, 0);
          assert.ok(distance(start, model.pose(s, n)) < 1e-8);
          for (let lap = 1; lap < n; lap++) {
            assert.ok(distance(start, model.pose(s, lap)) > 1e-6);
          }
          const [rx, ry] = model.extent(s);
          for (const t of [0.18, 0.51, 0.925, 2.38]) {
            const p = model.pose(s, t);
            assert.ok(Math.abs(p.x) <= rx + 1e-8 && Math.abs(p.y) <= ry + 1e-8);
          }
          combinations++;
        }
      }
    }
  }
  assert.equal(combinations, 6 * [...model.wheels.values()].reduce((a, b) => a + b, 0));
});

test("the wheel rolls continuously through straight-to-curved rack joints and backward across the seam", () => {
  for (const track of ["rack144", "rack150"]) {
    const s = { ...model.base, track, mode: "outside" };
    const count = model.teeth(s);
    const endOfStraight = (count - 12) / (2 * count);
    for (const t of [0, endOfStraight, 0.5, 0.5 + endOfStraight, 1, -1]) {
      const left = model.pose(s, t - 1e-8),
        right = model.pose(s, t + 1e-8);
      assert.ok(distance(left, right) < 0.001);
      assert.ok(Math.hypot(left.cx - right.cx, left.cy - right.cy) < 0.001);
    }
  }
});

test("the same nib pass reproduces its texture after reload, including a direction reversal", () => {
  const s = { ...model.base, runs: [0, 0.5, -0.25] };
  const a = model.sample(s),
    b = model.sample({ ...s });
  assert.deepEqual(a, b);
  assert.equal(a[0].turn, 0);
  assert.ok(Math.abs(a.at(-1).turn + 0.25) < 1e-10);
  assert.ok(a.every((p, i) => i === 0 || p.distance > a[i - 1].distance));
  assert.notDeepEqual(model.sample({ ...s, seed: s.seed + 1 }), a);
});

test("ink distance, pressure and registration are independent of pointer event frequency", () => {
  const stroke = { ...model.base, runs: [0.013, 0.429, -0.083] };
  const live = model.sample({ ...stroke, runs: [stroke.runs[0]] });
  for (const turn of [0.021, 0.168, 0.178, 0.38, 0.429]) model.extendSample(stroke, live, turn, false);
  model.extendSample(stroke, live, 0.429);
  for (const turn of [0.401, 0.144, 0.099, 0.001, -0.083]) model.extendSample(stroke, live, turn, false);
  model.extendSample(stroke, live, -0.083);
  assert.deepEqual(live, model.sample(stroke));
});

const brushSource = readFileSync(path.join(__dirname, "../dist/ballpoint.js"), "utf8");
const brush = runInNewContext(brushSource + "\nBallpoint");
test("the stroke interior carries pigment variation at desk and export scales, without sample-joint dots", () => {
  const mark = { ...model.base, tip: 0.5 };
  const point = (x) => ({ x, y: 0, distance: x, turn: x, tx: 1, ty: 0, offset: 0, pressure: 1 });
  for (const scale of [3, 16]) {
    const frame = { width: 72 * scale, height: 2 * scale };
    const view = { a: scale, e: 0, f: scale + 0.5 };
    const render = (points) => brush.rasterize(frame, view, "#294e86", mark, points);
    const tile = render([point(0), point(72)]);
    const centers = [];
    for (let x = 1; x < frame.width - 1; x++) {
      centers.push(tile.rgba[((scale - tile.top) * tile.width + x - tile.left) * 4 + 3]);
    }
    centers.sort((a, b) => a - b);
    assert.ok(centers[Math.floor(centers.length * 0.1)] < 135);
    assert.ok(centers[Math.floor(centers.length * 0.9)] > 175);
    const split = render(Array.from({ length: 73 }, (_, x) => point(x)));
    assert.deepEqual(tile.rgba, split.rgba);
  }
});
