"use strict";

// The ball carries a film of ink along the stroke. Paper grain stays fixed on
// the sheet, even where the pen reverses or another color crosses its path.
const Ballpoint = (() => {
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);

  function randomSequence(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // Prefilter the pigment maps. At desk scale a pixel covers many paper
  // fibers. At print resolution those same fibers have individually visible edges.
  function mipmaps(width, height, pixels) {
    const levels = [{ width, height, pixels }];
    while (width > 1 && height > 1) {
      const w = width >> 1,
        h = height >> 1;
      const reduced = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = 2 * y * width + 2 * x;
          reduced[y * w + x] = (pixels[i] + pixels[i + 1] + pixels[i + width] + pixels[i + width + 1]) / 4;
        }
      }
      levels.push({ width: w, height: h, pixels: reduced });
      width = w;
      height = h;
      pixels = reduced;
    }
    return levels;
  }

  function ballFilm() {
    const width = 2048,
      height = 64;
    const pixels = new Uint8Array(width * height);
    const random = randomSequence(7183);
    // Periodic, smoothly varying fields control ink starvation and the
    // position of narrow channels swept clean across the rolling contact.
    function band(period) {
      const nodes = Float32Array.from({ length: width / period }, random);
      return (x) => {
        const p = x / period,
          i = Math.floor(p);
        return mix(nodes[i], nodes[(i + 1) % nodes.length], smooth(p - i));
      };
    }
    const supply = band(64),
      skip = band(16),
      drift = band(64),
      flicker = band(8);
    const leftEdge = band(8),
      rightEdge = band(8),
      groove = band(32);
    for (let x = 0; x < width; x++) {
      const dry = smooth(clamp((supply(x) - 0.46) / 0.48));
      const load = (0.98 - dry * 0.41) * (1 - 0.54 * smooth(clamp((skip(x) - 0.67) / 0.3)));
      const channel = -0.1 + (drift(x) - 0.5) * 0.76 + (flicker(x) - 0.5) * 0.09;
      const gap = 0.13 + 0.29 * groove(x);
      for (let y = 0; y < height; y++) {
        const v = (2 * (y + 0.5)) / height - 1;
        const mainStreak = smooth(clamp(1 - Math.abs(v - channel) / gap));
        const fineStreak = clamp(1 - Math.abs(v + 0.57 - channel * 0.22) / 0.095);
        const edge = v < 0 ? leftEdge(x) : rightEdge(x);
        const fringe = clamp((1.06 - 0.18 * edge - Math.abs(v)) * 7);
        const film =
          load * (1 - (0.12 + 0.8 * groove(x)) * mainStreak) * (1 - (0.1 + 0.52 * skip(x)) * fineStreak);
        pixels[y * width + x] = 255 * clamp(film * fringe * (0.9 + random() * 0.17));
      }
    }
    return mipmaps(width, height, pixels);
  }

  function paperTooth() {
    const size = 256,
      pixels = new Uint8Array(size * size);
    const random = randomSequence(93941);
    for (let i = 0; i < pixels.length; i++) pixels[i] = 238 + random() * 17;
    // Small depressions and oblique fibers interrupt the ink film. Their
    // interiors can stay almost bare while the surrounding ink is saturated.
    for (let i = 0; i < 2900; i++) {
      const cx = random() * size,
        cy = random() * size,
        angle = random() * Math.PI;
      const long = 1.0 + random() ** 2 * 4.4,
        short = 0.55 + random() * 1.1;
      const depth = 0.25 + random() ** 2 * 0.73,
        reach = Math.ceil(Math.max(long, short));
      const cos = Math.cos(angle),
        sin = Math.sin(angle);
      for (let y = Math.floor(cy) - reach; y <= cy + reach; y++) {
        for (let x = Math.floor(cx) - reach; x <= cx + reach; x++) {
          const dx = x - cx,
            dy = y - cy;
          const a = (dx * cos + dy * sin) / long,
            b = (dy * cos - dx * sin) / short;
          const depression = clamp(1.6 * (1 - a * a - b * b));
          pixels[(y & 255) * size + (x & 255)] *= 1 - depth * depression;
        }
      }
    }
    return mipmaps(size, size, pixels);
  }

  function readMap(map, x, y, wrapY) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      w = map.width,
      h = map.height;
    const x0 = ix & (w - 1),
      x1 = (ix + 1) & (w - 1);
    const y0 = wrapY ? iy & (h - 1) : Math.min(h - 1, Math.max(iy, 0));
    const y1 = wrapY ? (iy + 1) & (h - 1) : Math.min(h - 1, Math.max(iy + 1, 0));
    const pixels = map.pixels,
      tx = x - ix;
    return (
      mix(
        mix(pixels[y0 * w + x0], pixels[y0 * w + x1], tx),
        mix(pixels[y1 * w + x0], pixels[y1 * w + x1], tx),
        y - iy,
      ) / 255
    );
  }

  let filmLevels, paperLevels, transfer;
  function rasterize(canvas, m, color, stroke, points, from = 1, to = points.length - 1) {
    if (to < from) return;
    const scale = m.a;
    const nib = stroke.tip * 1.95,
      nibPixels = nib * scale;
    const margin = nibPixels + 2;
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (let i = from - 1; i <= to; i++) {
      const { x, y } = points[i];
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    left = Math.max(0, Math.floor(left * scale + m.e - margin));
    top = Math.max(0, Math.floor(top * scale + m.f - margin));
    right = Math.min(canvas.width, Math.ceil(right * scale + m.e + margin));
    bottom = Math.min(canvas.height, Math.ceil(bottom * scale + m.f + margin));
    const width = right - left,
      height = bottom - top;
    if (width <= 0 || height <= 0) return;

    filmLevels ??= ballFilm();
    paperLevels ??= paperTooth();
    const rgba = new Uint8ClampedArray(width * height * 4);
    const level = (levels, footprint) =>
      levels[Math.min(levels.length - 1, Math.max(0, Math.floor(Math.log2(footprint))))];
    const film = level(filmLevels, 32 / nibPixels),
      paper = level(paperLevels, 18 / scale);
    const filmScale = film.width / filmLevels[0].width;
    const paperScale = (18 * paper.width) / paperLevels[0].width / scale;
    const uScale = (16 * filmScale) / nib,
      startU = (stroke.seed % 2048) * filmScale;
    const offsetX = m.e - left,
      offsetY = m.f - top;
    const pigment = parseInt(color.slice(1), 16);
    const red = (pigment >> 16) * 0.83,
      green = ((pigment >> 8) & 255) * 0.83,
      blue = (pigment & 255) * 0.83;

    // Rasterize only the swept nib. Adjacent spans share a transverse cut
    // through the ball, so sample endpoints never stamp circular dark spots.
    for (let i = from; i <= to; i++) {
      const a = points[i - 1],
        b = points[i];
      const ax = a.x * scale + offsetX,
        ay = a.y * scale + offsetY;
      const bx = b.x * scale + offsetX,
        by = b.y * scale + offsetY;
      const dx = bx - ax,
        dy = by - ay,
        length = Math.hypot(dx, dy);
      if (length < 1e-8) continue;
      const tx = dx / length,
        ty = dy / length,
        sign = Math.sign(b.turn - a.turn);
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - margin));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - margin));
      const x1 = Math.min(width, Math.ceil(Math.max(ax, bx) + margin));
      const y1 = Math.min(height, Math.ceil(Math.max(ay, by) + margin));
      for (let y = y0; y < y1; y++) {
        const ry = y + 0.5 - ay;
        for (let x = x0; x < x1; x++) {
          const rx = x + 0.5 - ax;
          if (sign * (rx * a.tx + ry * a.ty) < 0 || sign * ((rx - dx) * b.tx + (ry - dy) * b.ty) >= 0)
            continue;
          const t = clamp((rx * tx + ry * ty) / length);
          const pressure = mix(a.pressure, b.pressure, t);
          const diameter = nibPixels * pressure,
            cross = ry * tx - rx * ty - nibPixels * mix(a.offset, b.offset, t);
          const coverage = Math.min(1, diameter, diameter * 0.5 + 0.5 - Math.abs(cross));
          if (coverage <= 0) continue;
          const u = startU + mix(a.distance, b.distance, t) * uScale;
          // Clamp to the outermost sampled strip when antialiasing narrow lines.
          const v = clamp(cross / Math.max(diameter, 1.0) + 0.5) * (film.height - 1);
          const rollingInk = readMap(film, u, v, false);
          const tooth = readMap(
            paper,
            (x + 0.5 - offsetX) * paperScale,
            (y + 0.5 - offsetY) * paperScale,
            true,
          );
          const pooledInk = clamp((pressure - 1.06) * 1.8);
          const alpha = clamp(mix(rollingInk, 0.99, pooledInk) * tooth * pressure * 1.06) * coverage;
          const at = (y * width + x) * 4;
          const previous = rgba[at + 3] / 255;
          if (previous === 0) {
            rgba[at] = red;
            rgba[at + 1] = green;
            rgba[at + 2] = blue;
            rgba[at + 3] = 255 * alpha;
          } else {
            // A second deposit absorbs some of the light that passed through
            // the first. Use the same multiply blend as the canvas layer pass.
            const fresh = alpha * (1 - previous);
            const overlap = previous * alpha / 255;
            const retained = previous * (1 - alpha);
            const combined = previous + fresh;
            rgba[at] = (rgba[at] * (retained + overlap * red) + fresh * red) / combined;
            rgba[at + 1] = (rgba[at + 1] * (retained + overlap * green) + fresh * green) / combined;
            rgba[at + 2] = (rgba[at + 2] * (retained + overlap * blue) + fresh * blue) / combined;
            rgba[at + 3] = 255 * combined;
          }
        }
      }
    }
    return { rgba, width, height, left, top };
  }

  function paint(ctx, color, stroke, points, from, to) {
    const tile = rasterize(ctx.canvas, ctx.getTransform(), color, stroke, points, from, to);
    if (!tile) return;
    const { rgba, width, height, left, top } = tile;
    transfer ??= document.createElement("canvas").getContext("2d");
    if (transfer.canvas.width < width) transfer.canvas.width = width;
    if (transfer.canvas.height < height) transfer.canvas.height = height;
    transfer.putImageData(new ImageData(rgba, width, height), 0, 0);
    ctx.save();
    ctx.resetTransform();
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(transfer.canvas, 0, 0, width, height, left, top, width, height);
    ctx.restore();
  }
  return { paint, rasterize };
})();
