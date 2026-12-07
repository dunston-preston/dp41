// Makes the sharp backdrop pictures (env/bg/*.jpg) from full-size Poly Haven tonemapped JPGs placed in env/bg.dl.
import fs from 'fs'; import path from 'path'; import sharp from 'sharp';
const src = 'env/bg.dl', out = 'env/bg'; fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src)) {
  const m = await sharp(path.join(src, f), { limitInputPixels: false }).metadata();
  const w = Math.min(8192, m.width);
  const o = await sharp(path.join(src, f), { limitInputPixels: false }).resize(w, w / 2, { kernel: 'lanczos3' }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(out, f));
  console.log(f, m.width + 'x' + m.height, '->', w, Math.round(o.size / 1024) + ' KB');
}
