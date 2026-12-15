// Handle picking, dragging, pinch and wheel zoom, and keyboard shortcuts.
function hitAt(targets, x, y) {
  for (let i = targets.length - 1; i >= 0; i--) {
    const h = targets[i];
    if (
      h.label
        ? Math.abs(x - h.x) < h.width / 2 && Math.abs(y - h.y) < h.height / 2
        : Math.hypot(x - h.x, y - h.y) < h.r + (h.t ? 3 : 0)
    )
      return h;
  }
}

const pointers = new Map();
let moved = false;
function changedView() {
  dirty = true;
  $("tip").hidden = true;
  $("reset").hidden = false;
  wake();
}

let wheelGoal = null,
  lastWheel = -Infinity,
  pullBack = 0;
function resetView() {
  wheelGoal = null;
  leave();
  camera = homeView();
  changedView();
  $("reset").hidden = true;
}
$("reset").onclick = resetView;
const activeView = () => landing?.view ?? camera;
function zoomBy(factor, x, y, dx = 0, dy = 0) {
  const a = landing ? landing.area : screenArea;
  if (overview || !a || !Number.isFinite(factor) || factor <= 0) return;
  const view = activeView();
  const zoom = clamp(view.zoom * factor, 1, landing ? MAX_LANDING_ZOOM : MAX_ZOOM),
    ratio = zoom / view.zoom;
  // Invert the previous transform at the pointer, then place that exact
  // point at the new pinch midpoint. All inputs use canvas CSS pixels.
  const ax = (x - a.x) / a.w - 0.5,
    ay = (y - a.y) / a.h - 0.5;
  view.panX = ratio * view.panX + (1 - ratio) * ax + dx / a.w;
  view.panY = ratio * view.panY + (1 - ratio) * ay + dy / a.h;
  view.zoom = zoom;
  boundPan(view);
  changedView();
}

function stepWheel(dt) {
  if (!wheelGoal) return;
  const { x, y, zoom } = wheelGoal,
    current = activeView().zoom;
  const done = Math.abs(zoom - current) < 0.002 || calm.matches;
  const next = done ? zoom : current + (zoom - current) * (1 - Math.exp(-dt * 24));
  zoomBy(next / current, x, y);
  if (done) wheelGoal = null;
}

let pointerAim;
function point(e) {
  const box = canvas.getBoundingClientRect();
  if (
    Number.isFinite(e.clientX) &&
    Number.isFinite(e.clientY) &&
    (e.clientX || e.clientY || !pointerAim || e.type === "wheel")
  ) {
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }
  return pointerAim ?? { x: box.width / 2, y: box.height / 2 };
}

canvas.addEventListener(
  "wheel",
  (e) => {
    if (!screenArea && !overview) return;
    e.preventDefault();
    if (!e.deltaY) return;
    const { x, y } = point(e);
    const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    const delta = e.deltaY * units * (e.ctrlKey ? 5 : 1);
    const fresh = e.timeStamp - lastWheel > 300;
    lastWheel = e.timeStamp;
    if (overview) {
      if (fresh) pullBack = 0;
      const h = hitAt(hits, x, y);
      if (h && delta < 0 && (pullBack -= delta) > 100) selectSystem(h.system);
      return;
    }
    const view = activeView();
    // Stop at the whole system. Trackpad momentum must never leave a project.
    if (delta > 0 && view.zoom === 1 && !wheelGoal) {
      if (landing) leave();
      return;
    }
    const target = wheelGoal?.zoom ?? view.zoom;
    const sameDirection = (target - view.zoom) * delta <= 0;
    const base = sameDirection ? target : view.zoom;
    const zoom = clamp(
      base * Math.exp(clamp(-delta * 0.0018, -0.42, 0.42)),
      1,
      landing ? MAX_LANDING_ZOOM : MAX_ZOOM,
    );
    wheelGoal = { x, y, zoom };
    if (calm.matches) stepWheel(0);
  },
  { passive: false },
);
let pinch = 1,
  center = null;
canvas.addEventListener("gesturestart", (e) => {
  e.preventDefault();
  wheelGoal = null;
  pinch = 1;
  center = point(e);
});
canvas.addEventListener("gesturechange", (e) => {
  e.preventDefault();
  const next = point(e);
  if (pointers.size < 2 && center && e.scale > 0) {
    zoomBy(e.scale / pinch, center.x, center.y, next.x - center.x, next.y - center.y);
  }
  center = next;
  pinch = e.scale;
});
canvas.addEventListener("gestureend", () => {
  center = null;
});
canvas.onpointerdown = (e) => {
  wheelGoal = null;
  if (e.button !== 0 && e.button !== 1) return;
  moved = pointers.size > 0;
  pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY, pan: e.shiftKey || e.button === 1 });
  canvas.setPointerCapture(e.pointerId);
  $("tip").hidden = true;
  canvas.style.cursor = "grabbing";
};
function release(e) {
  pointers.delete(e.pointerId);
  if (!pointers.size) canvas.style.cursor = "grab";
}

canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
canvas.onclick = (e) => {
  if (moved) return;
  const h = hitAt(hits, e.offsetX, e.offsetY);
  if (overview) {
    if (h?.system !== undefined) selectSystem(h.system);
    return;
  }
  if (landing) {
    if (landing.progress < 1) return;
    if (h?.t) explore(h.t.group, h.t);
    else if (h?.folder) land(landing.id, (landing.path ? landing.path + "/" : "") + h.folder);
    else if (h)
      explore(
        landing.id,
        null,
        h.items ??
          folderParts(stateAt(position(clock).index).worlds[landing.id], landing.path).flatMap((a) => a[1]),
      );
    else leave();
    return;
  }
  if (h?.t) explore(h.t.group, h.t);
  else if (h) land(h.g.id);
};
canvas.onpointermove = (e) => {
  if (e.pointerType === "mouse") pointerAim = { x: e.offsetX, y: e.offsetY };
  const prev = pointers.get(e.pointerId);
  if (overview) {
    canvas.style.cursor = hitAt(hits, e.offsetX, e.offsetY) ? "pointer" : "default";
    if (prev && !moved && Math.abs(e.offsetX - prev.x) > 45) {
      moved = true;
      changePage(e.offsetX < prev.x ? 1 : -1);
    }
    return;
  }
  if (prev && screenArea) {
    const x = e.offsetX,
      y = e.offsetY,
      dx = x - prev.x,
      dy = y - prev.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    const other = [...pointers.values()].find((p) => p !== prev);
    if (other) {
      const before = Math.hypot(prev.x - other.x, prev.y - other.y),
        after = Math.hypot(x - other.x, y - other.y);
      if (before > 3 && after > 3)
        zoomBy(after / before, (prev.x + other.x) / 2, (prev.y + other.y) / 2, dx / 2, dy / 2);
    } else if (prev.pan) {
      zoomBy(1, x, y, dx, dy);
    } else {
      const speed = Math.PI / Math.max(240, Math.min(screenArea.w, screenArea.h));
      turn(camera, dx * speed, dy * speed);
    }
    prev.x = x;
    prev.y = y;
    changedView();
    return;
  }
  if (e.pointerType !== "mouse" || playing) return;
  const h = hitAt(hits, e.offsetX, e.offsetY),
    tip = $("tip");
  canvas.style.cursor = h ? "pointer" : "grab";
  tip.hidden = !h;
  if (!h) return;
  tip.textContent =
    h.folder ||
    (h.t ? h.t.path + " · " + count(h.t.size, "line") : h.g.name + " · " + count(h.g.lines, "line"));
  tip.style.left = clamp(e.offsetX + 15, 4, canvas.clientWidth - tip.offsetWidth - 5) + "px";
  tip.style.top = clamp(e.offsetY + 16, 0, canvas.clientHeight - tip.offsetHeight - 4) + "px";
};
canvas.onpointerleave = () => {
  $("tip").hidden = true;
};
// Yaw, pitch and roll for each key.
const turnKeys = {
  j: [-0.12, 0],
  l: [0.12, 0],
  i: [0, -0.12],
  k: [0, 0.12],
  q: [0, 0, -0.12],
  e: [0, 0, 0.12],
};
document.onkeydown = (e) => {
  if (panel.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === "escape") {
    if (controls.open) dismiss();
    else leave();
  }
  if (overview) {
    if (key === "arrowleft" || key === "arrowright") {
      e.preventDefault();
      changePage(key === "arrowleft" ? -1 : 1);
    }
    return;
  }
  const turnBy = turnKeys[key];
  if (turnBy) {
    turn(camera, ...turnBy);
    changedView();
  } else if (key === "r") resetView();
  else if (key === "a" && !e.repeat) $("ambient").click();
  else if (["+", "=", "-"].includes(key) && screenArea) {
    wheelGoal = null;
    const a = landing?.area ?? screenArea;
    zoomBy(key === "-" ? 0.88 : 1.14, a.x + a.w / 2, a.y + a.h / 2);
  } else if (key === " " && !["BUTTON", "SUMMARY"].includes(e.target.tagName)) {
    e.preventDefault();
    $("play").click();
  } else if (key === "arrowleft" || key === "arrowright") {
    e.preventDefault();
    const forward = key === "arrowright";
    if (e.shiftKey) $(forward ? "next" : "prev").click();
    else seek(clock + (forward ? 1 : -1));
  } else if (key === "home" || key === "end") {
    e.preventDefault();
    seek(key === "home" ? 0 : LENGTH);
  }
};
