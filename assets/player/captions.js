// Place folder labels without covering planets or other labels.
function captions(c, places, area, u, mobile, hits, spot, minimal = false) {
  const occupied = [];
  for (let i = places.length - 1; i >= 0; i--) {
    const p = places[i],
      { x, y, g, cell } = p;
    const text = g.path === "" ? "root" : g.path === "*" ? "other" : g.name;
    const size = Math.max(13, u * 16);
    c.font = size + "px " + mono;
    const width = Math.min(cell - 4, Math.max(mobile ? 68 : 165 * u, c.measureText(text).width + 10));
    const anchor = clamp(x, area.x + width / 2, area.x + area.w - width / 2);
    const detail = !g.live.length
      ? "0 files"
      : mobile
        ? count(g.live.length, "file")
        : count(g.live.length, "file") + "  ·  " + count(g.lines, "line");
    const height = 35 * u;
    if (x < area.x - p.r || x > area.x + area.w + p.r || y < area.y - p.r || y > area.y + area.h + p.r)
      continue;
    const choices = [
      [anchor, p.caption],
      [anchor, y + p.r + size + 4],
      [anchor, y - p.room * 0.85 - 21 * u],
      [anchor, y - p.r - 25 * u],
    ];
    for (const direction of [1, -1]) {
      const side = x + direction * (p.r + width / 2 + 11);
      for (const step of [0, 1, -1]) choices.push([side, y - 6 * u + step * height]);
    }
    for (const [left, cy] of choices) {
      const top = cy - size,
        bottom = cy + 23 * u;
      if (
        top < area.y - 5 ||
        bottom > area.y + area.h + 7 ||
        left - width / 2 < area.x - 1 ||
        left + width / 2 > area.x + area.w + 1
      )
        continue;
      if (
        occupied.some((b) => Math.abs(left - b.x) < (width + b.width) / 2 && Math.abs(cy - b.y) < height + 4)
      )
        continue;
      if (
        places.some(
          (q) =>
            Math.hypot(q.x - clamp(q.x, left - width / 2, left + width / 2), q.y - clamp(q.y, top, bottom)) <
            q.r + 2,
        )
      )
        continue;
      if (Math.abs(left - x) > width / 2) {
        const edge = left - (Math.sign(left - x) * width) / 2,
          lineY = cy + 3;
        const d = Math.hypot(edge - x, lineY - y);
        c.beginPath();
        c.moveTo(x + (p.r * (edge - x)) / d, y + (p.r * (lineY - y)) / d);
        c.lineTo(edge, lineY);
        c.lineWidth = 0.7;
        c.strokeStyle = "#aaa89d";
        c.stroke();
      }
      c.save();
      c.globalAlpha = p.intro;
      c.shadowColor = "#030406";
      c.shadowBlur = 5;
      label(c, text, left, cy, size, mono, spot === g.id ? gold : white, "center", width);
      if (!minimal) label(c, detail, left, cy + 19 * u, Math.max(11, u * 12), sans, muted, "center", width);
      c.restore();
      occupied.push({ x: left, y: cy, width });
      hits.push({ g, x: left, y: cy + 4 * u, label: true, width, height });
      break;
    }
  }
}
