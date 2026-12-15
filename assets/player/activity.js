// Draw opt-in editor activity, deletion fragments, releases, and GitHub events.
let presence = [];
function crewUpdate(people) {
  const old = [...presence];
  presence = people.map(({ name, group }) => {
    const index = old.findIndex((p) => p.name === name);
    const prior = index >= 0 ? old.splice(index, 1)[0] : null;
    if (prior?.group === group) return prior;
    return { name, group, from: prior?.group, at: elapsed };
  });
}

function paintPresence(c, places, u) {
  for (const [i, person] of presence.entries()) {
    const target = places.find((p) => p.g.path === person.group);
    if (!target) continue;
    const source = places.find((p) => p.g.path === person.from) ?? target;
    const f = calm.matches ? 1 : smooth((elapsed - person.at) / 3.6);
    const a = ((hash(person.name) % 360) * Math.PI) / 180 + i * 2.4 + (calm.matches ? 0 : elapsed * 0.16);
    const radius = (source.room * (1 - f) + target.room * f) * 0.97;
    const x = source.x + (target.x - source.x) * f + radius * Math.cos(a);
    const y =
      source.y + (target.y - source.y) * f + radius * 0.75 * Math.sin(a) - Math.sin(f * Math.PI) * 42 * u;
    const tint = ["#aae1d1", "#ffca95", "#bacaff", "#ffb7ba"][hash(person.name) % 4];
    c.save();
    c.translate(x, y);
    c.scale(u, u);
    c.save();
    c.rotate(a + Math.PI / 2);
    c.fillStyle = tint;
    c.beginPath();
    c.moveTo(10, 0);
    c.lineTo(-7, 6);
    c.lineTo(-4, 0);
    c.lineTo(-7, -6);
    c.closePath();
    c.fill();
    dot(c, 0, 0, 2, "#2c3545");
    c.restore();
    c.shadowColor = "#000";
    c.shadowBlur = 5;
    label(c, person.name, 0, -12, 12, mono, tint, "center", Math.max(65, target.cell / u - 8));
    c.restore();
  }
}

const deletions = [];
for (const f of files)
  for (const [commit, size] of f.sizes)
    if (size < 0) {
      const next = f.moves.find((m) => m.commit > commit);
      deletions.push({ at: eventTimes[commit], group: next?.source ?? f.group, seed: f.seed });
    }
deletions.sort((a, b) => a.at - b.at);
// Fragments that leave a planet when its files are deleted.
function paintDeletions(c, places, clock, u) {
  const end = upper(deletions, clock, (d) => d.at);
  for (let i = end - 1; i >= 0 && i >= end - 60; i--) {
    const { at, group, seed } = deletions[i],
      age = (clock - at) / 1.3;
    if (age >= 1) break;
    const p = places.find((q) => q.g.id === group);
    if (!p) continue;
    const angle = tau * seed;
    const x = p.x + p.room * 0.85 * Math.cos(angle),
      y = p.y + p.room * 0.55 * Math.sin(angle);
    c.save();
    c.globalAlpha = 1 - age;
    for (let j = 0; j < 6; j++) {
      const a = angle + j * 2.4,
        distance = age * u * (10 + 4 * j);
      dot(c, x + distance * Math.cos(a), y + distance * Math.sin(a), u * 1.6 * (1 - age), "#e2c7ac");
    }
    c.restore();
  }
}

// A wave that crosses the sky on a major release.
function paintRelease(c, w, h, clock, beat, u) {
  if (!beat.hold || !/^Version \d+\.0 is out\.$/.test(moments[beat.chapter].text)) return;
  const t = clamp((clock - beat.a) / 2);
  c.save();
  c.globalAlpha = 0.5 * (1 - t);
  c.strokeStyle = gold;
  c.lineWidth = 1.4 * u;
  c.beginPath();
  c.arc(w / 2, h / 2, t * Math.hypot(w, h) * 0.6, 0, tau);
  c.stroke();
  c.restore();
}

function station(c, w, h, u, index, ambient, still, clock) {
  const time = commits[index] * 1000;
  const pulls = film.github.pulls.filter((p) => Date.parse(p.createdAt) <= time || ambient);
  const open = pulls.filter((p) => !p.closedAt || (!ambient && Date.parse(p.closedAt) > time));
  const age = (p) =>
    clock -
    instant(
      Math.min(
        lastIndex,
        upper(commits, Date.parse(p.mergedAt) / 1000 - 0.001, (v) => v),
      ),
    );
  const merge =
    !ambient &&
    pulls.find((p) => p.mergedAt && Date.parse(p.mergedAt) <= time && age(p) >= 0 && age(p) < 1.6);
  const failed = index === lastIndex && film.github.runs.some((r) => r.conclusion === "failure");
  if (!open.length && !failed && !merge) return;
  c.save();
  c.translate(w * 0.5, h * 0.5);
  c.scale(u, u);
  if (open.length || merge) {
    c.fillStyle = "#b6bec5";
    c.fillRect(-4, -10, 8, 20);
    for (const sign of [-1, 1]) {
      c.fillStyle = "#7996b4";
      for (let j = 0; j < 4; j++) c.fillRect(sign * (7 + j * 5) - (sign < 0 ? 4 : 0), -6, 4, 12);
    }
    if (merge) dot(c, 0, -10 - (still ? 0 : 35 * (1 - clamp(age(merge) / 1.6))), 4, gold);
  }
  label(
    c,
    failed ? "CI failure" : merge && !ambient ? "Merged #" + merge.number : count(open.length, "open PR"),
    0,
    26,
    12,
    mono,
    failed ? "#ff9b88" : white,
    "center",
  );
  c.restore();
}
