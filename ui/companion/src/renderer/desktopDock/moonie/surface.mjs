// In the rest portrait, positive z points toward the viewer. Project after moving the rig in 3D. Keep texture
// coordinates attached to their panels.
export const CX = 867;
export const CY = 1010;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, f) => a + (b - a) * f;
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function curve(rows, t) {
  const step = clamp(t) * (rows.length - 1);
  const i = Math.min(rows.length - 2, Math.floor(step)), f = step - i;
  const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(rows.length - 1, i + 2)];
  return b.map((n, k) => n + .5 * f * ((c[k] - a[k]) + f *
    ((2 * a[k] - 5 * n + 4 * c[k] - d[k]) + f * (3 * (n - c[k]) + d[k] - a[k]))));
}

// Build the grids once: rest positions, texture coordinates and bone weights do not change between frames.
export function panel(name, cols, rows, point, material = 'photo') {
  const rest = [], faces = [];
  for (let y = 0; y <= rows; ++y) {
    for (let x = 0; x <= cols; ++x) {
      const u = x / cols, v = y / rows;
      const [px, py, z, s = px, t = py, shade = 1] = point(u, v);
      if (x && y) {
        const i = rest.length, a = i - cols - 2;
        faces.push(a, a + 1, i, a, i, i - 1);
      }
      rest.push({x:px, y:py, z, s, t, shade, u, v});
    }
  }
  return {name, material, rest, faces:new Uint16Array(faces), vertices:new Float32Array(rest.length * 6)};
}

export function camera(pose) {
  const {turn, nod, lean, roll, breath, squash} = pose;
  const cy = Math.cos(turn), sy = Math.sin(turn), cp = Math.cos(nod), sp = Math.sin(nod);
  const pivot=132*pose.invert, angle=roll+Math.PI*pose.invert;
  const cs = Math.cos(angle), sn = Math.sin(angle);
  const width = 1 + squash * .42 + breath * .55, height = 1 - squash + breath;
  const lift = pose.lift, shift = pose.shift;
  // Keep the bottom seam planted as the body turns or compresses for takeoff.
  return function project(x, y, z, out, i = 0, light = 1) {
    const w = smooth(1570, 1010, y);
    const px = (x - CX) * width;
    const py = (y - CY) * height;
    const rz = z * cy - px * sy;
    const rx = px * cy + z * sy + lean * w;
    const ry = py * cp + rz * sp + pivot;
    out[i] = CX + shift + rx * cs - ry * sn;
    out[i + 1] = CY - lift - pivot + (1 - height) * 600 + ry * cs + rx * sn;
    out[i + 2] = rz * cp - py * sp;
    out[i + 5] = light * (1 - .14 * turn * (x - CX) / 600 - .11 * nod);
  };
}
