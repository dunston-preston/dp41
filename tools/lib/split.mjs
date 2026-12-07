// Splits a large STEP assembly (one self-contained block per solid) into smaller STEP files that fit in memory.
import fs from 'fs'; import path from 'path'; import readline from 'readline';

export async function splitAssembly(file, outDir, maxBytes = 24e6) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (f.startsWith('chunk_')) fs.unlinkSync(path.join(outDir, f));
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'latin1', highWaterMark: 1 << 22 }), crlfDelay: Infinity });
  const pre = []; let block = null, seenRoot = false, inData = false;
  const chunks = []; let cur = null, curBytes = 0, n = 0;
  const open = () => { const p = path.join(outDir, 'chunk_' + String(chunks.length).padStart(3, '0') + '.step'); cur = fs.openSync(p, 'w'); fs.writeSync(cur, pre.join('\n') + '\n'); curBytes = 0; chunks.push({ file: p, solids: 0 }); };
  const close = () => { if (cur !== null) { fs.writeSync(cur, 'ENDSEC;\nEND-ISO-10303-21;\n'); fs.closeSync(cur); cur = null; } };
  const flush = () => {
    if (!block) return;
    const text = block.join('\n') + '\n';
    if (cur === null || (curBytes + text.length > maxBytes && curBytes > 0)) { close(); open(); }
    fs.writeSync(cur, text); curBytes += text.length; chunks[chunks.length - 1].solids++; n++; block = null;
  };
  for await (const line of rl) {
    if (!inData) { pre.push(line); if (line.startsWith('DATA;')) inData = true; continue; }
    if (line.startsWith('ENDSEC;')) break;
    if (/^#\d+ = SHAPE_DEFINITION_REPRESENTATION\(/.test(line)) {
      if (!seenRoot) { seenRoot = true; pre.push(line); continue; }
      flush(); block = [line]; continue;
    }
    if (block) block.push(line); else pre.push(line);
  }
  flush(); close();
  return { chunks, solids: n };
}
