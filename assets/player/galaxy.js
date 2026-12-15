// Browse the project snapshots bundled in a multi-repository document.
// The overview is derived entirely from the embedded snapshots.
const catalogue = systems.map((s, id) => {
  const active = s.files.filter((f) => f.sizes.at(-1)[1] >= 0);
  return { id, title: s.title, count: active.length, groups: new Set(active.map((f) => f.group)).size };
});
function selectSystem(id) {
  if (id === systemId && !overview) return;
  window.location.hash = "system-" + id;
  window.location.reload();
}
let galaxyPage = 0,
  pageCount = 1;
function systemPage(w, h, total, page) {
  const maxCols = clamp(Math.floor(w / 155), 1, 4);
  const maxRows = clamp(Math.floor((h - 120) / 149), 1, 4);
  const size = maxCols * maxRows,
    pages = Math.ceil(total / size);
  const index = clamp(page, 0, pages - 1),
    offset = index * size;
  const length = Math.min(size, total - offset);
  const cols = clamp(
    Math.ceil(Math.sqrt((length * w) / h)),
    Math.ceil(length / maxRows),
    Math.min(length, maxCols),
  );
  const rows = Math.ceil(length / cols),
    cw = w / cols,
    ch = (h - 120) / rows;
  const items = Array.from({ length }, (_, i) => {
    const row = Math.floor(i / cols),
      n = Math.min(cols, length - row * cols);
    const x = w / 2 + ((i % cols) - (n - 1) / 2) * cw,
      y = 70 + (row + 0.5) * ch - 14;
    const r = Math.min(cw * 0.4, ch * 0.35, 230);
    return { id: offset + i, x, y, r };
  });
  return { index, pages, cw, ch, items };
}
function changePage(step) {
  galaxyPage = clamp(galaxyPage + step, 0, pageCount - 1);
  dirty = true;
}
function galaxy(c, w, h, time) {
  const targets = [],
    { index, pages, cw, ch, items } = systemPage(w, h, systems.length, galaxyPage);
  galaxyPage = index;
  pageCount = pages;
  c.fillStyle = "#07080b";
  c.fillRect(0, 0, w, h);
  for (const [a, b, r] of stars) dot(c, w * a, h * b, r * 0.85, "#ddd9ce79");
  for (const { id, x, y, r } of items) {
    const s = catalogue[id];
    const rng = random(hash(s.title));
    c.save();
    c.translate(x, y);
    c.rotate(-0.42 + rng() * 0.62);
    const petals = 2 + (s.id % 3);
    for (let i = 0; i < 1900; i++) {
      const d = r * rng(),
        a = petals * tau * rng();
      const t = (tau * (i % petals)) / petals + (d / r) * 4 + (rng() - 0.5) * 0.75 + time * 0.018;
      dot(
        c,
        d * Math.cos(t) + Math.sin(a) * r * 0.04,
        d * Math.sin(t) * 0.54 + rng() * r * 0.08,
        0.35 + rng() * 0.72,
        i % 3 ? "#dfdcd14d" : "#96c4e48a",
      );
    }
    for (let i = 0; i < s.groups; i++) {
      const t = i * 2.4 + 0.03 * time,
        d = r * (0.35 + (0.6 * i) / s.groups);
      dot(c, d * Math.cos(t), d * 0.54 * Math.sin(t), 2.5, i % 2 ? gold : white);
    }
    dot(c, 0, 0, Math.min(11, 2 + Math.log2(1 + s.count) * 0.7), white);
    c.restore();
    label(c, s.title, x, y + r * 0.75 + 13, 16, mono, white, "center", cw - 9);
    label(c, count(s.count, "file"), x, y + r * 0.75 + 33, 12, sans, muted, "center", cw - 9);
    targets.push({ system: s.id, x, y: y + 14, label: true, width: cw - 6, height: ch - 6 });
  }
  if (pages > 1) {
    label(c, index + 1 + " / " + pages + "   ·   Swipe or use ← →", w / 2, h - 22, 12, mono, muted, "center");
  }
  return targets;
}
function navigateGalaxy() {
  if (!systems.length) return;
  dismiss();
  leave();
  wheelGoal = null;
  pullBack = 0;
  overview = true;
  playing = false;
  ambient = false;
  $("tip").hidden = true;
  $("systems").hidden = false;
  $("logo").title = "Choose project";
  $("logo").setAttribute("aria-label", "plotline · Choose project");
  $("status").textContent = "Galaxy · " + count(systems.length, "project");
  document.title = "Galaxy · plotline";
  if (window.location?.hash?.startsWith("#system-")) window.location.replace("#galaxy");
  $("timeline").hidden = true;
  $("name").textContent = "Galaxy";
  $("ambient").setAttribute("aria-pressed", "false");
  for (const id of ["ambient", "chapters", "files", "video", "image", "reset", "transport", "gravity"])
    $(id).hidden = true;
  $("systems").textContent = "Choose project";
  wake();
  dirty = true;
}
function chooseProject() {
  openPanel("Projects");
  const search = node("input", "");
  search.type = "search";
  search.placeholder = "Find a project";
  search.setAttribute("aria-label", search.placeholder);
  $("info").append(search);
  search.oninput = () => {
    $("list").replaceChildren();
    for (const s of catalogue) {
      if (!s.title.toLowerCase().includes(search.value.toLowerCase())) continue;
      const button = node("button", s.title);
      button.append(node("small", count(s.count, "file")));
      button.onclick = () => selectSystem(s.id);
      $("list").append(button);
    }
    if (!$("list").children.length) $("list").append(node("p", "No matching projects."));
  };
  search.oninput();
  search.focus();
}
