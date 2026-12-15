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

// A planet of its own for the folder panel. Drag it to bring a moon to the front and pick it.
function folderPreview(group, state) {
  const width = 600,
    height = 260,
    density = 1.5;
  const preview = node("canvas", ""),
    c = preview.getContext("2d");
  preview.width = width * density;
  preview.height = height * density;
  preview.className = "preview";
  preview.tabIndex = 0;
  preview.setAttribute("aria-label", "Drag horizontally or use arrow keys to rotate. File list below.");
  c.scale(density, density);

  let rotation = ambient ? orbit : clock,
    targets = [],
    drag = null,
    dragged = false;
  function render() {
    targets = [];
    c.clearRect(0, 0, width, height);
    const place = { g: state.worlds[group], x: width / 2, y: 109, r: 91, room: 134 };
    paintWorld(c, place, { clock, u: 1, hits: targets, orbit: rotation, ambient: true });
    label(c, folderName(place.g), place.x, 225, 16, mono, white, "center", width - 5);
    label(c, folderSize(place.g), place.x, 244, 12, sans, muted, "center", width - 4);
  }
  preview.onkeydown = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    rotation += e.key === "ArrowRight" ? 3 : -3;
    render();
  };
  preview.onpointerdown = (e) => {
    dragged = false;
    drag = { x: e.clientX, start: rotation };
    preview.setPointerCapture(e.pointerId);
  };
  preview.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 3) dragged = true;
    if (!dragged) return;
    rotation = drag.start - (dx * 90) / preview.clientWidth;
    render();
  };
  preview.onpointerup = preview.onpointercancel = () => {
    drag = null;
  };
  preview.onclick = (e) => {
    if (dragged) return;
    const box = preview.getBoundingClientRect();
    const x = ((e.clientX - box.left) * width) / box.width,
      y = ((e.clientY - box.top) * height) / box.height;
    const target = hitAt(targets, x, y);
    if (target?.t) explore(group, target.t);
  };
  render();
  return preview;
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
    info.append(folderPreview(group, state), node("small", "Drag to rotate · Select a moon for details"));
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
        link.className = "folder";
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
