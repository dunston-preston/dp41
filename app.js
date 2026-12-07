// DP-41 viewer. Loads model/dp41.glb (made by tools/build.mjs from the manufacturing files) and dresses it
// with the looks in config/colorways.json. Units are millimetres: x toward the crown, y toward 12 o'clock, z toward the crystal.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from './vendor/n8ao/N8AO.js';

const $ = (s) => document.querySelector(s);
const hash = new URLSearchParams(location.hash.slice(1));
const S = { cw: hash.get('cw') || 'leadership', env: hash.get('env') || 'studio', view: hash.get('view') || 'hero', open: +(hash.get('open') || 0), explode: +(hash.get('explode') || 0),
  lume: hash.get('lume') === '1', live: hash.get('live') === '1', backdrop: hash.get('backdrop') === '1', spin: false, rot: +(hash.get('rot') || 0), time: hash.get('time') || '10:09:36' };
if (hash.get('ui') === '0') document.body.classList.add('noui');
const cur = { open: S.open, explode: S.explode, lume: S.lume ? 1 : 0 };   // animated values that ease toward S

/* ---------- renderer, camera ---------- */
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
const COARSE = matchMedia('(pointer: coarse)').matches;
let PR = +(hash.get('pr') || 0) || (COARSE ? Math.min(devicePixelRatio, 2) : Math.min(Math.max(devicePixelRatio, 2), 2.5));   // desktop draws every pixel at least 4 times over for clean edges
renderer.setPixelRatio(PR); renderer.setClearColor(0xffffff, 0);
renderer.toneMapping = THREE.NeutralToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
// soft contact shading where parts meet (between links, under the bezel); add #ao=0 to the address to switch it off
let composer = null, aoPass = null;
function setupAO() {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  aoPass = new N8AOPass(scene, camera, 4, 4); const c = aoPass.configuration; c.aoRadius = 2.6; c.distanceFalloff = 1; c.intensity = 2.6; c.gammaCorrection = false; c.halfRes = false; aoPass.setQualityMode('Medium');
  composer.addPass(aoPass); composer.addPass(new OutputPass()); composer.addPass(new SMAAPass(4, 4));
}
const camera = new THREE.PerspectiveCamera(26, 1, 2, 3000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 30; controls.maxDistance = 600; controls.rotateSpeed = 0.8; controls.zoomSpeed = 0.9;
const root = new THREE.Group(); scene.add(root);
const VIEWS = {
  hero: { label: 'Angle', p: [66, -30, 150], t: [0, 0, -18] }, front: { label: 'Front', p: [0, 0, 185], t: [0, 0, -20] }, dial: { label: 'Dial', p: [10, -16, 92], t: [0, 0, 0] },
  side: { label: 'Side', p: [190, 0, -22], t: [0, 0, -24] }, back: { label: 'Back', p: [-52, 112, -118], t: [0, 0, -28] }, clasp: { label: 'Clasp', p: [-48, -32, -170], t: [0, 0, -40] },
};
let camAnim = null;
function goView(id, instant) {
  const v = VIEWS[id] || VIEWS.hero; S.view = id;
  if (instant) { camera.position.set(...v.p); controls.target.set(...v.t); controls.update(); return; }
  camAnim = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...v.p), t1: new THREE.Vector3(...v.t) };
}
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  const ui = !document.body.classList.contains('noui'), wide = w > 760;
  if (ui && wide) camera.setViewOffset(w, h, 150, 0, w, h); else if (ui) camera.setViewOffset(w, h, 0, h * 0.14, w, h); else camera.clearViewOffset();
  camera.fov = wide ? 26 : 34; camera.updateProjectionMatrix();
}
if (hash.get('ao') !== '0') { try { setupAO(); } catch (e) { console.warn('[dp] contact shading off: ' + e.message); composer = null; } }
addEventListener('resize', resize); resize();

/* ---------- brushing textures (drawn once, shared) ---------- */
function rnd(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
function brushTex(kind) {
  const n = kind === 'lin' ? 1024 : 2048, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), r = rnd(kind.length * 7919 + 13);
  g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, n, n);
  if (kind === 'lin') for (let i = 0; i < 9000; i++) { const y = r() * n, x = r() * n, l = n * (0.15 + r() * 0.9), v = r() > 0.5 ? 255 : 60; g.fillStyle = `rgba(${v},${v},${v},${0.05 + r() * 0.2})`; const hgt = r() > 0.85 ? 2 : 1; g.fillRect(x, y, l, hgt); g.fillRect(x - n, y, l, hgt); }
  else if (kind === 'circ') for (let i = 0; i < 5200; i++) { const rr = Math.sqrt(r()) * n * 0.72, a = r() * 6.283, l = 0.6 + r() * 5.6, v = r() > 0.5 ? 255 : 60; g.strokeStyle = `rgba(${v},${v},${v},${0.05 + r() * 0.2})`; g.lineWidth = 0.6 + r() * 1.2; g.beginPath(); g.arc(n / 2, n / 2, rr, a, a + l); g.stroke(); }
  else for (let i = 0; i < 5200; i++) { const a = r() * 6.283, r0 = r() * n * 0.3, v = r() > 0.5 ? 255 : 60; g.strokeStyle = `rgba(${v},${v},${v},${0.04 + r() * 0.16})`; g.lineWidth = 0.6 + r() * 1.6; g.beginPath(); g.moveTo(n / 2 + Math.cos(a) * r0, n / 2 + Math.sin(a) * r0); g.lineTo(n / 2 + Math.cos(a) * n, n / 2 + Math.sin(a) * n); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.flipY = false; return t;
}
const TEX = {}; const tex = (k) => (TEX[k] = TEX[k] || brushTex(k));

// Brushed metal, done properly. Brushing is thousands of fine parallel scratches. Each scratch is smooth along its length and
// steep across it, so the surface mirrors the surroundings into a thin fan of directions across the scratches. This traces that
// fan through the real environment for every pixel, which is what makes a sunburst show its light and dark wedges and makes them
// move with the light. Each scratch also sits at a slightly different tilt (taken from the brushing texture), which gives the fine rays.
const FAN_GLSL = `
#if defined( USE_ENVMAP ) && defined( USE_ANISOTROPY )
uniform float dpTilt;
vec3 dpFanRadiance( in vec3 viewDir, in vec3 normal, in float roughness, in vec3 grooveAxis, in float anisotropy ) {
  #ifdef ENVMAP_TYPE_CUBE_UV
    vec3 B = normalize( grooveAxis - normal * dot( grooveAxis, normal ) );
    vec3 T = cross( B, normal );
    float aT = mix( roughness * roughness, 1.0, anisotropy * anisotropy );
    float span = min( 1.25, atan( 3.2 * aT ) );
    float tilt = 0.0;
    #ifdef USE_ROUGHNESSMAP
      tilt = ( texture2D( roughnessMap, vRoughnessMapUv ).g - 0.77 ) * dpTilt;
    #endif
    float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
    float sRough = max( roughness, sqrt( 1.3 * span / float( DP_FAN ) ) );
    vec3 sum = vec3( 0.0 ); float wsum = 0.0;
    for ( int i = 0; i < DP_FAN; i ++ ) {
      float th = ( ( float( i ) + 0.5 + jit ) / float( DP_FAN ) * 2.0 - 1.0 ) * span;
      float m = tan( th ) / aT, c = cos( th );
      float w = 1.0 / ( c * c * pow( 1.0 + m * m, 1.5 ) );
      float a = th + tilt;
      vec3 n = cos( a ) * normal + sin( a ) * T;
      vec3 R = reflect( - viewDir, n );
      wsum += w;
      if ( dot( R, normal ) > 0.0 ) sum += w * textureCubeUV( envMap, envMapRotation * inverseTransformDirection( R, viewMatrix ), sRough ).rgb;
    }
    return sum / max( wsum, 1e-4 ) * envMapIntensity;
  #else
    return vec3( 0.0 );
  #endif
}
#endif
`;
const FAN_SAMPLES = COARSE ? 20 : 36;
function fanShader(m) {
  m.userData.dpTilt = { value: 0.42 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.dpTilt = m.userData.dpTilt;
    sh.fragmentShader = '#define DP_FAN ' + FAN_SAMPLES + '\n' + sh.fragmentShader
      .replace('#include <roughnessmap_pars_fragment>', '#include <roughnessmap_pars_fragment>\n' + FAN_GLSL)
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('getIBLAnisotropyRadiance', 'dpFanRadiance'));
  };
  m.customProgramCacheKey = () => 'dpfan' + FAN_SAMPLES;
}
/* ---------- materials ---------- */
let LOOK = null; const MAT = {};
function material(name) {
  if (MAT[name]) return MAT[name];
  let m;
  if (name === 'sapphire') m = new THREE.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: 0, ior: 1.77, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });   // adds only its reflections
  if (name === 'sapphire') {   // the person looking at the watch blocks the light coming from straight behind them, so the crystal shows their dark outline there, not the room
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float dpSelf = smoothstep( 0.90, 0.985, dot( reflect( - geometryViewDir, geometryNormal ), geometryViewDir ) );\noutgoingLight *= 1.0 - 0.92 * dpSelf;\n#include <opaque_fragment>'); };
    m.customProgramCacheKey = () => 'dpglass';
  }  if (name === 'sapphire') { /* done above */ } else if (name === 'sapphire_tint') m = new THREE.MeshBasicMaterial({ color: 0x8fa3b3, transparent: true, opacity: 0.07, depthWrite: false });   // the faint body of the glass
  else { m = new THREE.MeshPhysicalMaterial({ color: 0xcccccc, metalness: 1, roughness: 0.3 });
    if (name.startsWith('decal_')) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -4; } }
  if (m.isMeshPhysicalMaterial && !name.startsWith('sapphire')) fanShader(m);
  m.name = name; return (MAT[name] = m);
}
function applyLook() {
  const cw = LOOK.colorways[S.cw] || LOOK.colorways.leadership;
  for (const [name, m] of Object.entries(MAT)) {
    if (name.startsWith('sapphire')) continue;
    const p = { ...(LOOK.base[name] || {}), ...(cw.set[name] || {}) };
    m.color.set(p.c || '#cccccc'); m.metalness = p.m ?? 1; m.roughness = p.r ?? 0.3;
    if (p.tex) { m.roughnessMap = tex(p.tex); m.roughness = Math.min(1, (p.r ?? 0.2) / 0.77); m.anisotropy = p.an ?? 0; m.anisotropyRotation = Math.PI / 2; if (m.userData.dpTilt) m.userData.dpTilt.value = p.tilt ?? 0.42; } else { m.roughnessMap = null; m.anisotropy = 0; }
    m.clearcoat = p.cc || 0; m.clearcoatRoughness = 0.03;
    if (p.glow) { m.emissive.set(p.glow); m.emissiveIntensity = 0; m.userData.glow = true; }
    m.needsUpdate = true;
  }
  $('#sub').textContent = cw.label + ' · ' + cw.sub;
  for (const d of decals) if (typeof d.art === 'object') setDecalArt(d, d.art[S.cw] || Object.values(d.art)[0]);
}

/* ---------- printed / laser artwork ---------- */
const decals = [], artCache = {};
async function artTexture(url, vb) {
  if (artCache[url]) return artCache[url];
  let svg = await (await fetch(url)).text();
  const k = Math.min(2048 / vb[2], 2048 / vb[3], 220), w = Math.max(64, Math.round(vb[2] * k)), h = Math.max(64, Math.round(vb[3] * k));
  svg = svg.replace(/<svg\b/, `<svg width="${w}" height="${h}"`);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), a = d.data; for (let i = 0; i < a.length; i += 4) { a[i] = a[i + 1] = a[i + 2] = 255; } g.putImageData(d, 0, 0);   // keep only the shape; the ink colour comes from the material
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return (artCache[url] = t);
}
async function setDecalArt(d, url) { try { const t = await artTexture(url, d.viewBox); const m = material('decal_' + d.kind); m.map = t; m.needsUpdate = true; } catch (e) { console.warn('[dp] artwork missing: ' + url); material('decal_' + d.kind).visible = false; } }

/* ---------- lighting environments ---------- */
const envCache = {}; const rgbe = new RGBELoader();
// The default "Studio" is a light tent drawn in code: a bright wrap-around sweep, soft boxes above and to the sides, and a few black flags that give polished steel its dark edges.
function studioEnv() {
  const s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 d; float lobe(vec3 n, vec3 dir, float k){ return exp(k * (dot(n, normalize(dir)) - 1.0)); }
      void main(){ vec3 n = normalize(d);
        float v = mix(0.11, 0.22, smoothstep(-0.5, 0.15, n.y));          // grey table below, mid-grey walls
        v *= 1.0 - 0.6 * lobe(n, vec3(0.0, -1.0, 0.15), 3.0);              // the table falls off to dark right underneath
        v += 1.5 * lobe(n, vec3(0.1, 0.92, 0.38), 7.0);                    // broad diffuser above and in front
        v += 0.9 * lobe(n, vec3(-0.85, 0.3, 0.3), 9.0);                   // glow from the left
        v += 0.7 * lobe(n, vec3(0.7, 0.25, -0.6), 7.0);                   // glow from behind right
        gl_FragColor = vec4(vec3(v) * vec3(1.0, 1.0, 1.02), 1.0); }` }));
  s.add(sky);
  const panel = (w, h, pos, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); return m; };
  panel(15, 8, [0, 16, 6], 7);                    // soft box overhead
  panel(3.5, 15, [-17, 4, 6], 5);                 // tall strip, left
  panel(3, 13, [17, 5, 0], 3.5);                  // strip, right
  panel(14, 4, [0, 7, -17], 4);                   // rim light from behind
  for (const p of [[-10, 1, 14, 2.2, 13], [11, 0, 13, 2.2, 12], [-17, -3, -5, 5, 10], [17, -4, -7, 5, 10], [-3, 12, 12, 1.2, 9]]) panel(p[3], p[4], [p[0], p[1], p[2]], 0.01);   // black flags
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0.012, 1, 200); pm.dispose();
  studioScene = s;
  return rt.texture;
}
let studioScene = null;
// What you see behind the watch when "Show surroundings" is on: a full-size 8K picture of the same place that lights the watch
// (the lighting file itself is too small to look at directly). Loaded only when asked for.
const bgCache = {}, bgReady = {};
function backdropFor(sc) {
  if (bgCache[sc.id]) return bgCache[sc.id];
  if (sc.file === 'builtin:studio') return (bgCache[sc.id] = Promise.resolve(null));   // the studio tent has no photo; it is shown softly out of focus, like a real seamless backdrop
  const url = sc.bg || sc.file.replace('env/', 'env/bg/').replace(/\.hdr$/, '.jpg');
  return (bgCache[sc.id] = new THREE.ImageLoader().loadAsync(url).then((img) => {
    const max = Math.min(renderer.capabilities.maxTextureSize, COARSE ? 4096 : 8192); let src = img;
    if (img.width > max) { src = document.createElement('canvas'); src.width = max; src.height = max / 2; src.getContext('2d').drawImage(img, 0, 0, max, max / 2); }
    const t = new THREE.Texture(src); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }).catch(() => null));
}
async function setEnv(id) {
  const sc = LOOK.scenes.find((s) => s.id === id) || LOOK.scenes[0]; S.env = sc.id;
  if (!envCache[sc.id]) envCache[sc.id] = sc.file === 'builtin:studio' ? Promise.resolve(studioEnv()) : rgbe.loadAsync(sc.file).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; return t; });
  const t = await envCache[sc.id]; if (S.env !== sc.id) return;
  scene.environment = t; scene.userData.scene = sc; applyBackdrop();
}
function applyBackdrop() {
  const sc = scene.userData.scene; if (!sc) return;
  const dark = cur.lume > 0.5;
  if (S.backdrop && !dark) {
    const id = sc.id, sharp = bgReady[id];
    if (sharp === undefined) backdropFor(sc).then((t) => { bgReady[id] = t; if (scene.userData.scene && scene.userData.scene.id === id) applyBackdrop(); });
    if (sharp) { scene.background = sharp; scene.backgroundBlurriness = 0; scene.backgroundIntensity = (sc.bgGain || 1) / sc.exposure; }
    else { scene.background = scene.environment; scene.backgroundBlurriness = sc.file === 'builtin:studio' ? 0.05 : 0.1; scene.backgroundIntensity = 1; }   // soft stand-in until the picture arrives
  } else scene.background = null;
  const a = THREE.MathUtils.degToRad((sc.rot || 0) + S.rot); scene.environmentRotation.set(0, a, 0); scene.backgroundRotation.set(0, a, 0);
  document.body.classList.toggle('dark', dark);
}

/* ---------- model ---------- */
let MAN = null; const N = {};       // N[name] = { obj, rest, info, ex:[x,y,z] explode direction, pose }
const M4 = () => new THREE.Matrix4(); const _a = M4(), _b = M4(), _c = M4();
const HEAD_EX = { 'C12.01': 32, 'C12.02': 27, 'C11': 21, 'C12.04': 16, 'C12.03': 12, 'C24.01': 9, 'C24.02': 8, 'C22.02': 6.8, 'C21.01': 6.6, 'C23': 5.8, 'C22.01': 4.8, 'C20.03': 3.8, 'C24.03': 2.6, 'C20.01': 1.5, 'C10': 0, 'C14.01': -9, 'MOVEMENT': -23, 'C13.01': -42, 'C13.02': -52 };
const rig = {};
function setupRig() {
  const R = MAN.rig;
  for (const hn of ['h12', 'h6']) {
    const H = R[hn], J = H.joints, n = J.length - 1, L = [0], th = [0];
    for (let k = 1; k <= n; k++) { L[k] = Math.hypot(J[k][0] - J[k - 1][0], J[k][1] - J[k - 1][1]); th[k] = Math.atan2(J[k][1] - J[k - 1][1], J[k][0] - J[k - 1][0]); }
    rig[hn] = { H, J, n, L, th, dir: 1 };
    const d0 = Math.abs(J[n][0]), test = poseHalf(rig[hn], 0.01); rig[hn].dir = Math.abs(test.J[n][0]) > d0 ? 1 : -1;
  }
  const C = R.clasp, yz = (p) => [p[0], p[1]]; const A = yz(C.A), B = yz(C.B), X = yz(C.X), Y = yz(C.Y);
  const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]), ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  const out = [C.frame.Z[1], C.frame.Z[2]];
  rig.clasp = { C, A, B, X, Y, l1: len(A, X), l2: len(X, Y), l3: len(Y, B), a1: ang(A, X), a2: ang(X, Y), a3: ang(Y, B), out };
  const u = [(B[0] - X[0]), (B[1] - X[1])], side = (u[0] * (Y[1] - X[1]) - u[1] * (Y[0] - X[0]));   // which side of the X-B line pin Y sits on when shut
  rig.clasp.side = Math.sign(side) || 1;
  const t1 = rig.clasp.a1 + 0.01, x1 = [A[0] + Math.cos(t1) * rig.clasp.l1, A[1] + Math.sin(t1) * rig.clasp.l1];
  rig.clasp.dir = ((x1[0] - X[0]) * out[0] + (x1[1] - X[1]) * out[1]) > 0 ? 1 : -1;
  rig.D0 = len(A, B);
}
function poseHalf(h, g) {      // every joint of one half opens by the angle g
  const J = [h.J[0]], th = [0];
  for (let k = 1; k <= h.n; k++) { th[k] = h.th[k] + h.dir * g * k; J[k] = [J[k - 1][0] + h.L[k] * Math.cos(th[k]), J[k - 1][1] + h.L[k] * Math.sin(th[k])]; }
  return { J, th };
}
function place(name, p0, p1, da) {   // rigid move in the y-z plane: point p0 goes to p1, turned by da
  const o = N[name]; if (!o) return; o.pose = [p0[0], p0[1], p1[0], p1[1], da];
}
function solvePose(open) {
  const e = open * open * (3 - 2 * open);
  // 1. how far the two halves must swing apart so the clasp pins end up the wanted distance apart
  const target = rig.D0 + 27 * e; let lo = 0, hi = 0.09, P12, P6;
  for (let i = 0; i < 26; i++) { const g = (lo + hi) / 2; P12 = poseHalf(rig.h12, g); P6 = poseHalf(rig.h6, g); const A = P12.J[rig.h12.n], B = P6.J[rig.h6.n]; if (Math.hypot(A[0] - B[0], A[1] - B[1]) < target) lo = g; else hi = g; }
  if (e === 0) { P12 = poseHalf(rig.h12, 0); P6 = poseHalf(rig.h6, 0); }
  for (const [h, P] of [[rig.h12, P12], [rig.h6, P6]]) {
    const mid = (J, k) => [(J[k - 1][0] + J[k][0]) / 2, (J[k - 1][1] + J[k][1]) / 2];
    for (let k = 1; k <= h.n; k++) for (const nm of h.H.rows[k - 1] || []) place(nm, mid(h.J, k), mid(P.J, k), P.th[k] - h.th[k]);
    for (let k = 1; k < h.n; k++) for (const nm of h.H.flanks[k - 1] || []) place(nm, h.J[k], P.J[k], (P.th[k] - h.th[k] + P.th[k + 1] - h.th[k + 1]) / 2);
    h.H.pins.forEach((nm, k) => { const r = Math.max(1, k); place(nm, h.J[k], P.J[k], P.th[r] - h.th[r]); });
  }
  // 2. the three clasp leaves between pin A (12 h half) and pin B (6 h half)
  const c = rig.clasp, A1 = P12.J[rig.h12.n], B1 = P6.J[rig.h6.n];
  const base = Math.atan2(B1[1] - A1[1], B1[0] - A1[0]) - Math.atan2(c.B[1] - c.A[1], c.B[0] - c.A[0]);
  const t1 = c.a1 + base + c.dir * 0.5 * e, X1 = [A1[0] + c.l1 * Math.cos(t1), A1[1] + c.l1 * Math.sin(t1)];
  let dx = B1[0] - X1[0], dy = B1[1] - X1[1], d = Math.hypot(dx, dy); d = Math.min(Math.max(d, Math.abs(c.l2 - c.l3) + 1e-4), c.l2 + c.l3 - 1e-4); const ux = dx / (Math.hypot(dx, dy) || 1), uy = dy / (Math.hypot(dx, dy) || 1);
  const a = (c.l2 * c.l2 - c.l3 * c.l3 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, c.l2 * c.l2 - a * a));
  const Y1 = [X1[0] + a * ux - c.side * hh * uy, X1[1] + a * uy + c.side * hh * ux];
  const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  for (const nm of c.C.inner) place(nm, c.A, A1, t1 - c.a1);
  for (const nm of c.C.blade) place(nm, c.X, X1, ang(X1, Y1) - c.a2);
  for (const nm of c.C.cover) place(nm, c.Y, Y1, ang(Y1, B1) - c.a3);
}
function handAngles() {
  let h, m, s;
  if (S.live) { const d = new Date(); s = d.getSeconds() + d.getMilliseconds() / 1000; m = d.getMinutes() + s / 60; h = (d.getHours() % 12) + m / 60; }
  else { const p = S.time.split(':').map(Number); s = p[2] || 0; m = (p[1] || 0) + s / 60; h = ((p[0] || 0) % 12) + m / 60; }
  return { hour: Math.PI / 2 - (h / 12) * Math.PI * 2, minute: Math.PI / 2 - (m / 60) * Math.PI * 2, seconds: -(s / 60) * Math.PI * 2 };
}
function updateModel() {
  solvePose(cur.open); const ha = handAngles(), e = cur.explode;
  for (const o of Object.values(N)) {
    const m = o.obj.matrix; m.copy(o.rest);
    if (o.info.spin) { const c = o.info.spin === 'seconds' ? MAN.anchors.seconds : MAN.anchors.hands; _a.makeTranslation(c[0], c[1], 0); _b.makeRotationZ(ha[o.info.spin]); _c.makeTranslation(-c[0], -c[1], 0); m.premultiply(_c).premultiply(_b).premultiply(_a); }
    if (o.pose) { const p = o.pose; _a.makeTranslation(0, -p[0], -p[1]); _b.makeRotationX(p[4]); _c.makeTranslation(0, p[2], p[3]); m.premultiply(_a).premultiply(_b).premultiply(_c); }
    if (e > 0.0005) { _a.makeTranslation(o.ex[0] * e, o.ex[1] * e, o.ex[2] * e); m.premultiply(_a); }
    o.obj.matrixWorldNeedsUpdate = true;
  }
  if (movement) { movement.group.position.set(0, 0, HEAD_EX.MOVEMENT * e); movement.update && movement.update(performance.now() / 1000, S.live); }
}
function explodeDir(name, info) {
  if (info.group === 'head') { if (info.id === 'C14.02') return [14, 0, 0]; return [0, 0, HEAD_EX[info.id] ?? 0]; }
  const R = MAN.rig, c = R.centre, sx = /_a$/.test(name) ? 1 : /_b$/.test(name) ? -1 : 0;
  const radial = (p, k) => { const dy = p[0] - c[0], dz = p[1] - c[1], l = Math.hypot(dy, dz) || 1; return [dy / l * k, dz / l * k]; };
  if (info.group === 'band') {
    const H = R[info.half], sgn = H.sign;
    if (info.id === 'B10') return [0, sgn * 7, -2]; if (info.id === 'B14.19') return [0, sgn * 3.5, -6];
    const J = H.joints; let p, x = 0;
    if (info.row) { p = [(J[info.row - 1][0] + J[info.row][0]) / 2, (J[info.row - 1][1] + J[info.row][1]) / 2]; x = sx * sgn * 3.2; } else { p = J[info.joint]; x = info.id === 'B14' ? 15 : sx * sgn * 1.4; }
    const r = radial(p, 11); return [x, r[0] + sgn * 5, r[1] - 2];
  }
  const o = [R.clasp.frame.Z[1], R.clasp.frame.Z[2]], k = R.clasp.cover.includes(name) ? 30 : R.clasp.blade.includes(name) ? 21 : 13;
  return [/small_pin|clasp_pin/.test(name) ? 14 : 0, o[0] * k, o[1] * k - 2];
}

let movement = null; const glass = [];
async function loadModel(onProgress) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const [gltf, man, look] = await Promise.all([loader.loadAsync('model/dp41.glb?v=' + Date.now(), (e) => e.total && onProgress(e.loaded / e.total)), fetch('model/manifest.json?v=' + Date.now()).then((r) => r.json()), fetch('config/colorways.json?v=' + Date.now()).then((r) => r.json())]);
  MAN = man; LOOK = look;
  for (const obj of [...gltf.scene.children]) {
    const name = obj.userData.name || obj.name, info = MAN.nodes[name]; if (!info) continue;
    root.add(obj); obj.updateMatrix(); obj.matrixAutoUpdate = false;
    obj.traverse((m) => { if (m.isMesh) { m.material = material(m.material.name); m.userData.part = name; if (m.material.name === 'sapphire') { m.renderOrder = 5; glass.push(m); } if (info.decal) m.renderOrder = 2; } });
    for (const m of glass.splice(0)) { const t = new THREE.Mesh(m.geometry, material('sapphire_tint')); t.renderOrder = 4; t.userData.part = name; t.matrixAutoUpdate = false; t.matrix.copy(m.matrix); m.parent.add(t); }
    N[name] = { obj, rest: obj.matrix.clone(), info, ex: [0, 0, 0], pose: null };
  }
  for (const [name, o] of Object.entries(N)) o.ex = explodeDir(name, o.info);
  for (const d of MAN.decals) { decals.push(d); if (typeof d.art === 'string') await setDecalArt(d, d.art); }
  setupRig(); applyLook();
  try { const mod = await import('./movement.js?v=' + Date.now()); movement = mod.buildMovement(THREE, { renderer }); root.add(movement.group); movement.group.traverse((m) => { if (m.isMesh) m.userData.part = '__movement'; }); } catch (e) { console.warn('[dp] movement not loaded: ' + e.message); }
}

/* ---------- interface ---------- */
function seg(el, items, get, set) {
  el.innerHTML = ''; for (const it of items) { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = it.id; if (it.swatch) { const s = document.createElement('i'); s.className = 'sw'; s.style.background = it.swatch; b.append(s); } b.append(it.label); b.onclick = () => { set(it.id); paint(); }; el.append(b); }
  const paint = () => el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === get())); paint(); return paint;
}
function toggle(id, key, fn) { const b = $(id); const paint = () => b.setAttribute('aria-pressed', !!S[key]); b.onclick = () => { S[key] = !S[key]; paint(); fn && fn(); }; b.closest('.row').onclick = (e) => { if (e.target !== b) b.click(); }; paint(); return paint; }
function range(id, fn) { const r = $(id); const paint = () => r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min)) * 100 + '%'); r.oninput = () => { paint(); fn(+r.value); }; paint(); return paint; }
function buildUI() {
  seg($('#cw'), Object.entries(LOOK.colorways).map(([id, c]) => ({ id, label: c.label, swatch: c.swatch })), () => S.cw, (v) => { S.cw = v; applyLook(); });
  seg($('#env'), LOOK.scenes, () => S.env, (v) => setEnv(v));
  const pv = seg($('#view'), Object.entries(VIEWS).map(([id, v]) => ({ id, label: v.label })), () => S.view, (v) => goView(v));
  controls.addEventListener('start', () => { S.view = ''; pv(); camAnim = null; });
  $('#explode').value = S.explode * 100; range('#explode', (v) => { S.explode = v / 100; $('#exv').textContent = v + '%'; });
  $('#rot').value = S.rot; range('#rot', (v) => { S.rot = v; applyBackdrop(); });
  S.clasp = S.open > 0.5; toggle('#clasp', 'clasp', () => { S.open = S.clasp ? 1 : 0; if (S.clasp && S.view !== 'clasp') { goView('clasp'); pv(); } });
  toggle('#live', 'live'); toggle('#lume', 'lume'); toggle('#backdrop', 'backdrop', applyBackdrop); toggle('#spin', 'spin', () => { controls.autoRotate = S.spin; controls.autoRotateSpeed = 1.2; });
  $('#shot').onclick = photo; $('#full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
  $('#reset').onclick = () => { history.replaceState(null, '', location.pathname + location.search); location.reload(); };
  $('#menu').onclick = () => document.body.classList.toggle('shut');
  // click a part to name it
  const ray = new THREE.Raycaster(), tip = $('#tip'); let down = null, hideT = 0;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const v = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(v, camera);
    const hit = ray.intersectObject(root, true).find((h) => h.object.visible && !h.object.material.name.startsWith('sapphire')); tip.classList.remove('on'); if (!hit) return;
    const part = hit.object.userData.part, info = part === '__movement' ? { label: 'Miyota 82S5 automatic movement', id: 'Cal. 82S5' } : MAN.nodes[part]; if (!info) return;
    tip.querySelector('b').textContent = info.label; tip.querySelector('span').textContent = 'Part ' + info.id;
    tip.style.left = Math.min(innerWidth - 250, e.clientX + 14) + 'px'; tip.style.top = Math.max(10, e.clientY - 56) + 'px'; tip.classList.add('on'); clearTimeout(hideT); hideT = setTimeout(() => tip.classList.remove('on'), 3200);
  });
}
function photo() {
  if (composer) composer.render(); else renderer.render(scene, camera);
  const cv = document.createElement('canvas'); cv.width = canvas.width; cv.height = canvas.height; const g = cv.getContext('2d');
  g.fillStyle = cur.lume > 0.5 ? '#0b0c0e' : '#ffffff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(canvas, 0, 0);
  const a = document.createElement('a'); a.download = `DP-41 ${S.cw} ${S.env}.png`; a.href = cv.toDataURL('image/png'); a.click();
}

/* ---------- frame loop ---------- */
let last = performance.now(), slow = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; const k = 1 - Math.exp(-dt * 5);
  cur.open += (S.open - cur.open) * (1 - Math.exp(-dt * 3.2)); cur.explode += (S.explode - cur.explode) * k; const l0 = cur.lume; cur.lume += ((S.lume ? 1 : 0) - cur.lume) * k;
  if (Math.abs(S.open - cur.open) < 0.0005) cur.open = S.open;
  if (camAnim) { camAnim.t = Math.min(1, camAnim.t + dt / 1.1); const e = camAnim.t * camAnim.t * (3 - 2 * camAnim.t); camera.position.lerpVectors(camAnim.p0, camAnim.p1, e); controls.target.lerpVectors(camAnim.t0, camAnim.t1, e); if (camAnim.t >= 1) camAnim = null; }
  controls.update();
  if (MAN) {
    updateModel();
    const sc = scene.userData.scene; if (sc) { renderer.toneMappingExposure = sc.exposure * (1 - 0.45 * cur.lume); scene.environmentIntensity = 1 - 0.965 * cur.lume; }
    for (const m of Object.values(MAT)) if (m.userData.glow) m.emissiveIntensity = cur.lume * 2.4; if (MAT.sapphire_tint) MAT.sapphire_tint.opacity = 0.07 * (1 - cur.lume);
    if ((l0 > 0.5) !== (cur.lume > 0.5)) applyBackdrop();
  }
  if (composer) composer.render(); else renderer.render(scene, camera);
  // if this computer cannot keep up at full sharpness, step the sharpness down rather than stutter
  if (window.__dpReady && !hash.get('pr')) { slow = dt > 0.045 ? slow + 1 : Math.max(0, slow - 2); if (slow > 45 && PR > 1) { PR = Math.max(1, PR - 0.5); renderer.setPixelRatio(PR); resize(); slow = 0; } }
  requestAnimationFrame(frame);
}

(async () => {
  goView(S.view, true);
  if (hash.get('cam')) { const c = hash.get('cam').split(',').map(Number); camera.position.set(c[0], c[1], c[2]); controls.target.set(c[3] || 0, c[4] || 0, c[5] || 0); controls.update(); }
  try {
    await loadModel((p) => $('#loadp').style.setProperty('--p', Math.round(p * 80) + '%'));
    $('#loadt').textContent = 'Setting up the lighting…'; $('#loadp').style.setProperty('--p', '90%');
    await setEnv(S.env); buildUI(); requestAnimationFrame(frame);
    requestAnimationFrame(() => requestAnimationFrame(() => { $('#load').classList.add('off'); window.__dpReady = true; }));
  } catch (e) { console.error(e); $('#loadt').textContent = 'Could not load the model. If you opened this file directly, use PREVIEW.bat instead.'; window.__dpReady = true; }
})();
if (hash.get('dbg') === 'n') scene.overrideMaterial = new THREE.MeshNormalMaterial();   // test view: surface directions as colours
window.__dpInfo =() => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, parts: Object.keys(N).length });
window.__dp = { S, cur, N, rig, scene, camera, controls, goView };
