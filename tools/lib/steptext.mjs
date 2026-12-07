// Reads the 3D points of a STEP file as text, grouped by product (solid), without building any geometry.
// Used to find where each bracelet part sits in the big assembly file, which is too large to mesh.
import fs from 'fs';
import readline from 'readline';

export async function pointsByProduct(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'latin1', highWaterMark: 1 << 22 }), crlfDelay: Infinity });
  const prods = []; let cur = null, buf = '';
  const reP = /^#(\d+) = CARTESIAN_POINT\('[^']*',\(([^)]*)\)\)/, reN = /^#(\d+) = PRODUCT\('([^']*)'/;
  for await (const line of rl) {
    buf = buf ? buf + line.trim() : line;
    if (!buf.endsWith(';')) { if (buf.length > 4000 && !buf.startsWith('#')) buf = ''; continue; }
    const s = buf; buf = '';
    if (s.charCodeAt(0) !== 35) continue;
    const eq = s.indexOf('= ');
    if (s.startsWith('CARTESIAN_POINT', eq + 2)) {
      const m = reP.exec(s); if (!m || !cur) continue;
      const v = m[2].split(','); if (v.length === 3) cur.pts.push(+v[0], +v[1], +v[2]);
    } else if (s.startsWith('PRODUCT(', eq + 2)) {
      const m = reN.exec(s); cur = { name: m ? m[2] : '', pts: [] }; prods.push(cur);
    }
  }
  return prods.filter((p) => p.pts.length);
}

// Best rigid motion (rotation R, translation t) taking point list a onto b; both hold the same points in the same order.
export function rigidFit(a, b) {
  const n = a.length / 3, ca = [0, 0, 0], cb = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { ca[k] += a[i * 3 + k] / n; cb[k] += b[i * 3 + k] / n; }
  const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) H[r][c] += (b[i * 3 + r] - cb[r]) * (a[i * 3 + c] - ca[c]);
  // polar decomposition of H by Newton iteration gives the rotation
  let R = H.map((r) => r.map((v) => v));
  const s0 = Math.cbrt(Math.abs(det(R))) || 1; R = R.map((r) => r.map((v) => v / s0));
  for (let it = 0; it < 60; it++) { const I = invT(R); R = R.map((r, i) => r.map((v, j) => 0.5 * (v + I[i][j]))); }
  const t = [0, 1, 2].map((r) => cb[r] - (R[r][0] * ca[0] + R[r][1] * ca[1] + R[r][2] * ca[2]));
  let err = 0;
  for (let i = 0; i < n; i++) { let e = 0; for (let r = 0; r < 3; r++) { const d = R[r][0] * a[i * 3] + R[r][1] * a[i * 3 + 1] + R[r][2] * a[i * 3 + 2] + t[r] - b[i * 3 + r]; e += d * d; } err = Math.max(err, Math.sqrt(e)); }
  return { R, t, err, det: det(R) };
}
function det(m) { return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]); }
function invT(m) { // inverse transpose
  const d = det(m) || 1e-30, c = (a, b, cc, dd) => (m[a][b] * m[cc][dd] - m[a][dd] * m[cc][b]) / d;
  return [[c(1, 1, 2, 2), -c(1, 0, 2, 2), c(1, 0, 2, 1)], [-c(0, 1, 2, 2), c(0, 0, 2, 2), -c(0, 0, 2, 1)], [c(0, 1, 1, 2), -c(0, 0, 1, 2), c(0, 0, 1, 1)]];
}
