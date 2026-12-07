// Test screenshots of the viewer.  node tools/shot.mjs <out.png> "<hash, e.g. cw=courage&view=dial>" [width] [height] [waitMs]
import puppeteer from 'puppeteer-core'; import { serve } from './serve.mjs';
const [out, hash = '', w = '1400', h = '900', wait = '1500'] = process.argv.slice(2);
const srv = await serve(5199);
const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: 'new',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`] });
const page = await browser.newPage(); await page.setViewport({ width: +w, height: +h, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning' || /^\[dp\]/.test(m.text())) errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => errs.push('failed: ' + r.url()));
await page.goto('http://127.0.0.1:5199/index.html#' + hash, { waitUntil: 'load' });
try { await page.waitForFunction('window.__dpReady === true', { timeout: 90000 }); } catch (e) { errs.push('never became ready'); }
await new Promise((r) => setTimeout(r, +wait));
await page.screenshot({ path: out });
const info = await page.evaluate('window.__dpInfo ? window.__dpInfo() : null');
if (info) console.log(JSON.stringify(info));
if (errs.length) console.log(errs.slice(0, 25).join('\n'));
await browser.close(); srv.close();
