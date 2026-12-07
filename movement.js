// Miyota 82S5 automatic movement, modelled from its casing drawing (mm; z = 0 is the dial seat, the back is at about z = -5).
// Brought over from the investor-deck model, with rounded edges, grain that affects the reflections, and moving parts.
export function buildMovement(THREE, opts = {}) {
  const g = new THREE.Group(); g.name = 'movement_82S5';
  let seed = 82005; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const maxAniso = opts.renderer ? opts.renderer.capabilities.getMaxAnisotropy() : 8; const live = {};
  const TAU = Math.PI*2, PI = Math.PI, BX = -3.461, BY = -5.912, QX = 3.748, QY = -4.621;
  const tex = (draw, size, per) => { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1/per, 1/per); t.offset.set(.5, .5); t.anisotropy = maxAniso; return t; };
  /* bead-blasted nickel: fine random grain */
  const frostDraw = (lo, hi) => (x, n) => { const im = x.createImageData(n, n); for(let i=0;i<n*n;i++){ const v = lo + rand()*(hi-lo); im.data[i*4] = v; im.data[i*4+1] = v; im.data[i*4+2] = v*.985; im.data[i*4+3] = 255; } x.putImageData(im, 0, 0); };
  const frost = tex(frostDraw(176, 246), 512, 26), grit = tex(frostDraw(120, 235), 512, 13);
  /* Geneva stripes, laid diagonally as on the bridges and rotor */
  const stripeDraw = (x, n) => { x.fillStyle = '#c8c8c4'; x.fillRect(0,0,n,n); x.save(); x.translate(n/2, n/2); x.rotate(.62); const w = n/13; for(let i=-12;i<12;i++){ const gr = x.createLinearGradient(i*w,0,i*w+w,0); gr.addColorStop(0,'#a2a29e'); gr.addColorStop(.45,'#e9e9e5'); gr.addColorStop(1,'#a2a29e'); x.fillStyle = gr; x.fillRect(i*w,-n,w+1,n*2); } x.restore(); };
  const stripes = tex(stripeDraw, 1024, 26);
  /* rotor plate: stripes plus the engraving, drawn mirrored so it reads correctly from the caseback side */
  const rotorTex = tex((x, n) => {
    stripeDraw(x, n); x.translate(n, 0); x.scale(-1, 1);
    const k = n/26, P = (sx, y) => [ (sx/26 + .5)*n, (.5 - y/26)*n ]; x.fillStyle = '#17171a'; x.textBaseline = 'alphabetic';
    const line = (s, sx, y, len, px, wt) => { x.font = wt + ' ' + px + 'px Arial, Helvetica, sans-serif'; const p = P(sx, y); x.fillText(s, p[0], p[1], len*k); };
    line('TWENTY-ONE  21JEWELS', -9.5, -1.28, 8.5, 58, '600'); line('MIYOTA', 3.9, -1.3, 4.3, 78, '700'); line('JAPAN', 1.55, -1.32, 1.9, 46, '600'); line('CWMJ', -.95, -2.78, 1.9, 46, '600');
  }, 2048, 26);
  const metal = (r,gg,b,rough,o) => Object.assign(new THREE.MeshPhysicalMaterial({ color:new THREE.Color(r,gg,b), metalness:1, roughness:rough }), o||{});
  const mPlate = metal(.92,.92,.9,.62,{ map:frost, bumpMap:frost, bumpScale:.22, roughnessMap:frost }), mBridge = metal(1,1,.98,.42,{ map:stripes, roughnessMap:stripes, clearcoat:.15 }), mRotor = metal(1,1,.98,.42,{ map:rotorTex, roughnessMap:stripes }),
        mGrit = metal(.86,.86,.85,.72,{ map:grit, bumpMap:grit, bumpScale:.45, roughnessMap:grit }), mSteel = metal(.6,.62,.64,.12), mSatin = metal(.6,.61,.62,.3), mLever = metal(.42,.43,.45,.26),
        mDark = metal(.1,.1,.12,.4), mScrew = metal(.78,.8,.83,.07), mBrass = metal(.8,.56,.24,.3), mBlue = metal(.16,.2,.42,.22), mGold = metal(.9,.6,.22,.22);
  const gem = (r,gg,b) => { const m = new THREE.MeshPhysicalMaterial({ color:new THREE.Color(r,gg,b), metalness:0, roughness:.06, clearcoat:1 }); m.emissive.setRGB(r*.22, gg*.22, b*.22); return m; };
  const mRuby = gem(.42,.02,.2), mRed = gem(.8,.02,.03);
  let tgt = g;
  const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x||0, y||0, z||0); m.castShadow = m.receiveShadow = true; tgt.add(m); return m; };
  const disc = (r, zTop, h, mat, x, y, seg) => put(new THREE.CylinderGeometry(r, r, h, seg||32).rotateX(PI/2), mat, x, y, zTop - h/2);
  const slab = (shape, zTop, h, mat, bevel) => put(new THREE.ExtrudeGeometry(shape, { depth:h, bevelEnabled:!!bevel, bevelThickness:bevel||0, bevelSize:bevel||0, bevelSegments:bevel ? 3 : 1, curveSegments:48 }), mat, 0, 0, zTop - h);
  const circ = (x,y,r) => new THREE.Shape().absarc(x,y,r,0,TAU,false);
  const hole = (x,y,r) => new THREE.Path().absarc(x,y,r,0,TAU,true);
  const band = (T, r0, r1, a0, a1) => { const s = new T(); s.absarc(0,0,r1,a0,a1,false); s.absarc(0,0,r0,a1,a0,true); return s; };
  const poly = (pts) => { const s = new THREE.Shape(); pts.forEach((p,i) => i ? s.lineTo(p[0],p[1]) : s.moveTo(p[0],p[1])); return s; };
  /* outline wrapped around a counter-clockwise list of circles [x, y, r] */
  const hull = (cs) => { const s = new THREE.Shape(), n = cs.length; cs.forEach((c,i) => { const p = cs[(i+n-1)%n], q = cs[(i+1)%n]; s.absarc(c[0], c[1], c[2], Math.atan2(c[1]-p[1], c[0]-p[0]) - PI/2, Math.atan2(q[1]-c[1], q[0]-c[0]) - PI/2, false); }); return s; };
  /* a smooth strip of the given width that follows a list of points: the shape of the slim bridges and levers */
  const ribbon = (raw, w) => { const pts = raw.length > 2 ? new THREE.CatmullRomCurve3(raw.map(p => new THREE.Vector3(p[0],p[1],0))).getPoints(raw.length*7).map(v => [v.x, v.y]) : raw, n = pts.length, L = [], R = [];
    pts.forEach((p,i) => { const a = pts[Math.max(0,i-1)], b = pts[Math.min(n-1,i+1)]; let dx = b[0]-a[0], dy = b[1]-a[1]; const l = Math.hypot(dx,dy)||1; dx /= l; dy /= l; L.push([p[0]-dy*w/2, p[1]+dx*w/2]); R.push([p[0]+dy*w/2, p[1]-dx*w/2]); });
    return poly(R.concat(L.reverse())); };
  const gear = (r, n, h, mat, x, y, zTop, spokes) => {
    const s = new THREE.Shape(), d = Math.min(.26, r*.12), w = TAU/n;
    for(let i=0;i<n;i++){ const a = i*w; [[r-d,a],[r,a+w*.22],[r,a+w*.5],[r-d,a+w*.72]].forEach((p,k) => { const X = p[0]*Math.cos(p[1]), Y = p[0]*Math.sin(p[1]); (i===0 && k===0) ? s.moveTo(X,Y) : s.lineTo(X,Y); }); }
    for(let k=0;k<(spokes||0);k++) s.holes.push(band(THREE.Path, r*.3, r*.72, k/spokes*TAU + .2, (k+1)/spokes*TAU - .2));
    return put(new THREE.ExtrudeGeometry(s, { depth:h, bevelEnabled:false, curveSegments:8 }), mat, x, y, zTop - h);
  };
  /* dir 1 = head faces the dial, -1 = head faces the caseback; zFace is the surface it sits in */
  const screw = (x, y, zFace, dir, r) => { r = r || .55; const hd = put(new THREE.LatheGeometry([[0, .14], [r * .86, .14], [r, .06], [r, -.14], [0, -.14]].map((p) => new THREE.Vector2(p[0], p[1] * dir)), 28).rotateX(PI/2), mScrew, x, y, (dir > 0 ? zFace + .06 : zFace + .22) - .14); hd.material.side = THREE.DoubleSide; const sl = put(new THREE.BoxGeometry(r*1.7, .15, .06), mDark, x, y, zFace + dir*.045); sl.rotation.z = (x*7.3 + y*3.1) % PI; };
  const jewel = (x, y, zFace, dir, rc, mat) => { rc = rc || .5; disc(rc, dir > 0 ? zFace + .04 : zFace + .08, .12, mat || mSteel, x, y, 24); disc(rc*.6, dir > 0 ? zFace + .07 : zFace + .05, .12, mRuby, x, y, 20); };

  /* main plate: frosted nickel, notched rim, the open-heart cutout over balance and escapement, and its drilled holes */
  const notches = [[101,4.5,1],[56,5,.9],[137.5,5,1],[219,9,1.45],[284,5,1],[322,9,1.3],[0,6,.5]];
  const rim = []; for(let d=0; d<360; d+=1.5){ let r = 12.8; notches.forEach(nc => { const u = ((d - nc[0] + 540) % 360 - 180)/nc[1]; if(Math.abs(u) < 1) r -= nc[2]*Math.sqrt(1 - u*u); }); rim.push([r*Math.cos(d*PI/180), r*Math.sin(d*PI/180)]); }
  const plate = poly(rim);
  plate.holes.push(hull([[BX,BY,4.45],[1.6,-7.4,1.9],[3,-5.6,1.7],[-.6,-3.4,1.9]]));
  [[-11.3,-.2,1.1],[4.5,8.5,1.25],[-4.4,9.4,.45],[-6.2,8.8,.5],[-8.4,6.9,.45],[-7.5,4.9,.4],[-5.1,6.5,.6],[-10.8,5.3,.4],[-10.4,2.7,.45],[-8.5,-3.3,.45],[-9.9,-4.5,.4],[-9.6,-6.3,.45],
   [-1.6,6.7,.3],[1.8,5.8,.35],[3.5,5.6,.3],[-4,-10.9,.35],[-1.7,-10.9,.3],[.6,-11.2,.5],[2.7,-10.8,.35],[5.5,-10.9,.3],[8.9,8.2,.35],[10.9,-4.6,.35]].forEach(h => plate.holes.push(hole(h[0],h[1],h[2])));
  slab(plate, 0, 1.3, mPlate, .05);
  const wall = circ(0,0,12.75); wall.holes.push(hole(0,0,11.7)); slab(wall, -1.3, 1.75, mPlate);
  const flange = circ(0,0,13); flange.holes.push(hole(0,0,12.7)); slab(flange, -1.6, .7, mPlate);
  /* milled rings in the plate */
  [[-7.3,.9,2],[-7.3,.9,1.2],[4.5,8.5,1.6],[0,0,3.1]].forEach(c => put(new THREE.RingGeometry(c[2]-.04, c[2]+.04, 48), mDark, c[0], c[1], .012));

  /* dial side, centre: hour wheel, cannon pinion and minute wheel */
  gear(2, 40, .16, mSatin, 0, 0, .08); disc(.78, .4, .5, mSteel, 0, 0, 28); disc(.46, .78, .8, mSteel, 0, 0, 20);
  gear(1.1, 22, .14, mSatin, 2.5, 3.1, .07); gear(.45, 10, .2, mSteel, 1.2, 4.2, .1);
  /* dial side: the long three-arm bridge, the short upper bridge and the slim lever, in satin steel with their screws and jewels */
  slab(ribbon([[-6.4,3.6],[-4.4,3.7],[-2.7,2.3],[-1.9,.4],[-1.4,-1.3],[.2,-2.1],[2.2,-2.5],[3.8,-2.5],[4.9,-.4]], 1.5), .09, .26, mSatin, .03);
  disc(.95, .11, .28, mSatin, -6.4, 3.6); disc(.95, .11, .28, mSatin, 4.9, -.4); screw(-6.4, 3.6, .11, 1, .5); screw(4.9, -.4, .11, 1, .5);
  jewel(-4.4, 3.7, .09, 1, .5); jewel(2.2, -2.5, .09, 1, .5); disc(.22, .1, .05, mDark, 3.8, -2.5, 12);
  slab(ribbon([[-.4,3.5],[.9,3],[1.4,1.9]], 1.4), .09, .26, mSatin, .03); disc(.9, .11, .28, mSatin, -.4, 3.5); screw(-.4, 3.5, .11, 1, .5);
  slab(ribbon([[-9.3,-2.9],[-5,-2.2],[-2.4,-1.6]], .8), .09, .2, mSatin, .02); disc(.75, .11, .22, mSatin, -9.3, -2.9); screw(-9.3, -2.9, .11, 1, .45);
  jewel(-3.8, -.5, 0, 1, .45); disc(.7, .1, .14, mSatin, -6.5, -.4, 20); disc(.3, .26, .3, mSteel, -6.5, -.4, 12); disc(.5, .08, .1, mSatin, -7.4, 1.4, 20); disc(.26, .2, .22, mSteel, -7.4, 1.4, 12);
  /* dial side, keyless works at 3 o'clock: setting-lever spring plate, setting lever, yoke, winding pinion and clutch on the stem */
  slab(poly([[7.6,7.2],[9.6,7.5],[11.6,4.7],[12.3,2.2],[12.4,-2.5],[11.3,-2.9],[11,.6],[9.6,2],[8.9,5],[7.8,5.6]]), .09, .22, mSatin, .03);
  screw(10.2, 5.1, .09, 1, .7); screw(11.2, 3.3, .09, 1, .42); disc(.45, .12, .06, mSteel, 8.9, 6.6, 16);
  slab(poly([[8.6,-1],[11.6,-1.4],[12.2,-2.9],[9.8,-4],[8.8,-2.8]]), .07, .2, mLever, .02); disc(.3, .12, .08, mSteel, 11.2, -2.4, 12);
  slab(ribbon([[7.2,-3.2],[7.5,-6],[7,-8.4],[6.7,-10.1]], 1.3), .09, .24, mLever, .03); screw(6.7, -9.6, .09, 1, .75); disc(.28, .12, .06, mSteel, 7.4, -6.2, 12);
  put(new THREE.CylinderGeometry(.9, .9, 1.5, 18).rotateZ(PI/2), mBrass, 6.6, -.2, -.5); put(new THREE.CylinderGeometry(.72, .72, 1.3, 14).rotateZ(PI/2), mSteel, 8.3, -.2, -.42);
  put(new THREE.CylinderGeometry(.34, .34, 3.4, 12).rotateZ(PI/2), mSteel, 10.6, -.2, -.22);
  screw(2.165, -11.86, 0, 1, .4); screw(-7.065, 9.8, 0, 1, .4);

  /* the open heart. One steel bridge crosses the cutout: it carries the balance's lower shock jewel in a gold setting and the small-seconds arbor at its far end */
  slab(ribbon([[-8,-7.4],[-5.6,-6.7],[BX,BY],[-.6,-6.6],[1.2,-6.4],[2.7,-5.5],[QX,QY],[5.3,-3.6]], 1.3), .1, .5, mSatin, .03);
  disc(1.3, .12, .5, mSatin, BX, BY); disc(1, .2, .12, mGold, BX, BY); disc(.52, .25, .12, mRuby, BX, BY, 24);
  disc(.6, .12, .4, mSatin, QX, QY, 20); disc(.12, .44, 3.3, mSteel, QX, QY, 10); jewel(-.6, -6.6, .1, 1, .42);
  const bw = circ(0,0,4.3); for(let k=0;k<3;k++) bw.holes.push(band(THREE.Path, 1, 3.5, k/3*TAU + .3, (k+1)/3*TAU - .3));
  live.balance = put(new THREE.ExtrudeGeometry(bw, { depth:.45, bevelEnabled:true, bevelThickness:.06, bevelSize:.06, bevelSegments:3, curveSegments:64 }), mGold, BX, BY, -1.25); live.balance.rotation.z = .85;
  disc(.22, -.3, 3.5, mSteel, BX, BY, 12);
  const sp = []; for(let i=0;i<=420;i++){ const t = i/420, a = t*TAU*10, r = .65 + t*2.3; sp.push(new THREE.Vector3(r*Math.cos(a), r*Math.sin(a), 0)); }
  live.spring = put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sp), 900, .03, 5, false), mBlue, BX, BY, -1.75);
  /* escapement beside the balance: escape wheel, pallet fork with its two red stones, and the brass fourth wheel above */
  live.escape = gear(1.3, 15, .14, mSteel, 1.5, -5.9, -1.5, 5);
  slab(ribbon([[-.5,-5.7],[-.7,-7.1],[-.5,-8.4]], .34), -1.42, .14, mSteel); slab(ribbon([[-.7,-7.1],[-2,-6.6]], .26), -1.42, .14, mSteel);
  put(new THREE.BoxGeometry(.5, .2, .22), mRed, -.42, -5.62, -1.45); put(new THREE.BoxGeometry(.5, .2, .22), mRed, -.42, -8.46, -1.45); disc(.2, -1.3, .14, mRuby, -.7, -7.1, 12);
  live.fourth = gear(2.2, 48, .18, mBrass, -.9, -3.5, -1.5, 5);

  /* going train and barrel, between the plate and the bridges */
  disc(5.3, -1.35, 1.5, mSatin, -5, 5, 64); gear(5.55, 76, .3, mSatin, -5, 5, -1.95);
  live.centre = gear(3.7, 60, .2, mBrass, 0, 0, -2.25, 5); live.third = gear(2.9, 54, .2, mBrass, 5.6, -.4, -2.5, 5); live.seconds = gear(2.4, 48, .18, mBrass, QX, QY, -2.2, 5);
  disc(.5, -1.3, 1.9, mSteel, 0, 0, 16);

  /* back: striped barrel bridge, train bridge and balance cock, with jewels in steel settings and slotted screws */
  const bb = new THREE.Shape(); bb.absarc(0,0,12.45,-.14,PI+.2,false); bb.lineTo(-6.2,-3.4); bb.lineTo(-3.2,-1.2); bb.lineTo(2.6,-1.9); bb.lineTo(5.2,-.6);
  slab(bb, -3.05, .9, mBridge, .05);
  screw(-9.8, 3.2, -3.95, -1); screw(9.6, 3.6, -3.95, -1); screw(0, 10.9, -3.95, -1); screw(-8.6, -1.6, -3.95, -1, .45); screw(6.2, 9, -3.95, -1, .45);
  disc(1.3, -3.9, .2, mSteel, -5, 5, 28);
  [[7.4,7.2],[-1.6,7.6],[3.3,3.6],[5.4,5.6],[-2.9,3.1],[4.7,1.2]].forEach(j => jewel(j[0], j[1], -3.95, -1, .5));
  slab(band(THREE.Shape, 3.4, 12.4, -1.5, -.45), -3.12, .85, mBridge, .05);
  jewel(QX, QY, -3.97, -1, .55); jewel(1.5, -5.9, -3.97, -1, .45); jewel(6.6, -1.9, -3.97, -1, .5); screw(9.6, -6.2, -3.97, -1); screw(4.4, -10.6, -3.97, -1);
  slab(hull([[BX,BY,1.7],[-9.7,-7.2,2.1]]), -3.1, .85, mBridge, .05); screw(-10, -7.5, -3.95, -1);
  disc(1.15, -3.87, .16, mSteel, BX, BY, 28); disc(.6, -3.92, .16, mRuby, BX, BY, 24);
  slab(hull([[BX,BY,1.3],[BX+2.7,BY-2.3,.28]]), -3.97, .1, mSteel); slab(hull([[BX,BY,1.25],[BX-1.3,BY+2.6,.22]]), -4.08, .08, mSteel);
  [-.5,-.25,0,.25,.5].forEach(a => { const m = put(new THREE.BoxGeometry(.07, .42, .03), mDark, -7.1 + a*1.6, -8.6 - Math.abs(a)*.5, -3.96); m.rotation.z = a*.5; });

  /* automatic winding: reduction wheels, the bearing, and the rotor. Its outer weight is frosted; the plate is striped, cut out in a D, and engraved */
  gear(1.7, 30, .15, mBrass, 3.6, 5.2, -3.99, 4); gear(1.2, 22, .15, mBrass, 6.1, 3.3, -3.99);
  disc(2.4, -3.95, .45, mSatin, 0, 0, 40);
  const rot = new THREE.Group(); rot.rotation.z = -.5; g.add(rot); tgt = rot;
  slab(band(THREE.Shape, 9.35, 11.65, PI, TAU), -4.45, 1.14, mGrit, .06);
  const rp = new THREE.Shape(); rp.absarc(0,0,9.45,PI,TAU,false);
  const win = new THREE.Path(); win.absarc(0,0,8.1,PI+.211,TAU-.211,false); win.lineTo(2.83,-1.7); win.absarc(0,0,3.3,-.541,-PI+.541,true); rp.holes.push(win);
  slab(rp, -4.45, .32, mRotor, .03);
  disc(1.9, -4.72, .2, mSatin, 0, 0, 36); disc(1.3, -4.8, .2, mSteel, 0, 0, 28); put(new THREE.BoxGeometry(2.3, .22, .08), mDark, 0, 0, -5.0).rotation.z = .2;
  tgt = g;

  /* setting stem toward the crown */
  put(new THREE.CylinderGeometry(.45, .45, 4.6, 16).rotateZ(PI/2), mSteel, 13.6, 0, -2.52);
  // moving parts: the balance swings six beats a second (21,600 an hour), the escape wheel steps with it, the train creeps, the rotor sways
  const update = (t) => {
    const b = Math.sin(t * TAU * 3) * 2.3; live.balance.rotation.z = .85 + b; live.spring.rotation.z = b * .5; const k = 1 + Math.sin(t * TAU * 3) * .05; live.spring.scale.set(k, k, 1);
    live.escape.rotation.z = -Math.floor(t * 6) / 30 * TAU; live.fourth.rotation.z = (t / 60) * TAU; live.seconds.rotation.z = -(t / 60) * TAU; live.third.rotation.z = (t / 480) * TAU; live.centre.rotation.z = -(t / 3600) * TAU;
    rot.rotation.z = -.5 + Math.sin(t * .55) * .3 + Math.sin(t * .23) * .12;
  };
  g.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = false; });
  return { group: g, update };
}