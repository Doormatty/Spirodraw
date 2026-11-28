"use strict";

(() => {
  const { tracks, wheels, colors, presets, base, tau } = Spiro;
  const $ = (id) => document.getElementById(id);
  const icons = {
    book: '<path d="M3 5c3-1.5 6-1.3 9 .7 3-2 6-2.2 9-.7v14c-3-1.5-6-1.3-9 .7-3-2-6-2.2-9-.7zM12 6v13"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    gear: '<path d="m10 3-.6 2.5-2 .9L5 5.7 3 9l1.9 1.7v2.5L3 15l2 3.3 2.4-.7 2 .9.6 2.5h4l.6-2.5 2-.9 2.4.7 2-3.3-1.9-1.8v-2.5L21 9l-2-3.3-2.4.7-2-.9L14 3z"/><circle cx="12" cy="12" r="3.3"/>',
    pen: '<path d="m4 16-1 5 5-1L20 8l-4-4zM13 7l4 4M4 16l4 4M16 4l1.2-1.2c.8-.8 1.8-.8 2.6 0l1.4 1.4c.8.8.8 1.8 0 2.6L20 8"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    play: '<path d="m7 4 13 8-13 8z" fill="currentColor" stroke="none"/>',
    finish: '<path d="m4 5 11 7-11 7zM19 5v14"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    sheet: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5"/>',
    undo: '<path d="M4 9h10a6 6 0 0 1 0 12M4 9l5-5M4 9l5 5" transform="translate(0 -2)"/>',
    redo: '<path d="M20 9H10a6 6 0 0 0 0 12M20 9l-5-5M20 9l-5 5" transform="translate(0 -2)"/>',
    trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    library:
      '<rect x="3" y="4" width="5" height="16" rx="1"/><path d="M10 4h4v16h-4zM16 6l4-1 3 14-4 1zM4 8h3"/>',
    close: '<path d="m5 5 14 14M19 5 5 19"/>',
  };
  function icon(name) {
    return (
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
      icons[name] +
      "</svg>"
    );
  }
  document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

  const key = "spirograph.studio.v1",
    board = $("board"),
    dialog = $("dialog");
  const canvases = ["paper", "ink", "overlay", "rulers"].map($);
  const [paper, ink, overlay, rulers] = canvases.map((c) => c.getContext("2d"));
  let settings = { ...base },
    layers = presets[0].layers.slice(),
    preset = 0,
    showGears = false,
    zoom = 1;
  let active = null,
    drag = null,
    frame = 0,
    view = null,
    width = 1,
    height = 1,
    dpr = 1;
  const compactDesk = matchMedia("(max-width: 760px), (max-height: 520px)");
  for (const dock of [$("gear-dock"), $("library-dock")]) {
    const storageKey = key + "." + dock.id;
    let preference;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored === "open" || stored === "closed") preference = stored === "open";
    } catch {
      /* Disclosure controls also work without storage. */
    }
    let lastOpen;
    function applyPreference() {
      lastOpen = preference ?? !compactDesk.matches;
      dock.open = lastOpen;
    }
    applyPreference();
    compactDesk.addEventListener("change", applyPreference);
    dock.addEventListener("toggle", () => {
      if (dock.open === lastOpen) return;
      preference = lastOpen = dock.open;
      try {
        localStorage.setItem(storageKey, dock.open ? "open" : "closed");
      } catch {
        /* Keep the preference for this session. */
      }
    });
  }
  const history = [],
    future = [];
  function valid(s) {
    return (
      s &&
      Object.hasOwn(tracks, s.track) &&
      ["inside", "outside"].includes(s.mode) &&
      wheels.has(s.wheel) &&
      Number.isInteger(s.hole) &&
      s.hole > 0 &&
      s.hole <= wheels.get(s.wheel) &&
      Number.isInteger(s.color) &&
      colors[s.color] &&
      [0.3, 0.5, 0.7].includes(s.tip) &&
      Number.isFinite(s.phase) &&
      Number.isFinite(s.seed) &&
      (!s.runs || (Array.isArray(s.runs) && s.runs.length >= 2 && s.runs.every(Number.isFinite)))
    );
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && valid(saved.settings) && Array.isArray(saved.layers) && saved.layers.every(valid)) {
      settings = saved.settings;
      layers = saved.layers;
      showGears = saved.showGears === true;
      preset = Number.isInteger(saved.preset) && presets[saved.preset] ? saved.preset : null;
    }
  } catch {
    /* A sheet also works with browser storage unavailable. */
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ settings, layers, preset, showGears }));
    } catch {
      $("announcement").textContent = "Browser storage is unavailable. Export a PNG to keep this drawing.";
    }
  }
  function snapshot() {
    return { layers, preset, settings: { ...settings } };
  }
  function pushHistory() {
    history.push(snapshot());
    if (history.length > 60) history.shift();
    future.length = 0;
  }
  function applyState(state) {
    layers = state.layers;
    preset = state.preset;
    settings = state.settings || settings;
    refresh();
    save();
  }
  function announce(message) {
    $("announcement").textContent = message;
  }
  function drawControls() {
    const track = tracks[settings.track],
      t = Spiro.teeth(settings),
      holes = wheels.get(settings.wheel);
    $("track-value").textContent = track.name + " " + t;
    $("wheel-value").textContent = "Wheel " + settings.wheel;
    Spiro.thumbnail($("track").querySelector("canvas"), "track", settings.track);
    Spiro.thumbnail($("wheel").querySelector("canvas"), "wheel", settings.wheel);
    $("hole").max = holes;
    $("hole").value = settings.hole;
    $("hole-value").value = settings.hole + " / " + holes;
    $("hole").setAttribute("aria-valuetext", "Hole " + settings.hole + " of " + holes);
    $("hole").style.setProperty("--progress", ((settings.hole - 1) / (holes - 1)) * 100 + "%");
    $("ink-name").textContent = colors[settings.color].name;
    $("color-" + settings.color).checked = true;
    $("tip-" + settings.tip).checked = true;
    $(settings.mode).checked = true;
    $("mode").hidden = !track.inner;
    $("gears").checked = showGears;
  }
  function updateSheet() {
    const count = layers.length;
    $("layer-count").textContent = count + " " + (count === 1 ? "layer" : "layers");
    $("paper").setAttribute(
      "aria-label",
      count
        ? (preset != null ? presets[preset].name + ". " : "") +
            "Spirograph drawing with " +
            layers
              .map(
                (s) =>
                  colors[s.color].name.toLowerCase() +
                  " ink, " +
                  tracks[s.track].name.toLowerCase() +
                  " " +
                  Spiro.teeth(s) +
                  ", wheel " +
                  s.wheel +
                  ", hole " +
                  s.hole,
              )
              .join(". ")
        : "Blank drawing sheet",
    );
    $("undo").disabled = !history.length && !layers.length && !active && !drag;
    $("redo").disabled = !future.length || !!active || !!drag;
    $("clear").disabled = !count && !active && !drag;
    $("export").disabled = !count && !active && !drag;
    $("out").disabled = zoom <= 0.5;
    $("in").disabled = zoom >= 3;
    $("zoom").textContent = Math.round(zoom * 100) + "%";
    $("presets")
      .querySelectorAll("button")
      .forEach((button, i) => button.setAttribute("aria-pressed", String(i === preset)));
    const busy = !!active || !!drag;
    $("draw").disabled = !!drag;
    const drawIcon = $("draw").querySelector("i");
    drawIcon.innerHTML = icon(busy ? "finish" : "play");
    $("draw").querySelector("span").textContent = active
      ? "Finish layer"
      : drag
        ? "Drawing…"
        : "Draw layer";
    for (const field of document.querySelectorAll(".gear-fields,.pen-fields")) field.disabled = busy;
    board.style.touchAction = showGears ? "none" : "pan-y";
    board.style.cursor = showGears ? (drag ? "grabbing" : "grab") : "default";
  }
  const grain = document.createElement("canvas");
  grain.width = grain.height = 180;
  {
    const c = grain.getContext("2d"),
      im = c.createImageData(180, 180);
    let seed = 531;
    for (let i = 0; i < im.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const n = (seed / 4294967296 - 0.5) * 7;
      im.data[i] = 251 + n;
      im.data[i + 1] = 248 + n;
      im.data[i + 2] = 235 + n;
      im.data[i + 3] = 255;
    }
    c.putImageData(im, 0, 0);
    c.strokeStyle = "rgba(123,102,67,.045)";
    c.lineWidth = 0.5;
    for (let i = 0; i < 100; i++) {
      const x = (i * 577) % 181,
        y = (i * 137) % 179;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 2 + (i % 4), y + 0.5);
      c.stroke();
    }
  }
  function background(ctx, w, h) {
    ctx.fillStyle = ctx.createPattern(grain, "repeat");
    ctx.fillRect(0, 0, w, h);
  }
  function camera(w, h, strokes, guides, z = 1) {
    let ex = 0,
      ey = 0;
    function include(s, g) {
      const [x, y] = Spiro.extent(s, g);
      ex = Math.max(ex, x);
      ey = Math.max(ey, y);
    }
    strokes.forEach((s) => include(s, false));
    if (guides) include(settings, true);
    if (!ex) include(settings, false);
    return {
      x: w / 2,
      y: h / 2,
      scale: Math.min((w * 0.85) / (2 * ex), (h * 0.87) / (2 * ey)) * z,
    };
  }
  function setWorld(ctx, v, ratio = 1) {
    ctx.setTransform(v.scale * ratio, 0, 0, v.scale * ratio, v.x * ratio, v.y * ratio);
  }
  function clearContext(ctx) {
    ctx.resetTransform();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  function drawRulers() {
    clearContext(rulers);
    rulers.scale(dpr, dpr);
    const c = rulers;
    c.fillStyle = "#eeeee1";
    c.fillRect(0, 0, width, 16);
    c.fillRect(0, 0, 16, height);
    c.strokeStyle = "#b6bbab";
    c.lineWidth = 0.65;
    c.beginPath();
    c.moveTo(16, 0);
    c.lineTo(16, height);
    c.moveTo(0, 16);
    c.lineTo(width, 16);
    c.stroke();
    // Each division measures one model millimeter. Tick spacing follows zoom.
    const step = view.scale * Math.PI,
      major = step < 2 ? 50 : step < 4 ? 20 : 10,
      minor = step < 2 ? 10 : step < 4 ? 5 : 1;
    c.fillStyle = "#6e7769";
    c.font = "8px monospace";
    c.textAlign = "center";
    function edge(axis, limit, center) {
      for (let n = Math.ceil((16 - center) / step / minor) * minor; n * step + center < limit; n += minor) {
        const pos = n * step + center,
          big = n % major === 0,
          long = big ? 6 : n % (major / 2) === 0 ? 4 : 2;
        c.beginPath();
        if (axis === "x") {
          c.moveTo(pos, 16 - long);
          c.lineTo(pos, 16);
          if (big) c.fillText(n, pos, 8);
        } else {
          c.moveTo(16 - long, pos);
          c.lineTo(16, pos);
          if (big) {
            c.save();
            c.translate(7, pos);
            c.rotate(-Math.PI / 2);
            c.fillText(n, 0, 0);
            c.restore();
          }
        }
        c.stroke();
      }
    }
    edge("x", width, view.x);
    edge("y", height, view.y);
    c.fillStyle = "#eeeee1";
    c.fillRect(0, 0, 15, 15);
    c.fillStyle = "#727969";
    c.font = "7px monospace";
    c.fillText("mm", 8, 10);
  }
  function drawOverlay(turn = 0, stroke = settings) {
    clearContext(overlay);
    if (!showGears) return;
    setWorld(overlay, view, dpr);
    if (drag && drag.data.at(-1).turn !== drag.turn) {
      const tail = [drag.data.at(-1)];
      Spiro.extendSample(drag.stroke, tail, drag.turn);
      Spiro.paint(overlay, drag.stroke, tail);
    }
    const part = Spiro.physicalPart("track", stroke.track),
      wheel = Spiro.physicalPart("wheel", stroke.wheel),
      pose = Spiro.pose(stroke, turn);
    Spiro.drawPart(overlay, part, 0.7 / view.scale);
    overlay.save();
    overlay.translate(pose.cx, pose.cy);
    overlay.rotate(pose.angle - wheel.holes[stroke.hole - 1].angle);
    Spiro.drawPart(overlay, wheel, 0.85 / view.scale);
    overlay.restore();
    overlay.beginPath();
    overlay.arc(pose.x, pose.y, Math.max(1.25, 3.1 / view.scale), 0, tau);
    overlay.fillStyle = colors[stroke.color].hex;
    overlay.fill();
  }
  function render() {
    const visible = active || drag;
    const strokes = visible ? [...layers, visible.stroke] : layers;
    view = camera(width, height, strokes, showGears, zoom);
    clearContext(paper);
    paper.scale(dpr, dpr);
    background(paper, width, height);
    clearContext(ink);
    setWorld(ink, view, dpr);
    for (const s of layers) Spiro.paint(ink, s, Spiro.sample(s));
    if (active) Spiro.paint(ink, active.stroke, active.data, 1, active.until);
    if (drag) Spiro.paint(ink, drag.stroke, drag.data);
    drawOverlay(
      active ? active.data[active.until].turn : drag ? drag.turn : restTurn(),
      visible?.stroke || settings,
    );
    drawRulers();
  }
  function refresh() {
    drawControls();
    updateSheet();
    render();
  }
  function resize() {
    const rect = board.getBoundingClientRect();
    if (rect.width <= 16 || rect.height <= 16) return;
    width = rect.width;
    height = rect.height;
    dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const pixelWidth = Math.round(width * dpr),
      pixelHeight = Math.round(height * dpr);
    for (const canvas of canvases) {
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    }
    render();
    if (drag) drag.angle = pointerAngle(drag);
  }
  function stopActive() {
    if (!active && !drag) return false;
    cancelAnimationFrame(frame);
    active = null;
    if (drag) {
      const id = drag.id;
      drag = null;
      if (board.hasPointerCapture(id)) board.releasePointerCapture(id);
    }
    return true;
  }
  function addLayer(s) {
    stopActive();
    pushHistory();
    layers = [...layers, s];
    preset = null;
    refresh();
    save();
    announce("Layer drawn. " + $("layer-count").textContent + ".");
  }
  function finish() {
    if (active) addLayer(active.stroke);
  }
  function tick(now) {
    if (!active) return;
    const a = active,
      t = Math.min(1, (now - a.start) / a.duration),
      end = Math.floor(t * (a.data.length - 1));
    if (end > a.until) {
      setWorld(ink, view, dpr);
      Spiro.paint(ink, a.stroke, a.data, a.until + 1, end);
      a.until = end;
      drawOverlay(a.data[end].turn, a.stroke);
    }
    if (t >= 1) finish();
    else frame = requestAnimationFrame(tick);
  }
  function draw() {
    if (active) {
      finish();
      return;
    }
    if (drag) return;
    const s = { ...settings, seed: Math.floor(Math.random() * 1000000) },
      data = Spiro.sample(s);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      addLayer(s);
      return;
    }
    active = {
      stroke: s,
      data,
      until: 0,
      start: performance.now(),
      duration: Math.min(6400, 1600 + Spiro.laps(s) * 120),
    };
    updateSheet();
    render();
    frame = requestAnimationFrame(tick);
  }
  function changeSettings(patch) {
    if (active || drag) return;
    Object.assign(settings, patch);
    drawControls();
    render();
    save();
  }
  function undo() {
    if (stopActive()) {
      refresh();
      announce("Stroke canceled.");
      return;
    }
    if (!history.length && !layers.length) return;
    future.push(snapshot());
    applyState(history.pop() || { layers: layers.slice(0, -1), preset: null });
    announce("Undone.");
  }
  function redo() {
    if (!future.length || active || drag) return;
    history.push(snapshot());
    applyState(future.pop());
    announce("Redone.");
  }
  function blank(reset) {
    stopActive();
    pushHistory();
    layers = [];
    preset = null;
    if (reset) {
      settings = { ...base };
      zoom = 1;
      showGears = false;
    }
    refresh();
    save();
    announce("Blank drawing sheet. Undo restores the previous sheet.");
  }

  function radio(group, id, value, text) {
    const input = document.createElement("input"),
      label = document.createElement("label");
    Object.assign(input, { type: "radio", name: group, id, value });
    label.htmlFor = id;
    label.textContent = text;
    return [input, label];
  }
  colors.forEach((c, i) => {
    const [input, label] = radio("ink", "color-" + i, i, "");
    input.setAttribute("aria-label", c.name);
    label.title = c.name;
    label.style.setProperty("--swatch", c.hex);
    label.innerHTML = '<span class="swatch">' + icon("check") + "</span>";
    $("inks").append(input, label);
    input.onchange = () => changeSettings({ color: i });
  });
  [0.3, 0.5, 0.7].forEach((size) => {
    const [input, label] = radio("tip", "tip-" + size, size, size.toFixed(1) + " mm");
    $("tips").append(input, label);
    input.onchange = () => changeSettings({ tip: size });
  });
  function presetThumb(canvas, layers) {
    const c = canvas.getContext("2d"),
      v = camera(150, 150, layers, false, 1.05);
    setWorld(c, v);
    for (const layer of layers) {
      const preview = { ...layer, tip: Math.max(layer.tip, 0.85 / v.scale) };
      Spiro.paint(c, preview, Spiro.sample(layer));
    }
  }
  presets.forEach((p, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "preset";
    button.innerHTML =
      '<canvas aria-hidden="true" width="150" height="150"></canvas><span><strong></strong><small></small></span><span class="preset-check">' +
      icon("check") +
      "</span>";
    button.querySelector("strong").textContent = p.name;
    button.querySelector("small").textContent = p.layers.length + " ink layers";
    button.title = "Load " + p.name;
    button.querySelector(".preset-check svg").setAttribute("width", "14");
    presetThumb(button.querySelector("canvas"), p.layers);
    button.onclick = () => {
      stopActive();
      pushHistory();
      layers = p.layers.slice();
      settings = { ...p.layers[0] };
      preset = i;
      zoom = 1;
      refresh();
      save();
      announce(p.name + " loaded.");
    };
    $("presets").append(button);
  });
  function openDialog(title, content) {
    $("dialog-title").textContent = title;
    $("dialog-content").replaceChildren(content);
    dialog.showModal();
  }
  function catalog(type) {
    const isWheel = type === "wheel",
      grid = document.createElement("div");
    grid.className = "catalog";
    const list = isWheel ? [...wheels.keys()] : Object.keys(tracks);
    for (const id of list) {
      const btn = document.createElement("button"),
        c = document.createElement("canvas"),
        name = document.createElement("b"),
        meta = document.createElement("small");
      btn.type = "button";
      c.width = 180;
      c.height = 94;
      c.setAttribute("aria-hidden", "true");
      Spiro.thumbnail(c, type, id);
      const track = tracks[id];
      name.textContent = isWheel
        ? "Wheel " + id
        : track.name + " " + (track.inner ? track.outer + "/" + track.inner : track.outer);
      meta.textContent = isWheel
        ? wheels.get(id) + " holes"
        : track.inner
          ? "Double-sided ring"
          : "Rounded rack";
      btn.setAttribute("aria-pressed", String(id === settings[type]));
      btn.append(c, name, meta);
      btn.onclick = () => {
        dialog.close();
        changeSettings(
          isWheel
            ? { wheel: id, hole: Math.min(settings.hole, wheels.get(id)) }
            : { track: id, mode: tracks[id].inner ? settings.mode : "outside" },
        );
      };
      grid.append(btn);
    }
    openDialog(isWheel ? "Choose a rolling wheel" : "Choose a fixed track", grid);
    grid.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  $("guide").onclick = () => {
    const article = document.createElement("div");
    article.className = "guide-copy";
    article.innerHTML =
      '<h3>The classic set</h3><p>Choose from 18 round wheels, two double-sided rings, and two rounded racks. The number on each piece is its tooth count. Ring 144/96 has 144 teeth outside and 96 inside. Ring 150/105 works the same way.</p><h3>Make a pattern</h3><p>Choose a fixed track and a rolling wheel. Hole 1 sits near the rim and makes the deepest loops. Higher-numbered holes sit closer to the center. Pick your ballpoint ink and press <b>Draw layer</b> to trace one complete pattern.</p><h3>Roll by hand</h3><p>Turn on <b>Show gears</b>, then drag in a circle around the center of the sheet. Lift to leave a partial stroke. Drag again to continue, or reverse direction to roll back over the ink.</p><h3>Layer the ink</h3><p>Change the pen hole, wheel, or color and draw again on the same sheet. A second pass over a line deepens the ink. The pattern library loads complete examples. Undo restores the previous sheet.</p><p class="guide-source">Based on the <a href="https://www.si.edu/object/nmah_1292825" target="_blank" rel="noreferrer">1967 Kenner set</a>, with <a href="https://spirographicart.com/2014/05/03/radial-distance-holes-spirograph-wheels/" target="_blank" rel="noreferrer">measured hole spacing</a>.</p>';
    openDialog("Gear guide", article);
  };
  $("wheel").onclick = () => catalog("wheel");
  $("track").onclick = () => catalog("track");
  $("close").onclick = () => dialog.close();
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) {
      const b = dialog.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
        dialog.close();
    }
  });
  $("hole").oninput = (e) => changeSettings({ hole: +e.target.value });
  $("mode").onchange = (e) => changeSettings({ mode: e.target.value });
  $("controls").onsubmit = (e) => {
    e.preventDefault();
    draw();
  };
  $("new").onclick = () => blank(true);
  $("clear").onclick = () => blank(false);
  $("undo").onclick = undo;
  $("redo").onclick = redo;
  $("gears").onchange = (e) => {
    if (drag) endDrag(true);
    showGears = e.target.checked;
    updateSheet();
    render();
    save();
  };
  function setZoom(z) {
    zoom = Math.max(0.5, Math.min(3, z));
    updateSheet();
    render();
  }
  $("zoom").onclick = () => setZoom(1);
  $("in").onclick = () => setZoom(zoom + 0.25);
  $("out").onclick = () => setZoom(zoom - 0.25);
  function restTurn() {
    const last = layers.at(-1);
    return last?.runs &&
      last.track === settings.track &&
      last.wheel === settings.wheel &&
      last.mode === settings.mode
      ? last.runs.at(-1)
      : 0;
  }
  function pointerAngle(e) {
    const rect = board.getBoundingClientRect();
    return Math.atan2(e.clientY - rect.top - view.y, e.clientX - rect.left - view.x);
  }
  board.addEventListener("pointerdown", (e) => {
    if (!showGears || active || drag || !e.isPrimary || e.button !== 0) return;
    const turn = restTurn(),
      stroke = { ...settings, seed: Math.floor(Math.random() * 1000000) };
    const data = Spiro.sample({ ...stroke, runs: [turn] });
    drag = {
      stroke,
      data,
      turn,
      runs: [turn],
      angle: pointerAngle(e),
      clientX: e.clientX,
      clientY: e.clientY,
      id: e.pointerId,
      direction: 0,
    };
    board.setPointerCapture(e.pointerId);
    updateSheet();
  });
  board.addEventListener("pointermove", (e) => {
    if (drag?.id !== e.pointerId) return;
    const a = pointerAngle(e),
      delta = Math.atan2(Math.sin(a - drag.angle), Math.cos(a - drag.angle)) / tau;
    if (Math.abs(delta) < 0.00015) return;
    const from = drag.data.length;
    const direction = Math.sign(delta);
    if (drag.direction !== direction) {
      Spiro.extendSample(drag.stroke, drag.data, drag.turn);
      drag.runs.push(drag.turn);
      drag.direction = direction;
    }
    drag.turn += delta;
    drag.angle = a;
    drag.clientX = e.clientX;
    drag.clientY = e.clientY;
    drag.runs[drag.runs.length - 1] = drag.turn;
    Spiro.extendSample(drag.stroke, drag.data, drag.turn, false);
    setWorld(ink, view, dpr);
    Spiro.paint(ink, drag.stroke, drag.data, from);
    drawOverlay(drag.turn, drag.stroke);
  });
  function endDrag(commit) {
    if (!drag) return;
    const s = { ...drag.stroke, runs: drag.runs.slice() };
    if (commit && s.runs.length > 1) addLayer(s);
    else {
      stopActive();
      refresh();
    }
  }
  board.addEventListener("pointerup", (e) => {
    if (drag?.id === e.pointerId) endDrag(true);
  });
  board.addEventListener("lostpointercapture", (e) => {
    if (drag?.id === e.pointerId) endDrag(true);
  });
  board.addEventListener("pointercancel", (e) => {
    if (drag?.id === e.pointerId) endDrag(true);
  });
  document.addEventListener("keydown", (e) => {
    if (dialog.open || e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey)) return;
    if (e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    }
    if (e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
    }
  });
  $("export").onclick = () => {
    const sheet = document.createElement("canvas");
    // A consistent print-sized sheet independent of the viewport and viewing zoom.
    sheet.width = sheet.height = 2400;
    const ctx = sheet.getContext("2d");
    background(ctx, 2400, 2400);
    const strokes = [...layers];
    if (active && active.until > 0)
      strokes.push({ ...active.stroke, runs: [0, active.data[active.until].turn] });
    if (drag && drag.runs.length > 1) strokes.push({ ...drag.stroke, runs: drag.runs.slice() });
    const v = camera(2400, 2400, strokes, false, 1);
    setWorld(ctx, v);
    for (const s of strokes) Spiro.paint(ctx, s, Spiro.sample(s));
    sheet.toBlob((blob) => {
      if (!blob) {
        announce("PNG export failed.");
        return;
      }
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.download =
        "spirograph-" +
        (preset === null ? "drawing" : presets[preset].name.toLowerCase().replaceAll(" ", "-")) +
        ".png";
      a.href = url;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      announce("Drawing exported as a PNG.");
    }, "image/png");
  };
  drawControls();
  updateSheet();
  resize();
  new ResizeObserver(resize).observe(board);
})();
