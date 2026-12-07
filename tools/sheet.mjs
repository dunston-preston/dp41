// Contact sheet of several viewer states in one picture: node tools/sheet.mjs out.png cols w h "hash1" "hash2" ...
import puppeteer from 'puppeteer-core'; import { serve } from './serve.mjs';
const [out, cols, w, h, ...hashes] = process.argv.slice(2);
const srv = await serve(5198);
const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'] });
const page = await browser.newPage(); await page.setViewport({ width: +w, height: +h, deviceScaleFactor: 1 });
const errs = new Set(); page.on('pageerror', (e) => errs.add('pageerror: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.add(m.text()); });
const shots = [];
for (const hs of hashes) {
  await page.goto('about:blank'); await page.goto('http://127.0.0.1:5198/index.html#ui=0&' + hs, { waitUntil: 'load' });
  try { await page.waitForFunction('window.__dpReady === true', { timeout: 90000 }); } catch (e) { errs.add('not ready: ' + hs); }
  await new Promise((r) => setTimeout(r, /open=|explode=/.test(hs) ? 300 : 900));
  shots.push([hs, await page.screenshot({ encoding: 'base64' })]);
}
await page.setViewport({ width: +w * +cols, height: +h * Math.ceil(shots.length / +cols), deviceScaleFactor: 1 });
await page.setContent('<body style="margin:0;display:grid;grid-template-columns:repeat(' + cols + ',' + w + 'px);font:11px sans-serif">' + shots.map(([hs, b]) => `<div style="position:relative;height:${h}px"><img src="data:image/png;base64,${b}"><span style="position:absolute;left:4px;top:2px;background:#fff8">${hs}</span></div>`).join('') + '</body>');
await page.screenshot({ path: out });
if (errs.size) console.log([...errs].slice(0, 12).join('\n'));
await browser.close(); srv.close();
