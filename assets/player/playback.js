// Coordinate the film clock, ambient motion, and visible controls.
const canvas = $("stage"),
  ctx = canvas.getContext("2d"),
  panel = $("panel");
let clock = 0,
  playing = !calm.matches,
  last,
  hits = [],
  spoken = -1,
  dirty = true;
const stamp = (s) => Math.floor(s / 60) + ":" + pad(Math.floor(s % 60));
function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function resize() {
  const w = Math.max(1, canvas.clientWidth),
    h = Math.max(1, canvas.clientHeight);
  const d = Math.min(devicePixelRatio || 1, 3840 / Math.max(w, h), Math.sqrt((3840 * 2160) / (w * h)));
  canvas.width = canvas.clientWidth * d;
  canvas.height = canvas.clientHeight * d;
  dirty = true;
}
new ResizeObserver(resize).observe(canvas);
function sync() {
  const { beat, index } = position(clock);
  $("play").textContent = playing ? "Ⅱ" : "▶";
  $("play").setAttribute("aria-label", playing ? "Pause" : clock >= LENGTH ? "Replay" : "Play");
  $("scrub").value = String(clock);
  $("scrub").setAttribute("aria-valuetext", date(index, true));
  $("past").style.width = (100 * clock) / LENGTH + "%";
  if ($("duration").dataset.second !== String(Math.floor(clock))) {
    $("duration").dataset.second = String(Math.floor(clock));
    $("duration").replaceChildren(stamp(clock), node("span", " / " + stamp(LENGTH)));
  }
  if (ambient) {
    spoken = -1;
    $("status").textContent = "Latest commit. " + date(index, true);
  } else if (spoken !== beat.chapter) {
    spoken = beat.chapter;
    $("status").textContent = date(index) + ". " + moments[spoken].text;
  }
}
const controls = $("controls");
function dismiss() {
  if (!controls.open) return;
  controls.open = false;
  if (controls.contains(document.activeElement)) controls.querySelector("summary").focus();
  wake();
}
controls.addEventListener("toggle", wake);
document.addEventListener("pointerdown", (e) => {
  if (!controls.contains(e.target)) dismiss();
});
document.addEventListener("focusin", (e) => {
  if (!controls.contains(e.target)) dismiss();
});
$("actions").addEventListener("click", (e) => {
  if (e.target.closest("button") && !e.target.closest("#video")) dismiss();
});
let ambient = false,
  orbit = 0,
  elapsed = 0,
  idleTimer;
function wake() {
  const wasIdle = document.body.classList.contains("idle");
  document.body.classList.remove("idle");
  clearTimeout(idleTimer);
  if (ambient && !panel.open && !controls.open && !calm.matches)
    idleTimer = setTimeout(() => document.body.classList.add("idle"), 3500);
  return wasIdle;
}
for (const type of ["pointermove", "keydown", "focusin"]) document.addEventListener(type, wake);
document.addEventListener(
  "pointerdown",
  () => {
    if (wake()) $("tip").hidden = true;
  },
  true,
);
// The film runs once. After it finishes only the orbit clock advances.
// No polling: "latest" means the last commit embedded by the CLI.
function setAmbient(on) {
  leave();
  ambient = on;
  $("timeline").hidden = on;
  playing = false;
  if (on) {
    clock = LENGTH;
    orbit = LENGTH;
    elapsed = 0;
  }
  $("ambient").setAttribute("aria-pressed", String(on));
  $("tip").hidden = true;
  dirty = true;
  wake();
  sync();
}
$("ambient").onclick = () => setAmbient(!ambient);
panel.addEventListener("close", wake);
document.addEventListener("visibilitychange", () => {
  last = undefined;
});
function tick(now) {
  if (playing && !$("tip").hidden) $("tip").hidden = true;
  if (last !== undefined && !panel.open) {
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
    stepWheel(dt);
    if (landing && landing.progress < 1) {
      landing.progress = Math.min(1, landing.progress + dt / 0.85);
      dirty = true;
    }
    if (overview && !calm.matches) {
      elapsed += dt;
      dirty = true;
    }
    if (playing) {
      clock = Math.min(LENGTH, clock + dt);
      if (clock >= LENGTH && !calm.matches) setAmbient(true);
      else if (clock >= LENGTH) playing = false;
      dirty = true;
    } else if (ambient && !calm.matches) {
      orbit += dt * 0.65;
      elapsed += dt;
      dirty = true;
    }
  }
  last = now;
  if (dirty && canvas.clientWidth && canvas.clientHeight) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    hits = overview
      ? galaxy(ctx, w, h, elapsed)
      : draw(ctx, w, h, clock, {
          screen: true,
          view: camera,
          still: calm.matches,
          ambient,
          seconds: elapsed,
          orbit: ambient ? orbit : clock,
        });
    if (!ambient && !overview) sync();
    dirty = false;
  }
  requestAnimationFrame(tick);
}
function seek(to) {
  leave();
  if (ambient) setAmbient(false);
  clock = clamp(to, 0, LENGTH);
  playing = false;
  dirty = true;
  orbit = clock;
  $("tip").hidden = true;
}
calm.addEventListener("change", () => seek(clock));
$("name").textContent = film.title;
$("play").onclick = () => {
  leave();
  if (ambient) setAmbient(false);
  if (clock >= LENGTH) clock = 0;
  playing = !playing;
  wake();
  dirty = true;
  $("tip").hidden = true;
};
$("scrub").max = String(LENGTH);
$("scrub").oninput = (e) => seek(Number(e.target.value));
$("scrub").onpointerdown = () => seek(clock);
$("prev").onclick = () => seek(holds[Math.max(0, position(clock).beat.chapter - 1)].a);
$("next").onclick = () => seek(holds[position(clock).beat.chapter + 1]?.a ?? LENGTH);
for (const b of holds) {
  const mark = node("i", "");
  mark.style.left = (100 * b.a) / LENGTH + "%";
  $("rail").prepend(mark);
}
