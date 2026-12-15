// Rotate and project world coordinates into the visible canvas.
let screenArea;
// Unit quaternion in camera space. Incremental rotations about screen axes
// allow tumbling through either pole without a singularity or angle limits.
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const MAX_ZOOM = 3.8,
  MAX_LANDING_ZOOM = 1.38;
function homeView() {
  return { q: [1, 0, 0, 0], matrix: identity, zoom: 1, panX: 0, panY: 0 };
}

let camera = homeView();
function turn(view, dx, dy, roll = 0) {
  const angle = Math.hypot(dx, dy, roll);
  if (!angle) return;
  const k = Math.sin(angle / 2) / angle;
  const a = Math.cos(angle / 2),
    b = -dy * k,
    c = dx * k,
    d = roll * k;
  const [s, i, j, l] = view.q;
  const q = [
    a * s - b * i - c * j - d * l,
    a * i + b * s + c * l - d * j,
    a * j - b * l + c * s + d * i,
    a * l + b * j - c * i + d * s,
  ];
  const norm = Math.hypot(...q);
  const [w, x, y, z] = (view.q = q.map((v) => v / norm));
  view.matrix = [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
}

function rotate(m, x, y, z) {
  return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
}

// At 1× there is no displacement. Above it, keep a planet in sight even
// after a rotation, resize, or seek to a date with fewer active folders.
function boundPan(view) {
  const limit = (view.zoom - 1) / 2;
  view.panX = limit ? clamp(view.panX, -limit, limit) : 0;
  view.panY = limit ? clamp(view.panY, -limit, limit) : 0;
}

function keepInSight(places, area, view, fit) {
  boundPan(view);
  if (!places.length || view.zoom === 1) return;
  const { w, h } = area,
    cx = area.x + w / 2,
    cy = area.y + h / 2,
    k = view.zoom * fit;
  let nearest = Infinity,
    dx = 0,
    dy = 0;
  for (const p of places) {
    const x = (p.x - cx) * k + view.panX * w,
      y = (p.y - cy) * k + view.panY * h;
    const margin = Math.min(w * 0.1, h * 0.1, p.r * k * 0.55);
    const sx = clamp(x, -w / 2 + margin, w / 2 - margin) - x;
    const sy = clamp(y, -h / 2 + margin, h / 2 - margin) - y;
    const d = sx * sx + sy * sy;
    if (!d) return;
    if (d < nearest) {
      nearest = d;
      dx = sx;
      dy = sy;
    }
  }
  view.panX += dx / w;
  view.panY += dy / h;
  boundPan(view);
}

function project(places, area, view, seconds = null) {
  const cx = area.x + area.w / 2,
    cy = area.y + area.h / 2;
  const scale = Math.min(area.w, area.h),
    distance = Math.max(area.w, area.h) * 1.52;
  // Unproject each starting slot onto its own depth plane, preserving
  // the opening composition. Rotate those coordinates around one origin.
  for (const p of places) {
    const depth = worldOrder.length === 1 ? 0 : scale * 0.29 * Math.cos(p.g.id * 2.4 + 0.54);
    const initial = 1 - depth / distance;
    p.center = [(p.x - cx) * initial, (p.y - cy) * initial, depth];
    p.worldRadius = p.r * initial;
    p.slot = { x: p.x, y: p.y, room: p.room };
    const [x, y, z] = rotate(view.matrix, ...p.center);
    const factor = 1 / (1 - z / distance);
    p.z = z;
    p.matrix = view.matrix;
    p.x = cx + x * factor;
    p.y = cy + y * factor;
    p.r *= initial * factor;
    p.room *= initial * factor;
  }
  // At normal zoom keep the whole constellation in the viewing window.
  // Use one scale for all points to preserve depth and relative distances.
  let fit = 1;
  for (const p of places) {
    fit = Math.min(
      fit,
      area.w / (2 * (Math.abs(p.x - cx) + p.room)),
      area.h / (2 * (Math.abs(p.y - cy) + p.room * 0.8)),
    );
  }
  keepInSight(places, area, view, fit);
  for (const p of places) {
    const k = fit * view.zoom;
    p.x = cx + (p.x - cx) * k + view.panX * area.w;
    p.y = cy + (p.y - cy) * k + view.panY * area.h;
    p.r *= k;
    p.room *= k;
    p.caption = p.y + p.room * 0.84 + 12;
  }
  const ship = seconds === null || !places.length ? null : flight(places, seconds, area);
  places.sort((a, b) => a.z - b.z);
  if (!ship) return null;
  const [x, y, z] = rotate(view.matrix, ...ship);
  const magnification = (fit * view.zoom) / (1 - z / distance);
  return {
    x: cx + x * magnification + view.panX * area.w,
    y: cy + y * magnification + view.panY * area.h,
    z,
    scale: magnification,
  };
}
