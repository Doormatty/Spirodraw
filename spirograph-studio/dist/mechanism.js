"use strict";

// A pitch radius of N drawing units gives an N-tooth wheel a tooth pitch of 2π.
const Spiro = (() => {
  const tau = 2 * Math.PI;
  const wheels = new Map([
    [24, 5],
    [30, 7],
    [32, 9],
    [36, 11],
    [40, 13],
    [42, 14],
    [45, 16],
    [48, 17],
    [50, 18],
    [52, 19],
    [56, 21],
    [60, 23],
    [63, 25],
    [64, 25],
    [72, 29],
    [75, 31],
    [80, 33],
    [84, 35],
  ]);
  const tracks = {
    small: { name: "Ring", inner: 96, outer: 144 },
    large: { name: "Ring", inner: 105, outer: 150 },
    rack144: { name: "Rack", outer: 144 },
    rack150: { name: "Rack", outer: 150 },
  };
  const colors = [
    { name: "Prussian blue", hex: "#294e86" },
    { name: "Vermilion", hex: "#bd5139" },
    { name: "Forest green", hex: "#37745e" },
    { name: "Violet", hex: "#775988" },
    { name: "Ochre", hex: "#aa802b" },
    { name: "Graphite", hex: "#373b3d" },
  ];
  const base = {
    track: "small",
    mode: "inside",
    wheel: 50,
    hole: 8,
    color: 0,
    tip: 0.5,
    phase: 0,
    seed: 143,
  };
  function recipe(wheel, hole, color, extra = {}) {
    return { ...base, wheel, hole, color, ...extra };
  }
  const presets = [
    { name: "Classic rosette", layers: [recipe(50, 8, 0), recipe(75, 16, 1, { seed: 218 })] },
    {
      name: "Wildflower",
      layers: [
        recipe(75, 17, 2, { track: "large" }),
        recipe(75, 21, 2, { track: "large" }),
        recipe(75, 27, 4, { track: "large" }),
      ],
    },
    {
      name: "Silk ribbon",
      layers: [
        recipe(63, 2, 3, { track: "large" }),
        recipe(63, 7, 3, { track: "large", phase: 0.12 }),
        recipe(63, 13, 0, { track: "large", phase: 0.21 }),
      ],
    },
    {
      name: "Sunburst",
      layers: [recipe(80, 1, 4, { track: "large" }), recipe(80, 5, 1, { track: "large", phase: 0.1 })],
    },
  ];
  function gcd(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
  }
  function teeth(s) {
    const track = tracks[s.track];
    return s.mode === "inside" && track.inner ? track.inner : track.outer;
  }
  function laps(s) {
    return s.wheel / gcd(teeth(s), s.wheel);
  }
  function holeRadius(wheel, hole) {
    return Math.max(0.7, wheel - 6.8 - (hole - 1) * 2.04);
  }
  // Distance along a stadium's pitch curve. Both straight runs and both caps
  // share one continuous arclength parameter, including the closing seam.
  function rackContact(count, turn) {
    const cap = 12,
      straight = (count - cap) * Math.PI,
      arc = Math.PI * cap;
    let arcLength = (turn - Math.floor(turn)) * count * tau;
    if (arcLength < straight) return [arcLength - straight / 2, -cap, -Math.PI / 2];
    arcLength -= straight;
    if (arcLength < arc) {
      const n = arcLength / cap - Math.PI / 2;
      return [straight / 2 + cap * Math.cos(n), cap * Math.sin(n), n];
    }
    arcLength -= arc;
    if (arcLength < straight) return [straight / 2 - arcLength, cap, Math.PI / 2];
    const n = (arcLength - straight) / cap + Math.PI / 2;
    return [-straight / 2 + cap * Math.cos(n), cap * Math.sin(n), n];
  }
  function pose(s, turn) {
    const r = s.wheel,
      R = teeth(s),
      t = turn * tau,
      d = holeRadius(r, s.hole);
    let cx, cy, angle;
    if (!tracks[s.track].inner) {
      const [x, y, n] = rackContact(R, turn);
      cx = x + r * Math.cos(n);
      cy = y + r * Math.sin(n);
      angle = n + Math.PI + (t * R) / r + s.phase;
    } else {
      const inside = s.mode === "inside",
        orbit = inside ? R - r : R + r;
      cx = orbit * Math.cos(t - Math.PI / 2);
      cy = orbit * Math.sin(t - Math.PI / 2);
      angle = ((inside ? -1 : 1) * t * orbit) / r - Math.PI / 2 + (inside ? 0 : Math.PI) + s.phase;
    }
    return { cx, cy, angle, x: cx + d * Math.cos(angle), y: cy + d * Math.sin(angle) };
  }
  function extent(s, guides = false) {
    const r = s.wheel,
      track = tracks[s.track],
      R = teeth(s),
      d = guides ? r : holeRadius(r, s.hole);
    if (!track.inner) return [((R - 12) * Math.PI) / 2 + 12 + r + d, 12 + r + d];
    let radius = (s.mode === "inside" ? R - r : R + r) + d;
    if (guides) radius = Math.max(radius, track.outer + 2);
    return [radius, radius];
  }
  function samplesPerLap(s) {
    const R = teeth(s),
      r = s.wheel;
    if (!tracks[s.track].inner) return Math.ceil(tau * (R + r) * 1.25);
    const orbit = s.mode === "inside" ? R - r : R + r;
    return Math.ceil(Math.max(180, (110 * orbit) / r, tau * orbit * 1.15));
  }
  function noise(i, seed) {
    let x = Math.imul((i + seed) | 0, 0x45d9f3b);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }
  function smoothNoise(position, seed) {
    const cell = Math.floor(position);
    const f = position - cell;
    const w = f * f * (3 - 2 * f);
    return noise(cell, seed) * (1 - w) + noise(cell + 1, seed) * w;
  }

  function inkPoint(s, turn, previous) {
    const p = pose(s, turn);
    const delta = 0.000001;
    const next = pose(s, turn + delta);
    const dx = next.x - p.x,
      dy = next.y - p.y;
    const step = Math.hypot(dx, dy);
    const distance = previous ? previous.distance + Math.hypot(p.x - previous.x, p.y - previous.y) : 0;
    const speed = step / (delta * tau * teeth(s));
    const slow = 1 / (1 + 9 * speed * speed);
    const pressure = 0.76 + 0.35 * smoothNoise(distance * 0.11, s.seed) + 0.23 * slow;
    const offset = (smoothNoise(distance * 0.83, s.seed + 912) - 0.5) * 0.16;
    return { x: p.x, y: p.y, turn, distance, pressure, offset, tx: dx / step, ty: dy / step };
  }

  // Sample on the same angular grid whether one move arrives in a single
  // event or dozens. A turn-around is an exact endpoint shared by both runs.
  function extendSample(s, points, end, includeEnd = true) {
    const start = points.at(-1).turn;
    if (start === end) return;
    const direction = Math.sign(end - start);
    const perLap = samplesPerLap(s);
    let tick = Math.floor(direction * start * perLap + 1e-9) + 1;
    const limit = direction * end * perLap;
    for (; tick <= limit + 1e-9; tick++) {
      points.push(inkPoint(s, (direction * tick) / perLap, points.at(-1)));
    }
    if (includeEnd && Math.abs(points.at(-1).turn - end) > 1e-12) {
      points.push(inkPoint(s, end, points.at(-1)));
    }
  }

  const cache = new WeakMap();
  function sample(s) {
    if (cache.has(s)) return cache.get(s);
    const turns = s.runs || [0, laps(s)];
    const points = [inkPoint(s, turns[0])];
    for (const end of turns.slice(1)) extendSample(s, points, end);
    cache.set(s, points);
    return points;
  }

  function paint(ctx, s, points, from, to) {
    Ballpoint.paint(ctx, colors[s.color].hex, s, points, from, to);
  }
  function teethPath(radius, count, invert = false) {
    const path = new Path2D();
    for (let j = 0; j < count; j++) {
      for (const [fraction, depth] of [
        [0, -0.9],
        [0.18, -0.9],
        [0.36, 0.9],
        [0.64, 0.9],
        [0.82, -0.9],
      ]) {
        const a = ((j + fraction) * tau) / count,
          r = radius + depth * (invert ? -1 : 1);
        const x = r * Math.cos(a),
          y = r * Math.sin(a);
        if (j === 0 && fraction === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
    }
    path.closePath();
    return path;
  }
  const parts = new Map();
  function physicalPart(type, id) {
    const key = type + id;
    if (parts.has(key)) return parts.get(key);
    const body = new Path2D(),
      etch = new Path2D(),
      holes = [];
    let w, h;
    function circle(path, x, y, r) {
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, tau);
    }
    if (type === "wheel") {
      w = h = id + 2;
      body.addPath(teethPath(id, id));
      circle(etch, 0, 0, id - 3.6);
      let angle = 0;
      for (let k = 1; k <= wheels.get(id); k++) {
        const d = holeRadius(id, k),
          p = { x: d * Math.cos(angle), y: d * Math.sin(angle), angle };
        holes.push(p);
        circle(body, p.x, p.y, 2.15);
        angle += Math.min(Math.PI * 0.7, 8.1 / Math.max(d, 1));
      }
    } else if (tracks[id].inner) {
      const t = tracks[id];
      w = h = t.outer + 2;
      body.addPath(teethPath(t.outer, t.outer));
      body.addPath(teethPath(t.inner, t.inner, true));
      circle(etch, 0, 0, t.outer - 5);
      circle(etch, 0, 0, t.inner + 5);
      for (let k = 0; k < 12; k++) {
        const a = (k * tau) / 12;
        const r = (t.outer + t.inner) / 2;
        circle(body, r * Math.cos(a), r * Math.sin(a), 3.4);
        const x = Math.cos(a + 0.08),
          y = Math.sin(a + 0.08);
        etch.moveTo(x * (t.inner + 6), y * (t.inner + 6));
        etch.lineTo(x * (t.inner + 13), y * (t.inner + 13));
      }
    } else {
      const R = tracks[id].outer;
      w = ((R - 12) * Math.PI) / 2 + 14;
      h = 14;
      for (let j = 0; j < R * 5; j++) {
        const [x, y, n] = rackContact(R, j / (R * 5)),
          depth = j % 5 === 2 || j % 5 === 3 ? 0.9 : -0.9;
        const xx = x + Math.cos(n) * depth,
          yy = y + Math.sin(n) * depth;
        if (!j) body.moveTo(xx, yy);
        else body.lineTo(xx, yy);
      }
      body.closePath();
      for (let i = -3; i <= 3; i++) circle(body, (i * w) / 3.5, 0, 2.4);
    }
    const part = { body, etch, w, h, holes };
    parts.set(key, part);
    return part;
  }
  function drawPart(ctx, part, line, mini = false) {
    ctx.fillStyle = mini ? "#c7d2bd" : "rgba(109,145,125,.14)";
    ctx.strokeStyle = mini ? "#587463" : "rgba(48,88,72,.7)";
    ctx.lineWidth = line;
    ctx.fill(part.body, "evenodd");
    ctx.stroke(part.body);
    ctx.lineWidth = line * 0.7;
    ctx.stroke(part.etch);
  }
  function thumbnail(canvas, type, id) {
    const ctx = canvas.getContext("2d"),
      p = physicalPart(type, id),
      w = canvas.width,
      h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const scale = Math.min((w * 0.44) / p.w, (h * 0.46) / p.h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    drawPart(ctx, p, 1.28 / scale, true);
    ctx.restore();
  }
  return {
    tau,
    tracks,
    wheels,
    colors,
    base,
    presets,
    teeth,
    laps,
    pose,
    extent,
    sample,
    extendSample,
    paint,
    physicalPart,
    drawPart,
    thumbnail,
  };
})();
