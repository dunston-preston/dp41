import { splitAssembly } from './lib/split.mjs';
import { readStep } from './lib/step.mjs';
const t0 = Date.now();
const r = await splitAssembly(process.argv[2], process.argv[3]);
console.log('solids', r.solids, 'chunks', r.chunks.length, r.chunks.map((c) => c.solids).join(','), 'sec', (Date.now() - t0) / 1000);
let tot = 0, i = 0;
for (const c of r.chunks) {
  const ms = await readStep(c.file, +(process.argv[4] || 0.006), +(process.argv[5] || 0.2));
  if (ms.length !== c.solids) console.log('!! chunk', c.file, 'meshes', ms.length, 'expected', c.solids);
  for (const m of ms) { tot += m.idx.length / 3; if (i < 6 || i % 20 === 0) console.log(i, 'faces', m.faces.length, 'tri', m.idx.length / 3, 'c', m.bb.c.map((v) => v.toFixed(2)).join(','), 'size', m.bb.size.map((v) => v.toFixed(2)).join(',')); i++; }
}
console.log('total tris', tot, 'sec', (Date.now() - t0) / 1000);
