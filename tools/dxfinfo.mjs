// Debug: layers, entity types and extents of a DXF.  node dxfinfo.mjs <file.dxf>
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const DxfParser = require('dxf-parser');
const dxf = new DxfParser().parseSync(fs.readFileSync(process.argv[2], 'utf8'));
const by = {};
for (const e of dxf.entities) {
  const k = e.layer + ' / ' + e.type; const b = (by[k] = by[k] || { n: 0, mn: [1e9, 1e9], mx: [-1e9, -1e9], closed: 0, verts: 0 });
  b.n++; if (e.shape || e.closed) b.closed++;
  const pts = e.vertices || e.controlPoints || (e.center ? [{ x: e.center.x - (e.radius || 0), y: e.center.y - (e.radius || 0) }, { x: e.center.x + (e.radius || 0), y: e.center.y + (e.radius || 0) }] : []);
  b.verts += pts.length;
  for (const p of pts) { b.mn[0] = Math.min(b.mn[0], p.x); b.mn[1] = Math.min(b.mn[1], p.y); b.mx[0] = Math.max(b.mx[0], p.x); b.mx[1] = Math.max(b.mx[1], p.y); }
}
for (const k of Object.keys(by).sort()) { const b = by[k]; console.log(k.padEnd(34), 'n', String(b.n).padStart(4), 'closed', String(b.closed).padStart(4), 'verts', String(b.verts).padStart(6), 'x', b.mn[0].toFixed(2), b.mx[0].toFixed(2), 'y', b.mn[1].toFixed(2), b.mx[1].toFixed(2)); }
