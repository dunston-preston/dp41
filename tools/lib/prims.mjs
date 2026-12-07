// Turns CAD faces into render-ready triangle groups, one group per surface finish.
// Brushed finishes also get a "grain direction" per vertex (tangent) and texture coordinates.

export const v3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};

// frame: { o:[x,y,z], X:[..], Y:[..], Z:[..] } = a local coordinate system given in world coordinates
export const IDENT = { o: [0, 0, 0], X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
export const toLocalP = (F, p) => { const d = v3.sub(p, F.o); return [v3.dot(d, F.X), v3.dot(d, F.Y), v3.dot(d, F.Z)]; };
export const toLocalV = (F, v) => [v3.dot(v, F.X), v3.dot(v, F.Y), v3.dot(v, F.Z)];
export const frameMatrix = (F) => [F.X[0], F.X[1], F.X[2], 0, F.Y[0], F.Y[1], F.Y[2], 0, F.Z[0], F.Z[1], F.Z[2], 0, F.o[0], F.o[1], F.o[2], 1]; // column-major local->world

// face record moved into a local frame (centroid, normal, bounds)
export function faceLocal(F, f, pos, idx) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const seen = new Set();
  for (let t = f.first; t <= f.last; t++) for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]; if (seen.has(v)) continue; seen.add(v); const p = toLocalP(F, [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]); for (let a = 0; a < 3; a++) { if (p[a] < mn[a]) mn[a] = p[a]; if (p[a] > mx[a]) mx[a] = p[a]; } }
  return { ...f, c: toLocalP(F, f.c), n: toLocalV(F, f.n), mn, mx, size: [0, 1, 2].map((k) => mx[k] - mn[k]) };
}

function grain(brush, p, n) {
  let g;
  if (brush.t === 'lin') g = brush.d;
  else { let rx = p[0] - brush.c[0], ry = p[1] - brush.c[1]; const l = Math.hypot(rx, ry) || 1; rx /= l; ry /= l; g = brush.t === 'rad' ? [rx, ry, 0] : [-ry, rx, 0]; }
  let t = v3.sub(g, v3.scale(n, v3.dot(g, n)));
  if (Math.hypot(t[0], t[1], t[2]) < 1e-4) { const alt = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; t = v3.sub(alt, v3.scale(n, v3.dot(alt, n))); }
  return v3.norm(t);
}

// mesh: {pos,nor,idx,faces}; assign(faceLocalRecord, faceIndex) -> finish name or null; FIN: finish table; F: local frame
export function buildPrims(mesh, assign, FIN, F = IDENT, out = {}) {
  const { pos, nor, idx } = mesh;
  mesh.faces.forEach((f0, fi) => {
    const f = F === IDENT ? f0 : faceLocal(F, f0, pos, idx);
    const name = assign(f, fi); if (!name) return;
    const fin = FIN[name] || {}; const brush = fin.brush;
    const P = (out[name] = out[name] || { pos: [], nor: [], uv: brush ? [] : null, tan: brush ? [] : null, idx: [] });
    const map = new Map();
    let e2 = null;
    if (brush && brush.t === 'lin') { e2 = v3.cross(f.n, brush.d); if (Math.hypot(e2[0], e2[1], e2[2]) < 0.2) e2 = v3.cross(Math.abs(brush.d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], brush.d); e2 = v3.norm(e2); }
    for (let t = f.first; t <= f.last; t++) for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k]; let o = map.get(v);
      if (o === undefined) {
        o = P.pos.length / 3; map.set(v, o);
        const p = toLocalP(F, [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]), n = v3.norm(toLocalV(F, [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]]));
        P.pos.push(p[0], p[1], p[2]); P.nor.push(n[0], n[1], n[2]);
        if (brush) {
          const g = grain(brush, p, n); P.tan.push(g[0], g[1], g[2], 1);
          if (brush.t === 'lin') P.uv.push(v3.dot(p, brush.d) / 8, v3.dot(p, e2) / 8);
          else P.uv.push((p[0] - brush.c[0]) / 40 + 0.5, (p[1] - brush.c[1]) / 40 + 0.5);
        }
      }
      P.idx.push(o);
    }
  });
  return out;
}

// A printed or laser-marked area: copies the triangles of the chosen faces, lifts them a hair off the surface
// and maps the artwork onto them. uvOf(localPoint) -> [u, v] in artwork image space (0..1, v down).
export function buildDecal(mesh, pick, uvOf, F = IDENT, lift = 0.004) {
  const { pos, nor, idx } = mesh; const P = { pos: [], nor: [], uv: [], tan: null, idx: [] };
  mesh.faces.forEach((f0, fi) => {
    const f = F === IDENT ? f0 : faceLocal(F, f0, pos, idx);
    if (!pick(f, fi)) return;
    const map = new Map();
    for (let t = f.first; t <= f.last; t++) {
      const tri = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]];
      const ps = tri.map((v) => toLocalP(F, [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]])), uvs = ps.map(uvOf);
      if (uvs.every((u) => u[0] < 0) || uvs.every((u) => u[0] > 1) || uvs.every((u) => u[1] < 0) || uvs.every((u) => u[1] > 1)) continue;
      tri.forEach((v, k) => {
        let o = map.get(v);
        if (o === undefined) { o = P.pos.length / 3; map.set(v, o); const n = v3.norm(toLocalV(F, [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]])); const p = v3.add(ps[k], v3.scale(n, lift)); P.pos.push(p[0], p[1], p[2]); P.nor.push(n[0], n[1], n[2]); P.uv.push(uvs[k][0], uvs[k][1]); }
        P.idx.push(o);
      });
    }
  });
  return P;
}

// simple generated solids (used for the caseback screws, which have no STEP file)
export function cylinder(P, c, r, z0, z1, seg = 40, capTop = true, capBottom = true) {
  const base = P.pos.length / 3;
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); P.pos.push(c[0] + r * x, c[1] + r * y, z0, c[0] + r * x, c[1] + r * y, z1); P.nor.push(x, y, 0, x, y, 0); }
  for (let i = 0; i < seg; i++) { const a = base + i * 2; P.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const cap = (z, nz) => { const b = P.pos.length / 3; P.pos.push(c[0], c[1], z); P.nor.push(0, 0, nz); for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; P.pos.push(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), z); P.nor.push(0, 0, nz); } for (let i = 0; i < seg; i++) nz > 0 ? P.idx.push(b, b + 1 + i, b + 2 + i) : P.idx.push(b, b + 2 + i, b + 1 + i); };
  if (capTop) cap(z1, 1); if (capBottom) cap(z0, -1);
}
export function box(P, mn, mx) {
  const f = [[[0, 0, 1], [0, 1, 2]], [[0, 0, -1], [1, 0, 2]], [[1, 0, 0], [1, 2, 0]], [[-1, 0, 0], [2, 1, 0]], [[0, 1, 0], [2, 0, 1]], [[0, -1, 0], [0, 2, 1]]];
  for (const [n, ax] of f) {
    const b = P.pos.length / 3, w = ax[2], s = n[w] > 0 ? mx[w] : mn[w];
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = [0, 0, 0]; p[w] = s; p[ax[0]] = i ? mx[ax[0]] : mn[ax[0]]; p[ax[1]] = j ? mx[ax[1]] : mn[ax[1]]; P.pos.push(...p); P.nor.push(...n); }
    P.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
}

// Some curved surfaces are drawn in the CAD as rows of narrow flat strips. Where neighbouring surfaces meet at a small angle
// (under `deg`), blend their directions along the shared edge so the row shades as one smooth curve. Real edges (bevels, flutes,
// steps) are steeper and stay crisp. Neighbours are found by edge, not by matching corner points, because the strips are
// triangulated separately and their points rarely line up.
export function smoothFacets(mesh, deg = 13) {
  const { pos, nor, idx, faces } = mesh, nV = pos.length / 3, cosT = Math.cos((deg * Math.PI) / 180), CELL = 0.3, EPS = 0.004;
  const vf = new Int32Array(nV).fill(-1);
  const ea = [], eb = [], grid = new Map();
  const key = (x, y, z) => (x + 2048) + (y + 2048) * 4096 + (z + 2048) * 16777216;
  faces.forEach((f, fi) => {
    const cnt = new Map();
    for (let t = f.first; t <= f.last; t++) for (let k = 0; k < 3; k++) {
      const a = idx[t * 3 + k], b = idx[t * 3 + (k + 1) % 3]; vf[a] = fi;
      const e = a < b ? a * nV + b : b * nV + a; cnt.set(e, (cnt.get(e) || 0) + 1);
    }
    for (const [e, c] of cnt) {
      if (c !== 1) continue; const a = Math.floor(e / nV), b = e - a * nV, id = ea.length; ea.push(a); eb.push(b);
      const dx = pos[b * 3] - pos[a * 3], dy = pos[b * 3 + 1] - pos[a * 3 + 1], dz = pos[b * 3 + 2] - pos[a * 3 + 2], steps = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / (CELL * 0.5)));
      let lastK = -1;
      for (let s = 0; s <= steps; s++) { const u = s / steps, k = key(Math.floor((pos[a * 3] + dx * u) / CELL), Math.floor((pos[a * 3 + 1] + dy * u) / CELL), Math.floor((pos[a * 3 + 2] + dz * u) / CELL)); if (k === lastK) continue; lastK = k; const g = grid.get(k); if (g) g.push(id); else grid.set(k, [id]); }
    }
  });
  const out = Float32Array.from(nor); let changed = 0; const seenF = [], seenE = new Set(), partners = new Array(nV), hit = new Uint8Array(nV);
  for (let i = 0; i < nV; i++) {
    const fi = vf[i]; if (fi < 0) continue;
    const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2], nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2];
    const cx = Math.floor(px / CELL), cy = Math.floor(py / CELL), cz = Math.floor(pz / CELL);
    let sx = nx, sy = ny, sz = nz, c = 0; seenF.length = 0; seenE.clear();
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
      const g = grid.get(key(cx + ox, cy + oy, cz + oz)); if (!g) continue;
      for (const e of g) {
        const a = ea[e], b = eb[e], fo = vf[a]; if (fo === fi || seenE.has(e) || seenF.includes(fo)) continue; seenE.add(e);
        const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], dx = pos[b * 3] - ax, dy = pos[b * 3 + 1] - ay, dz = pos[b * 3 + 2] - az, l2 = dx * dx + dy * dy + dz * dz || 1e-12;
        let u = ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / l2; u = u < 0 ? 0 : u > 1 ? 1 : u;
        const qx = ax + dx * u - px, qy = ay + dy * u - py, qz = az + dz * u - pz; if (qx * qx + qy * qy + qz * qz > EPS * EPS) continue;
        let mx = nor[a * 3] + (nor[b * 3] - nor[a * 3]) * u, my = nor[a * 3 + 1] + (nor[b * 3 + 1] - nor[a * 3 + 1]) * u, mz = nor[a * 3 + 2] + (nor[b * 3 + 2] - nor[a * 3 + 2]) * u; const ml = Math.hypot(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml;
        const d = nx * mx + ny * my + nz * mz; if (d < cosT) continue;
        seenF.push(fo); sx += mx; sy += my; sz += mz; if (d < 0.99999) c++;
      }
    }
    if (!c) continue; const l = Math.hypot(sx, sy, sz) || 1; out[i * 3] = sx / l; out[i * 3 + 1] = sy / l; out[i * 3 + 2] = sz / l; changed++; hit[i] = 1; partners[i] = seenF.slice();
  }
  // The strips sit at slightly uneven angles, which would still show as faint stripes. Even the angles out along each row of strips
  // (every edge takes a share of the edges on either side of it), a few times over.
  const nF = faces.length, strip = new Uint8Array(nF), fv = new Array(nF);
  faces.forEach((f, fi) => { const s = new Set(); for (let t = f.first; t <= f.last; t++) for (let k = 0; k < 3; k++) s.add(idx[t * 3 + k]); const vs = (fv[fi] = [...s]); let h = 0; for (const v of vs) h += hit[v]; strip[fi] = f.flat > 0.9999 && h >= vs.length * 0.6 ? 1 : 0; });
  const mean = new Float32Array(nF * 3);
  for (let pass = 0; pass < 4; pass++) {
    for (let fi = 0; fi < nF; fi++) { if (!strip[fi]) continue; let x = 0, y = 0, z = 0; for (const v of fv[fi]) { x += out[v * 3]; y += out[v * 3 + 1]; z += out[v * 3 + 2]; } const l = Math.hypot(x, y, z) || 1; mean[fi * 3] = x / l; mean[fi * 3 + 1] = y / l; mean[fi * 3 + 2] = z / l; }
    const next = Float32Array.from(out);
    for (let i = 0; i < nV; i++) {
      if (!hit[i]) continue; let x = 0, y = 0, z = 0, any = 0;
      for (const f of [vf[i], ...partners[i]]) { if (strip[f]) { x += mean[f * 3]; y += mean[f * 3 + 1]; z += mean[f * 3 + 2]; any = 1; } else { x += out[i * 3]; y += out[i * 3 + 1]; z += out[i * 3 + 2]; } }
      if (!any) continue; const l = Math.hypot(x, y, z) || 1; next[i * 3] = x / l; next[i * 3 + 1] = y / l; next[i * 3 + 2] = z / l;
    }
    out.set(next);
  }
  mesh.nor = out; return changed;
}