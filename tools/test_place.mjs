// test: match every solid of ASSEMBLY_band.step to a part file and print its placement
import fs from 'fs'; import path from 'path';
import { pointsByProduct, rigidFit } from './lib/steptext.mjs';
const dir = process.argv[2];
const t0 = Date.now();
const parts = [];
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.step') && !/^ASSEMBLY|^REFERENCE/.test(f))) {
  const ps = await pointsByProduct(path.join(dir, f));
  ps.forEach((p, i) => { const pts = p.pts.slice(3); parts.push({ file: f, solid: 0, pts }); if (/el1/.test(f)) { const h = pts.length / 2; parts.pop(); parts.push({ file: f, solid: 0, pts: pts.slice(0, h) }, { file: f, solid: 1, pts: pts.slice(h) }); } });
}
console.log('parts', parts.length, parts.map((p) => p.file.split('_')[0] + ':' + p.pts.length / 3).join(' '));
const asm = await pointsByProduct(path.join(dir, 'ASSEMBLY_band.step'));
console.log('assembly solids', asm.length, 'sec', (Date.now() - t0) / 1000);
const out = [];
asm.forEach((s, i) => {
  let best = null;
  for (const p of parts) { if (p.pts.length !== s.pts.length) continue; const f = rigidFit(p.pts, s.pts); if (!best || f.err < best.f.err) best = { p, f }; }
  if (!best) { console.log(i, 'NO MATCH', s.pts.length / 3); return; }
  const { R, t, err, det } = best.f;
  out.push({ i, file: best.p.file, solid: best.p.solid, R, t, err });
  console.log(String(i).padStart(3), best.p.file.padEnd(36), 'err', err.toExponential(1), 'det', det.toFixed(3), 't', t.map((v) => v.toFixed(2).padStart(7)).join(''), 'Ryz', R[1][1].toFixed(3), R[1][2].toFixed(3), 'Rxx', R[0][0].toFixed(2));
});
fs.writeFileSync(process.argv[3], JSON.stringify(out));

