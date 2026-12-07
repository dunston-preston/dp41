// Debug: list the CAD faces of a STEP part, biggest first.  node faces.mjs <file.step> [maxRows] [minArea]
import { readStep } from './lib/step.mjs';
const meshes = await readStep(process.argv[2], 0.02, 0.3);
const max = +(process.argv[3] || 40), minA = +(process.argv[4] || 0);
const f2 = (v) => v.toFixed(2).padStart(7);
meshes.forEach((m, mi) => {
  console.log('solid', mi, 'faces', m.faces.length, 'bbox', m.bb.mn.map(f2).join(''), '..', m.bb.mx.map(f2).join(''));
  const fs = m.faces.map((f, i) => ({ ...f, i })).filter((f) => f.area >= minA).sort((a, b) => b.area - a.area).slice(0, max);
  for (const f of fs) console.log('  #' + String(f.i).padStart(4), 'A', f.area.toFixed(3).padStart(8), 'flat', f.flat.toFixed(2), 'n', f.n.map(f2).join(''), 'c', f.c.map(f2).join(''), 'r', f2(f.rmin), f2(f.rmax), 'z', f2(f.mn[2]), f2(f.mx[2]));
});
