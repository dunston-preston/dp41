// Reads a STEP file and returns its solids as triangle meshes with one record per CAD face.
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let occtP = null;
const occt = () => (occtP = occtP || require('occt-import-js')());

export async function readStep(file, lin = 0.004, ang = 0.12) {
  const o = await occt();
  const res = o.ReadStepFile(fs.readFileSync(file), { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: lin, angularDeflection: ang });
  if (!res.success) throw new Error('Could not read ' + file);
  return res.meshes.map((m) => {
    const pos = Float32Array.from(m.attributes.position.array), idx = Uint32Array.from(m.index.array);
    const nor = m.attributes.normal ? Float32Array.from(m.attributes.normal.array) : computeNormals(pos, idx);
    const faces = m.brep_faces.map((b) => faceStats(pos, nor, idx, b.first, b.last));
    return { pos, nor, idx, faces, bb: bbox(pos) };
  });
}

export function bbox(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  return { mn, mx, c: [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2), size: [0, 1, 2].map((k) => mx[k] - mn[k]) };
}

function computeNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

// first/last are triangle numbers (inclusive) of one CAD face
function faceStats(pos, nor, idx, first, last) {
  let area = 0; const c = [0, 0, 0], n = [0, 0, 0], mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  let rmin = Infinity, rmax = 0;
  for (let t = first; t <= last; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, cc = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[cc] - pos[a], vy = pos[cc + 1] - pos[a + 1], vz = pos[cc + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, A = Math.hypot(x, y, z) / 2;
    area += A;
    for (let k = 0; k < 3; k++) c[k] += A * (pos[a + k] + pos[b + k] + pos[cc + k]) / 3;
    // vertex normals (true surface normals) weighted by triangle area
    for (const v of [a, b, cc]) { n[0] += A * nor[v]; n[1] += A * nor[v + 1]; n[2] += A * nor[v + 2];
      for (let k = 0; k < 3; k++) { if (pos[v + k] < mn[k]) mn[k] = pos[v + k]; if (pos[v + k] > mx[k]) mx[k] = pos[v + k]; }
      const r = Math.hypot(pos[v], pos[v + 1]); if (r < rmin) rmin = r; if (r > rmax) rmax = r; }
  }
  const A = area || 1e-12, nl = Math.hypot(n[0], n[1], n[2]) || 1e-12;
  return { first, last, area, c: c.map((v) => v / A), n: n.map((v) => v / nl), flat: nl / (3 * A), mn, mx, rmin, rmax, size: [0, 1, 2].map((k) => mx[k] - mn[k]) };
}
