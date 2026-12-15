// Build accessible chapter and file lists using text nodes for repository data.
function openPanel(title) {
  if (!ambient && !landing) seek(clock);
  else {
    clearTimeout(idleTimer);
    $("tip").hidden = true;
  }
  $("heading").textContent = title;
  $("info").replaceChildren();
  $("list").replaceChildren();
  dismiss();
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
}
$("close").onclick = () => panel.close();
$("chapters").onclick = () => {
  openPanel("Chapters");
  moments.forEach((m, i) => {
    const button = node("button", "");
    button.append(node("small", pad(i + 1) + "   /   " + date(m.commit)), m.text);
    if (i === position(clock).beat.chapter) button.setAttribute("aria-current", "true");
    button.onclick = () => {
      seek(holds[i].a + (i ? 0.62 : 0));
      panel.close();
    };
    $("list").append(button);
  });
  $("list").querySelector("[aria-current]").focus();
};
function details(t, index) {
  const box = node("details", "");
  const label = node("summary", t.path);
  label.prepend(node("small", t.size < 0 ? "Deleted · " + date(t.change, true) : count(t.size, "line")));
  box.append(
    label,
    node(
      "p",
      "Added " +
        date(t.f.sizes[0][0], true) +
        " · " +
        count(t.n, "change") +
        " · Last change " +
        date(t.change, true),
    ),
  );
  for (const m of t.f.moves)
    if (m.commit <= index) box.append(node("p", date(m.commit, true) + " · " + m.from + " → " + m.to));
  return box;
}
function explore(group = null, item = null, subset = null) {
  const { index } = position(clock),
    state = stateAt(index);
  openPanel(group === null ? "Files" : groups[group].name);
  const info = $("info"),
    list = $("list");
  if (group !== null) {
    const back = node("button", "← All files");
    back.onclick = () => explore();
    info.append(back);
    const preview = node("canvas", "");
    preview.width = 900;
    preview.height = 390;
    preview.style.width = "100%";
    const pc = preview.getContext("2d");
    pc.scale(1.5, 1.5);
    const world = state.worlds[group];
    const moons = [];
    let rotation = ambient ? orbit : clock,
      drag,
      moved = false;
    const renderPreview = () => {
      pc.clearRect(0, 0, 600, 260);
      moons.length = 0;
      paintWorld(
        pc,
        { g: world, x: 300, y: 109, r: 91, room: 134, caption: 225, cell: 600 },
        clock,
        1,
        moons,
        false,
        false,
        false,
        rotation,
        true,
      );
    };
    renderPreview();
    preview.style.cssText = "width:100%;touch-action:pan-y;cursor:grab";
    preview.tabIndex = 0;
    preview.setAttribute("aria-label", "Drag horizontally or use arrow keys to rotate. File list below.");
    preview.onkeydown = (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        rotation += e.key === "ArrowRight" ? 3 : -3;
        renderPreview();
      }
    };
    preview.onpointerdown = (e) => {
      moved = false;
      drag = { x: e.clientX, start: rotation };
      preview.setPointerCapture(e.pointerId);
    };
    preview.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 3) moved = true;
      if (moved) {
        rotation = drag.start - (dx * 90) / preview.clientWidth;
        renderPreview();
      }
    };
    preview.onpointerup = preview.onpointercancel = () => {
      drag = null;
    };
    preview.onclick = (e) => {
      if (moved) return;
      const r = preview.getBoundingClientRect();
      const match = hitAt(
        moons,
        ((e.clientX - r.left) * 600) / r.width,
        ((e.clientY - r.top) * 260) / r.height,
      );
      if (match?.t) explore(group, match.t);
    };
    info.append(preview, node("small", "Drag to rotate · Select a moon for details"));
  }
  const records = subset ?? state.entries.filter((t) => group === null || group === t.group);
  const search = node("input", "");
  search.type = "search";
  search.placeholder = "Search files and past names";
  search.setAttribute("aria-label", search.placeholder);
  info.append(
    node(
      "p",
      date(index, true) +
        " · " +
        count(records.filter((t) => t.size >= 0).length, "active file") +
        " · " +
        count(records.filter((t) => t.size < 0).length, "deleted file"),
    ),
    search,
  );
  if (group === null) {
    info.append(
      node(
        "p",
        "Larger planets and moons mean more lines. Amber marks recent changes. Select a folder to inspect its moons, or search below.",
      ),
    );
    for (const g of state.worlds)
      if (g.live.length || g.lost.length) {
        const link = node("button", g.name + " (" + g.live.length + ")");
        link.style.cssText = "margin-right:18px;white-space:normal;color:var(--gold)";
        link.onclick = () => explore(g.id);
        info.append(link);
      }
  }
  records.sort(
    (a, b) =>
      Number(b === item) - Number(a === item) || Number(a.size < 0) - Number(b.size < 0) || b.size - a.size,
  );
  function filter() {
    const term = search.value.toLowerCase();
    const found = records.filter(
      (t) =>
        t.path.toLowerCase().includes(term) ||
        t.f.moves.some((m) => m.commit <= index && m.from.toLowerCase().includes(term)),
    );
    list.replaceChildren();
    if (!found.length) list.append(node("p", "No matching files."));
    let offset = 0;
    function more() {
      const page = found.slice(offset, offset + 80);
      for (const t of page) {
        const box = details(t, index);
        box.open = t === item;
        list.append(box);
      }
      offset += page.length;
      if (offset < found.length) {
        const next = node("button", "Show more files");
        next.onclick = () => {
          next.remove();
          more();
        };
        list.append(next);
      }
    }
    more();
  }
  search.oninput = filter;
  filter();
  if (item) list.querySelector("summary")?.focus();
}
$("files").onclick = () => explore();
