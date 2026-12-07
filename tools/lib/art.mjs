// Artwork helpers: DXF outlines -> SVG, and clean-up of the supplied SVG artwork.
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const DxfParser = require('dxf-parser');

// Closed polylines of one DXF layer -> one SVG path (y flipped, because SVG y points down). Returns { d, box:[minx,miny,maxx,maxy] } in DXF coordinates.
export function dxfLayerPath(file, layer) {
  const dxf = new DxfParser().parseSync(fs.readFileSync(file, 'utf8'));
  let d = ''; const box = [Infinity, Infinity, -Infinity, -Infinity]; const f = (v) => +v.toFixed(4);
  for (const e of dxf.entities) {
    if (e.layer !== layer || e.type !== 'LWPOLYLINE' || !e.vertices || e.vertices.length < 2) continue;
    const vs = e.vertices, n = vs.length;
    d += 'M' + f(vs[0].x) + ' ' + f(-vs[0].y);
    for (let i = 0; i < n; i++) {
      const a = vs[i], b = vs[(i + 1) % n]; if (i === n - 1 && !e.shape) break;
      for (const p of [a, b]) { box[0] = Math.min(box[0], p.x); box[1] = Math.min(box[1], p.y); box[2] = Math.max(box[2], p.x); box[3] = Math.max(box[3], p.y); }
      if (a.bulge) { const th = 4 * Math.atan(a.bulge), ch = Math.hypot(b.x - a.x, b.y - a.y), r = Math.abs(ch / (2 * Math.sin(th / 2))); d += 'A' + f(r) + ' ' + f(r) + ' 0 ' + (Math.abs(th) > Math.PI ? 1 : 0) + ' ' + (a.bulge > 0 ? 0 : 1) + ' ' + f(b.x) + ' ' + f(-b.y); }
      else d += 'L' + f(b.x) + ' ' + f(-b.y);
    }
    d += 'Z';
  }
  return { d, box };
}

// viewBox is in SVG coordinates (x right, y down)
export const svgFromPath = (d, vb) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}"><path fill="#000" fill-rule="evenodd" d="${d}"/></svg>`;

// Supplied SVG artwork: remove the grey reference outlines (ids ending in _REF) and the physical mm size, keep the viewBox.
export function cleanSvg(text) {
  let s = text.replace(/<g id="[^"]*_REF"[^>]*>[\s\S]*?<\/g>/g, '').replace(/<[a-z]+ id="[^"]*_REF"[^>]*\/>/g, '').replace(/<title>[\s\S]*?<\/title>/g, '');
  s = s.replace(/(<svg[^>]*?)\swidth="[^"]*"/, '$1').replace(/(<svg[^>]*?)\sheight="[^"]*"/, '$1');
  const m = /viewBox="([^"]+)"/.exec(s); const vb = m ? m[1].trim().split(/[\s,]+/).map(Number) : [0, 0, 1, 1];
  return { svg: s, vb };
}
