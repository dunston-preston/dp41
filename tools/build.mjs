// DP-41 3D model builder.
// Reads the manufacturing package (the CASE and BAND zip files) and writes the web model:
//   model/dp41.glb, model/manifest.json and the artwork in art/.
// Run it again whenever the design files change:   node tools/build.mjs   (or double-click "UPDATE MODEL.bat")
// Optional:  --src "<folder with the two zips>"   --fast (coarser, for testing)
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
import { readStep, bbox } from './lib/step.mjs';
import { splitAssembly } from './lib/split.mjs';
import { smoothFacets, buildPrims, buildDecal, cylinder, box, v3, IDENT, frameMatrix, faceLocal, toLocalP } from './lib/prims.mjs';
import { writeGlb } from './lib/glb.mjs';
import { dxfLayerPath, svgFromPath, cleanSvg } from './lib/art.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..');
const argv = process.argv.slice(2), arg = (k) => { const i = argv.indexOf(k); return i > -1 ? argv[i + 1] : null; };
const cfgFile = path.join(ROOT, 'config', 'build.json');
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
const SRC = arg('--src') || cfg.source || path.join(process.env.USERPROFILE || '', 'Downloads', 'DP-39MM Files');
const FAST = argv.includes('--fast');
const LIN = FAST ? 0.02 : 0.004, ANG = FAST ? 0.3 : 0.12, BLIN = FAST ? 0.03 : 0.005, BANG = FAST ? 0.35 : 0.15;
const CACHE = path.join(HERE, '.cache');
const log = (...a) => console.log(...a);
const t0 = Date.now();

/* ---------- 1. find and unpack the package ---------- */
function walk(dir, out = []) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); } return out; }
function unpack(kind) {
  const zips = walk(SRC).filter((f) => /\.zip$/i.test(f) && new RegExp(kind, 'i').test(path.basename(f)));
  if (!zips.length) throw new Error(`No ${kind} zip found under ${SRC}`);
  const zip = zips.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  const dest = path.join(CACHE, kind.toLowerCase()); fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
  execFileSync('tar', ['-xf', zip, '-C', dest]);
  log('unpacked', path.basename(zip));
  return { zip, files: walk(dest) };
}
const casePkg = unpack('CASE'), bandPkg = unpack('BAND');
const find = (pkg, re) => pkg.files.find((f) => re.test(path.basename(f)));
const findAll = (pkg, re) => pkg.files.filter((f) => re.test(path.basename(f))).sort();

/* ---------- 2. surface finishes ---------- */
// Each finish is one look (colour, polish, brushing) in the viewer. brush = how the grain runs:
//   lin = straight along d, circ = circles round c, rad = rays out from c (sunburst).
const SEC = [3.748, -4.621];           // centre of the small-seconds disc (Miyota 82S5 casing drawing)
const Y = { t: 'lin', d: [0, 1, 0] }, C0 = { t: 'circ', c: [0, 0] };
const FIN = {
  case_polished: {}, case_brushed: { brush: Y }, case_inner: {}, bezel: {}, crown: {}, crown_recess: {}, crown_monogram: {}, tube: {},
  sapphire: {}, gasket: {}, rubber: {}, rehaut_brushed: { brush: C0 }, rehaut_polished: {},
  caseback_brushed: { brush: C0 }, caseback_polished: {}, caseback_inner: { brush: C0 }, screw: {}, slot: {}, movement_ring: {},
  dial_sunburst: { brush: { t: 'rad', c: [0, 0] } }, dial_base: {}, ring_inner: {}, ring_outer: { brush: C0 },
  marker: {}, lume: {}, plaque_rim: {}, applique: {},
  frame_brushed: { brush: { t: 'lin', d: [1, 0, 0] } }, frame_circular: { brush: { t: 'circ', c: SEC } }, frame_floor: { brush: { t: 'lin', d: [1, 0, 0] } }, frame_polished: {},
  hand: {}, disc: {},
  link_brushed: { brush: Y }, link_polished: {}, link_satin: {}, endlink_brushed: { brush: Y }, pin: {}, springbar: {},
  cover_polished: {}, cover_brushed: { brush: Y }, cover_satin: {}, cover_logo: {}, clasp_satin: {},
};
const flatUp = (f, min = 0.9) => f.n[2] > min && f.flat > 0.9, flatDown = (f) => f.n[2] < -0.9 && f.flat > 0.9;

/* ---------- 3. watch head: one rule per part decides the finish of every CAD face ---------- */
const HEAD = [
  { re: /^C10_/, label: 'Case middle', rule: (f) => (f.rmax < 18.25 ? 'case_inner' : (f.n[2] > 0.3 && Math.abs(f.n[0]) < 0.3 && f.c[2] > -3.2 ? 'case_brushed' : 'case_polished')) },
  { re: /^C11_/, label: 'Bezel', rule: () => 'bezel' },
  { re: /^C12\.01_/, label: 'Sapphire crystal', rule: () => 'sapphire' },
  { re: /^C12\.02_/, label: 'Crystal gasket', rule: () => 'gasket' },
  { re: /^C12\.03_/, label: 'Inner ring', rule: (f) => (f.n[2] > 0.5 && f.flat > 0.9 && f.area > 50 ? 'rehaut_brushed' : 'rehaut_polished') },
  { re: /^C12\.04_/, label: 'Bezel O-ring', rule: () => 'rubber' },
  { re: /^C13\.01_/, label: 'Caseback', rule: (f) => (f.n[2] < -0.5 ? (f.flat > 0.9 ? 'caseback_brushed' : 'caseback_polished') : f.n[2] > 0.5 ? 'caseback_inner' : f.rmin > 16.9 ? 'caseback_polished' : 'caseback_inner') },
  { re: /^C14\.01_/, label: 'Movement ring', rule: () => 'movement_ring' },
  { re: /^C14\.02_/, label: 'Crown and tube', rule: (f, s, m) => {
      if (m.bb.size[1] < m.all.size[1] - 0.5) return 'tube';                         // the thinner solid is the tube
      const top = m.bb.mx[0];
      if (f.n[0] > 0.9 && f.flat > 0.9) return f.c[0] > top - 0.03 ? 'crown_monogram' : (f.c[0] < top - 0.18 && f.c[0] > top - 0.45 ? 'crown_recess' : 'crown');
      const rad = Math.hypot(f.c[1] - m.bb.c[1], f.c[2] - m.bb.c[2]);
      if (Math.abs(f.n[0]) < 0.5 && f.mn[0] > top - 0.27 && rad < 1.62 && f.area < 0.6) return 'crown_monogram';
      return 'crown'; } },
  { re: /^C20\.01_/, label: 'Dial', rule: (f) => (flatUp(f) && f.c[2] > 0.5 ? 'dial_sunburst' : 'dial_base') },
  { re: /^C20\.03_/, label: 'Index ring', rule: (f) => (f.n[2] > 0.5 ? (f.rmax <= 14.47 ? 'ring_inner' : 'ring_outer') : f.rmin >= 14.4 ? 'ring_outer' : 'ring_inner') },
  { re: /^C21\.01_hour_marker_lume/, label: 'Hour marker lume', rule: () => 'lume' },
  { re: /^C21\.01_/, label: 'Hour markers', rule: () => 'marker' },
  { re: /^C22\.01_/, label: 'Plaque', rule: (f) => (flatUp(f) && f.area > 20 ? 'dial_sunburst' : f.n[2] < -0.5 || f.mx[2] < 0.61 ? 'dial_base' : 'plaque_rim') },
  { re: /^C22\.02_/, label: 'Wordmark', rule: () => 'applique' },
  { re: /^C23_/, label: 'Frame and AUTOMATIC plate', rule: (f, s, m) => {
      if (flatUp(f)) return f.c[2] > m.bb.mx[2] - 0.02 ? 'frame_brushed' : (Math.hypot(f.c[0] - SEC[0], f.c[1] - SEC[1]) < 9 ? 'frame_circular' : 'frame_floor');
      return 'frame_polished'; } },
  { re: /^C24\.01_/, label: 'Minute hand', spin: 'minute', rule: () => 'hand' },
  { re: /^C24\.02_/, label: 'Hour hand', spin: 'hour', rule: () => 'hand' },
  { re: /^C24\.03_seconds_disc_lume/, label: 'Seconds disc lume', spin: 'seconds', rule: () => 'lume' },
  { re: /^C24\.03_/, label: 'Seconds disc', spin: 'seconds', rule: () => 'disc' },
];
const nodes = [], manifest = { built: new Date().toISOString(), source: path.basename(SRC), nodes: {}, decals: [], rig: {}, anchors: { hands: [0, 0], seconds: SEC } };
const addNode = (name, prims, info, matrix = null) => { nodes.push({ name, prims, matrix }); manifest.nodes[name] = info; };
const artDir = path.join(ROOT, 'art.new'); fs.rmSync(artDir, { recursive: true, force: true }); fs.mkdirSync(artDir, { recursive: true });   // swapped in at the end, so a failed run leaves the old model intact
const saveArt = (name, svg) => { fs.writeFileSync(path.join(artDir, name), svg); return 'art/' + name; };
const partId = (base) => base.split('_')[0];

const headMeshes = {};
for (const file of findAll(casePkg, /^C[\d.]+_.*\.step$/i)) {
  const base = path.basename(file).replace(/\.step$/i, '');
  const def = HEAD.find((d) => d.re.test(base)) || { label: base.replace(/_/g, ' '), rule: () => 'case_polished' };
  const meshes = await readStep(file, LIN, ANG); const sm = meshes.reduce((s, m) => s + smoothFacets(m), 0);
  const all = bbox(Float32Array.from(meshes.flatMap((m) => [...m.bb.mn, ...m.bb.mx])));
  const prims = {}; let tri = 0;
  meshes.forEach((m, si) => { m.all = all; tri += m.idx.length / 3; buildPrims(m, (f) => def.rule(f, si, m), FIN, IDENT, prims); });
  headMeshes[base] = meshes;
  addNode(base, prims, { id: partId(base), label: def.label, group: 'head', ...(def.spin ? { spin: def.spin } : {}) });
  log(base.padEnd(34), 'solids', meshes.length, 'tris', tri, 'smoothed', sm, Object.keys(prims).join(' '));
}

/* caseback screws: no STEP file, so they are generated in the screw seats of the caseback */
{
  const cb = Object.entries(headMeshes).find(([k]) => /^C13\.01_/.test(k));
  if (cb) {
    const seats = cb[1][0].faces.filter((f) => flatDown(f) && f.area < 4 && f.rmin > 14 && f.c[2] > cb[1][0].bb.mn[2] + 0.5);
    const P = { pos: [], nor: [], uv: null, tan: null, idx: [] }, S = { pos: [], nor: [], uv: null, tan: null, idx: [] };
    seats.forEach((s, i) => {
      const r = Math.min(0.84, (Math.max(s.size[0], s.size[1]) / 2) - 0.06), z = s.c[2];
      cylinder(P, s.c, r, z - 0.42, z, 40); cylinder(P, s.c, 0.5, z, z + 1.6, 20, true, false);
      const a = i * 1.1 + 0.4, c = Math.cos(a), sn = Math.sin(a), hw = 0.13, hl = r * 0.98, zz = z - 0.42;   // slot: a dark strip across the head
      const b = S.pos.length / 3; for (const [u, w] of [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]]) { S.pos.push(s.c[0] + u * c - w * sn, s.c[1] + u * sn + w * c, zz - 0.003); S.nor.push(0, 0, -1); }
      S.idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    });
    if (seats.length) addNode('C13.02_caseback_screws', { screw: P, slot: S }, { id: 'C13.02', label: 'Caseback screws', group: 'head' });
    log('caseback screws', seats.length);
  }
}

/* ---------- 4. printed and laser-marked artwork (decals) ---------- */
const decal = (name, P, info, art, vb, kind, matrix = null) => { if (!P.idx.length) { log('!! decal has no surface:', name); return; } addNode(name, { ['decal_' + kind]: P }, { ...info, decal: true }, matrix); manifest.decals.push({ node: name, art, viewBox: vb, kind }); };
const disc = (r, z, up, uvOf) => { const P = { pos: [], nor: [], uv: [], tan: null, idx: [] }, seg = 96; P.pos.push(0, 0, z); P.nor.push(0, 0, up); P.uv.push(...uvOf([0, 0]));
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, x = r * Math.cos(a), y = r * Math.sin(a); P.pos.push(x, y, z); P.nor.push(0, 0, up); P.uv.push(...uvOf([x, y])); }
  for (let i = 0; i < seg; i++) up > 0 ? P.idx.push(0, 1 + i, 2 + i) : P.idx.push(0, 2 + i, 1 + i); return P; };
const uvBox = (vb, sx, sy) => [(sx - vb[0]) / vb[2], (sy - vb[1]) / vb[3]];
{
  const M = (re) => { const e = Object.entries(headMeshes).find(([k]) => re.test(k)); return e ? e[1] : null; };
  // minute ticks on the outer band of the index ring (seen from above, 12 o'clock up)
  const ticks = find(casePkg, /ART-07.*\.svg$/i), ring = M(/^C20\.03_/);
  if (ticks && ring) { const { svg, vb } = cleanSvg(fs.readFileSync(ticks, 'utf8')); const art = saveArt('minute_ticks.svg', svg);
    decal('C21.02_minute_ticks', buildDecal(ring[0], (f) => f.n[2] > 0.5 && f.rmin >= 14.5, (p) => uvBox(vb, p[0], -p[1])), { id: 'C20.03', label: 'Minute ticks', group: 'head' }, art, vb, 'ticks'); }
  // AUTOMATIC on the floor of the frame panel: outlines from the frame DXF, already in watch coordinates
  const fdxf = find(casePkg, /^C23_.*\.dxf$/i), frame = M(/^C23_/);
  if (fdxf && frame) { const { d, box: b } = dxfLayerPath(fdxf, 'PRINT'); const vb = [b[0] - 0.3, -b[3] - 0.3, b[2] - b[0] + 0.6, b[3] - b[1] + 0.6]; const art = saveArt('automatic.svg', svgFromPath(d, vb));
    decal('C23_automatic_print', buildDecal(frame[0], (f) => flatUp(f) && f.c[2] < frame[0].bb.mx[2] - 0.02 && Math.hypot(f.c[0] - SEC[0], f.c[1] - SEC[1]) >= 9, (p) => uvBox(vb, p[0], -p[1])), { id: 'C23', label: 'AUTOMATIC print', group: 'head' }, art, vb, 'automatic'); }
  // numbers and ticks printed on the seconds disc
  const sdxf = find(casePkg, /^C24\.03_.*\.dxf$/i), sd = M(/^C24\.03_seconds_disc$/);
  if (sdxf && sd) { const { d } = dxfLayerPath(sdxf, 'PRINT'); const vb = [SEC[0] - 3.9, -SEC[1] - 3.9, 7.8, 7.8]; const art = saveArt('seconds_print.svg', svgFromPath(d, vb));
    const zTop = Math.max(...sd[0].faces.filter((f) => flatUp(f) && f.area > 10).map((f) => f.c[2]));
    decal('C24.03_seconds_print', buildDecal(sd[0], (f) => flatUp(f) && f.area > 10 && Math.abs(f.c[2] - zTop) < 0.01, (p) => uvBox(vb, p[0], -p[1])), { id: 'C24.03', label: 'Seconds numbers', group: 'head', spin: 'seconds' }, art, vb, 'seconds'); }
  // caseback: outside marking, one artwork per colourway (seen from the back, so x is mirrored), and the inside marking
  const cb = M(/^C13\.01_/);
  if (cb) {
    const arts = {}; let vb = null;
    for (const [cw, key] of [['courage', 'CW03'], ['leadership', 'CW04'], ['discipline', 'CW05']]) { const f = find(casePkg, new RegExp('ART-03.*' + key + '.*\\.svg$', 'i')); if (f) { const c = cleanSvg(fs.readFileSync(f, 'utf8')); vb = c.vb; arts[cw] = saveArt('caseback_' + cw + '.svg', c.svg); } }
    const back = cb[0].faces.filter(flatDown).sort((a, b) => b.area - a.area)[0];
    if (vb && back) decal('C13.01_caseback_marking', disc(back.rmax - 0.05, back.c[2] - 0.004, -1, (p) => uvBox(vb, -p[0], -p[1])), { id: 'C13.01', label: 'Caseback marking', group: 'head' }, arts, vb, 'caseback');
    const inF = find(casePkg, /ART-06.*\.svg$/i), floor = cb[0].faces.filter((f) => flatUp(f)).sort((a, b) => a.c[2] - b.c[2])[0];
    if (inF && floor) { const c = cleanSvg(fs.readFileSync(inF, 'utf8')); const art = saveArt('caseback_inside.svg', c.svg);
      decal('C13.01_caseback_inside_marking', disc(floor.rmax - 0.05, floor.c[2] + 0.004, 1, (p) => uvBox(c.vb, p[0], -p[1])), { id: 'C13.01', label: 'Inside marking', group: 'head' }, art, c.vb, 'inside'); }
  }
}

/* ---------- 5. bracelet: every solid of the assembly, sorted into rows, pins and clasp parts ---------- */
{
  const asm = find(bandPkg, /^ASSEMBLY.*\.step$/i); if (!asm) throw new Error('ASSEMBLY_band.step not found');
  const { chunks, solids } = await splitAssembly(asm, path.join(CACHE, 'chunks'));
  log('bracelet assembly:', solids, 'solids in', chunks.length, 'pieces');
  const S = [];
  for (const c of chunks) { const ms = await readStep(c.file, BLIN, BANG); if (ms.length !== c.solids) throw new Error('Could not mesh part of the bracelet assembly'); ms.forEach((m) => smoothFacets(m)); S.push(...ms); }
  // what kind of part is each solid? size and shape decide (x = across the band)
  const cyz = (m) => [m.bb.c[1], m.bb.c[2]], d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const kind = (m) => {
    const [sx, sy, sz] = m.bb.size, thin = Math.max(sy, sz);
    if (thin < 2.2 && sx > 4 && m.faces.length <= 16) return thin > 1.55 && sx > 14 ? 'pin' : thin > 1.4 ? 'springbar' : sx > 10 ? 'hinge' : 'smallpin';
    if (sx > 20) return 'endlink';
    return 'piece';
  };
  S.forEach((m) => { m.kind = kind(m); });
  const pins = S.filter((m) => m.kind === 'pin');
  const chainOf = (sgn) => {      // pins of one half, ordered from the case to the clasp
    const ps = pins.filter((p) => Math.sign(p.bb.c[1]) === sgn); const out = [];
    let cur = ps.reduce((a, b) => (b.bb.c[2] > a.bb.c[2] ? b : a));
    while (cur) { out.push(cur); const rest = ps.filter((p) => !out.includes(p)); cur = rest.length ? rest.reduce((a, b) => (d2(cyz(b), cyz(out[out.length - 1])) < d2(cyz(a), cyz(out[out.length - 1])) ? b : a)) : null; }
    return out;
  };
  const centre = [0, 1].map((k) => pins.reduce((s, p) => s + cyz(p)[k], 0) / pins.length);   // middle of the loop
  const pieces = S.filter((m) => m.kind === 'piece'), used = new Set();
  const halves = {};
  for (const [hn, sgn] of [['h12', 1], ['h6', -1]]) {
    const ch = chainOf(sgn), J = ch.map(cyz), n = J.length - 1;
    const X = [sgn, 0, 0];
    const rowFrame = (k) => { const a = J[k - 1], b = J[k], Yv = v3.norm([0, b[0] - a[0], b[1] - a[1]]); return { o: [0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2], X, Y: Yv, Z: v3.cross(X, Yv) }; };
    const H = (halves[hn] = { joints: J, rows: [], flanks: [], pins: [], endlink: null, springbar: null, sign: sgn });
    const tag = hn === 'h12' ? '12h' : '6h';
    const linkRule = (outer) => (f) => (f.n[2] < -0.7 && f.flat > 0.8 ? 'link_satin' : outer ? 'link_brushed' : 'link_polished');
    for (let k = 1; k <= n; k++) {
      const F = rowFrame(k), mid = [F.o[1], F.o[2]], names = [];
      pieces.filter((m) => !used.has(m) && d2(cyz(m), mid) < 1.2).forEach((m) => {
        used.add(m); const lx = m.bb.c[0] * sgn, outer = Math.abs(lx) > m.bb.size[0] * 0.6 && Math.abs(lx) > 2.5;
        const name = `${outer ? 'B11_outer' : 'B12_mid'}_${tag}_r${String(k).padStart(2, '0')}${outer ? (lx > 0 ? '_a' : '_b') : ''}`;
        addNode(name, buildPrims(m, linkRule(outer), FIN, F), { id: outer ? 'B11' : 'B12', label: outer ? 'Outer link piece' : 'Centre link piece', group: 'band', half: hn, row: k }, frameMatrix(F)); names.push(name);
      });
      H.rows.push(names);
    }
    for (let k = 1; k < n; k++) {      // flanking centre pieces sit on a joint and float between the two rows
      const a = rowFrame(k), b = rowFrame(k + 1), Yv = v3.norm(v3.add(a.Y, b.Y)), F = { o: [0, J[k][0], J[k][1]], X, Y: Yv, Z: v3.cross(X, Yv) }, names = [];
      pieces.filter((m) => !used.has(m) && d2(cyz(m), J[k]) < 1.2).forEach((m) => { used.add(m); const name = `B13_flank_${tag}_j${String(k).padStart(2, '0')}${m.bb.c[0] * sgn > 0 ? '_a' : '_b'}`;
        addNode(name, buildPrims(m, linkRule(false), FIN, F), { id: 'B13', label: 'Flanking centre piece', group: 'band', half: hn, joint: k }, frameMatrix(F)); names.push(name); });
      H.flanks.push(names);
    }
    ch.forEach((p, k) => { const F = rowFrame(Math.max(1, k)); F.o = [0, J[k][0], J[k][1]]; const name = `B14_pin_${tag}_j${String(k).padStart(2, '0')}`;
      addNode(name, buildPrims(p, () => 'pin', FIN, F), { id: 'B14', label: 'Link screw pin', group: 'band', half: hn, joint: k }, frameMatrix(F)); H.pins.push(name); });
    const el = S.find((m) => m.kind === 'endlink' && Math.sign(m.bb.c[1]) === sgn);
    if (el) { const yEnd = sgn > 0 ? el.bb.mx[1] : el.bb.mn[1];
      const rule = (f) => { if (Math.abs(f.n[0]) > 0.8 && f.flat > 0.9 && Math.abs(f.c[0]) > el.bb.size[0] / 2 - 0.3) return 'link_polished'; if ((f.c[1] - yEnd) * sgn > -3.2 && Math.abs(f.c[0]) < 4.4 && f.n[2] < 0.2) return 'link_polished';
        return f.n[2] > 0.25 && f.n[1] * sgn > -0.15 && Math.abs(f.n[0]) < 0.5 ? 'endlink_brushed' : 'link_satin'; };
      H.endlink = `B10_end_link_${tag}`; addNode(H.endlink, buildPrims(el, rule, FIN), { id: 'B10', label: 'End link', group: 'band', half: hn }); }
    const sb = S.find((m) => m.kind === 'springbar' && Math.sign(m.bb.c[1]) === sgn);
    if (sb) { H.springbar = `B14.19_spring_bar_${tag}`; addNode(H.springbar, buildPrims(sb, () => 'springbar', FIN), { id: 'B14.19', label: 'Spring bar', group: 'band', half: hn }); }
    log(hn, 'joints', J.length, 'rows', H.rows.map((r) => r.length).join(','), 'flanks', H.flanks.map((r) => r.length).join(','));
  }
  // clasp. Its own frame: y from the 6 h bracelet pin (B) to the 12 h one (A), z pointing away from the wrist.
  const A = halves.h12.joints.at(-1), B = halves.h6.joints.at(-1);
  const Yc = v3.norm([0, A[0] - B[0], A[1] - B[1]]); let Zc = v3.cross([-1, 0, 0], Yc); const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  if (Zc[1] * (mid[0] - centre[0]) + Zc[2] * (mid[1] - centre[1]) < 0) Zc = v3.scale(Zc, -1);
  const Xc = v3.cross(Yc, Zc), CF = { o: [0, mid[0] + 1.27 * Zc[1], mid[1] + 1.27 * Zc[2]], X: Xc, Y: Yc, Z: Zc };
  const rest = S.filter((m) => (m.kind === 'piece' && !used.has(m)) || m.kind === 'hinge' || m.kind === 'smallpin');
  const loc = (m) => toLocalP(CF, m.bb.c);
  const topOf = (m) => { let t = -Infinity; for (let i = 0; i < m.pos.length; i += 3) t = Math.max(t, toLocalP(CF, [m.pos[i], m.pos[i + 1], m.pos[i + 2]])[2]); return t; };
  const big = rest.filter((m) => m.kind === 'piece' && m.bb.size[1] > 20).sort((a, b) => topOf(b) - topOf(a)); big.sort((a, b) => (b === big.reduce((w, m) => (m.bb.size[0] > w.bb.size[0] ? m : w)) ? 1 : 0) - (a === big.reduce((w, m) => (m.bb.size[0] > w.bb.size[0] ? m : w)) ? 1 : 0));   // cover (outermost), long blade, inner blade
  const clasp = { frame: CF, A, B, cover: [], blade: [], inner: [] };
  const wOf = (p) => Math.hypot(p[1], p[2] + 120) - 120;                    // height above the R120 wrist curve
  const coverRule = (m) => { const top = Math.max(...Array.from({ length: m.pos.length / 3 }, (_, i) => wOf(toLocalP(CF, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]))));
    return (f) => { const w = wOf(f.c), rc = Math.hypot(f.c[0], f.c[1]);
      if (rc < 3.9 && f.size[0] < 7.6 && w < top - 0.02 && w > top - 0.12) return 'cover_logo';
      if (f.n[2] > 0.7) { if (wOf([0, f.c[1], f.mx[2]]) < top - 0.6) return 'cover_satin'; return Math.abs(f.c[0]) < 4.1 && f.size[0] < 8.5 && f.c[1] > -8.2 ? 'cover_polished' : 'cover_brushed'; }
      if (f.n[2] > 0.4 && Math.abs(f.n[0]) > 0.4) return 'cover_polished';
      return 'cover_satin'; }; };
  {  // of the two blades, the inner one holds bracelet pin A and the long one holds hinge pin Y
    const hy = rest.filter((m) => m.kind === 'hinge').sort((a, b) => loc(b)[1] - loc(a)[1])[0];
    if (hy && big.length >= 3) { const Yp = [hy.bb.c[1], hy.bb.c[2]]; const md = (m, p) => { let d = Infinity; for (let i = 0; i < m.pos.length; i += 3) d = Math.min(d, Math.hypot(m.pos[i + 1] - p[0], m.pos[i + 2] - p[1])); return d; };
      const sc = (m) => md(m, A) - md(m, Yp); if (sc(big[1]) < sc(big[2])) { [big[1], big[2]] = [big[2], big[1]]; log('blades swapped'); }
      log('blade faces', big[1].faces.map((f) => faceLocal(CF, f, big[1].pos, big[1].idx)).filter((f) => f.area > 15).map((f) => `a${f.area.toFixed(0)} nz${f.n[2].toFixed(2)} y${f.c[1].toFixed(1)}`).join(' | ')); }
  }
  const names3 = ['B21_clasp_cover', 'B22_clasp_blade', 'B23_clasp_inner'], labels3 = ['Clasp cover', 'Clasp long blade', 'Clasp inner blade'], keys3 = ['cover', 'blade', 'inner'];
  big.slice(0, 3).forEach((m, i) => { used.add(m); addNode(names3[i], buildPrims(m, i === 0 ? coverRule(m) : () => 'clasp_satin', FIN, CF), { id: names3[i].split('_')[0], label: labels3[i], group: 'clasp' }, frameMatrix(CF)); clasp[keys3[i]].push(names3[i]);
    if (i === 1) {   // laser marking on whichever blade has the flat plate for it (reads toward 12 h, letter tops toward 3 o'clock)
      const bf = find(bandPkg, /ART-04.*\.svg$/i);
      if (bf) { const c = cleanSvg(fs.readFileSync(bf, 'utf8')); const art = saveArt('clasp_blade.svg', c.svg);
        const P = buildDecal(m, (f) => f.n[2] > 0.7, (p) => uvBox(c.vb, p[1] - 0.9, p[0]), CF);
        if (P.idx.length) { clasp.marked = true; clasp.markedName = names3[i]; manifest.nodes[names3[i]].id = 'B22'; manifest.nodes[names3[i]].label = 'Clasp blade (engraved)'; decal('B22_blade_marking', P, { id: 'B22', label: 'Blade marking', group: 'clasp' }, art, c.vb, 'blade', frameMatrix(CF)); clasp[keys3[i]].push('B22_blade_marking'); } }
    } });
  for (const nm of [names3[1], names3[2]]) if (clasp.markedName && nm !== clasp.markedName && manifest.nodes[nm]) { manifest.nodes[nm].id = 'B23'; manifest.nodes[nm].label = 'Clasp blade'; }
  // hinge pins: Y is at the 12 h end (cover / long blade), X at the 6 h end (long / inner blade)
  const hinges = rest.filter((m) => m.kind === 'hinge').sort((a, b) => loc(b)[1] - loc(a)[1]);
  const yz = (m) => [m.bb.c[1], m.bb.c[2]];
  if (hinges[0]) { clasp.Y = yz(hinges[0]); addNode('B14.14_clasp_pin_Y', buildPrims(hinges[0], () => 'pin', FIN, CF), { id: 'B14.14', label: 'Hinge pin Y', group: 'clasp' }, frameMatrix(CF)); clasp.cover.push('B14.14_clasp_pin_Y'); }
  if (hinges[1]) { clasp.X = yz(hinges[1]); addNode('B14.15_clasp_pin_X', buildPrims(hinges[1], () => 'pin', FIN, CF), { id: 'B14.15', label: 'Hinge pin X', group: 'clasp' }, frameMatrix(CF)); clasp.inner.push('B14.15_clasp_pin_X'); }
  // everything left (extension link halves, small pins, detent bar) travels with the cover
  rest.filter((m) => !used.has(m) && m.kind !== 'hinge').forEach((m, i) => { const small = m.kind === 'smallpin'; const name = (small ? 'B14.16_clasp_small_pin_' : 'B24_extension_link_') + (i + 1);
    addNode(name, buildPrims(m, () => (small ? 'pin' : 'clasp_satin'), FIN, CF), { id: small ? 'B14.16' : 'B24', label: small ? 'Clasp pin' : 'Extension link', group: 'clasp' }, frameMatrix(CF)); clasp.cover.push(name); });
  manifest.rig = { h12: halves.h12, h6: halves.h6, clasp, centre };
  log('clasp parts: cover', clasp.cover.length, 'blade', clasp.blade.length, 'inner', clasp.inner.length, 'hinges', hinges.length);
}

/* ---------- 6. write ---------- */
fs.mkdirSync(path.join(ROOT, 'model'), { recursive: true });
fs.rmSync(path.join(ROOT, 'art'), { recursive: true, force: true }); fs.renameSync(artDir, path.join(ROOT, 'art'));
const r = await writeGlb(path.join(ROOT, 'model', 'dp41.glb'), nodes, !argv.includes('--raw'));
manifest.stats = r;
fs.writeFileSync(path.join(ROOT, 'model', 'manifest.json'), JSON.stringify(manifest));
log(`done: ${r.nodes} parts, ${r.tris} triangles, ${(fs.statSync(path.join(ROOT, 'model', 'dp41.glb')).size / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
