// Purl, in 3D. One canvas covers the page and she walks between the places marked data-purl.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import gsap from 'gsap';
import { YARN, bandRows, paint } from './knit.js';

const AROUND = 96, ROW = 0.034, MAX_ROWS = 52, SW = 14, SH = 12, HEM = 3;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const plain = (hex, n) => Array.from({ length: n }, () => Array(AROUND).fill(hex));

function sweaterRows(bands) {
  const yoke = plain(YARN.red, 14).map((r, y) => r.map((c, x) => {
    if (y < 2) return YARN.white;
    const k = (x + 4) % 8, d = Math.abs(k - 4);
    if (y >= 4 && y <= 8 && d === 8 - y) return YARN.white;
    if (y === 10) return x % 2 ? YARN.gold : c;
    if (y === 12) return x % 4 < 2 ? YARN.green : YARN.white;
    return c;
  }));
  const all = [...yoke, ...bandRows('tree', AROUND), ...bands.slice(-2).flatMap((b) => bandRows(b, AROUND))];
  return { rows: all, end: all.length + HEM };
}

function profile(n) {
  // Points down the sweater, evenly spaced along its length so every stitch is the same size.
  const curve = new THREE.SplineCurve([[0.25, 1.62], [0.34, 1.57], [0.49, 1.42], [0.545, 1.2], [0.6, 0.95], [0.625, 0.75], [0.615, 0.55], [0.64, 0.3], [0.69, 0.02], [0.72, -0.12]].map(([x, y]) => new THREE.Vector2(x, y)));
  return curve.getSpacedPoints(n);
}

export function createPurl(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
  camera.position.set(0, 0, 12);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight(0xfff2e2, 2.3); key.position.set(-3, 5, 6); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(0xffb3d4, 1.1); rim.position.set(4, 3, -3);
  scene.add(key, key.target, rim, new THREE.HemisphereLight(0xffffff, 0xffd9c2, 0.55));

  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); scene.add(root);
  const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.7, ...o });
  const wool = (o) => mat(0xffffff, { roughness: 0.95, sheen: 0.12, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff), ...o });
  const mesh = (geo, m, parent, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; parent.add(q); return q; };
  const skin = mat(0x9a5b3a, { roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffa07a) }), ink = mat(0x1a1512, { roughness: 0.2, clearcoat: 1 });
  const tex = (cols, rows, rx, ry) => {
    const c = document.createElement('canvas'); c.width = cols * SW; c.height = rows.length * SH; paint(c.getContext('2d'), rows, SW, SH);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t;
  };
  const stripes = (a, b, n = 4, rx = 3, ry = 4) => tex(8, [...Array(n * 2)].map((_, i) => Array(8).fill(i < n ? a : b)), rx, ry);

  // Long johns under the sweater. You see them when it unravels.
  const johns = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff6ea'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#ff8fb8';
    for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) { g.save(); g.translate(x * 57 + (y % 2) * 28, 26 + y * 52); g.rotate(-Math.PI / 4); g.fillRect(-7, -7, 14, 14); g.beginPath(); g.arc(0, -7, 7, 0, 7); g.arc(7, 0, 7, 0, 7); g.fill(); g.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; })();
  mesh(new THREE.LatheGeometry(profile(40).filter((p) => p.y > 0.38).map((p) => new THREE.Vector2(p.x - 0.045, p.y)).concat(new THREE.Vector2(0.001, 0.36)), 48), mat(0xffffff, { map: johns, roughness: 0.9, side: THREE.DoubleSide }), body);

  // The sweater.
  const pts = profile(MAX_ROWS), geo = new THREE.LatheGeometry(pts, 96, -Math.PI);
  { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i)); }
  const sc = document.createElement('canvas'); sc.width = AROUND * SW; sc.height = MAX_ROWS * SH;
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; st.flipY = false; st.anisotropy = 8; st.wrapS = THREE.RepeatWrapping;
  const uEnd = { value: 0 };
  const knitMat = wool({ map: st, side: THREE.DoubleSide, bumpMap: st, bumpScale: 1.6 });
  knitMat.onBeforeCompile = (s) => {
    s.uniforms.uEnd = uEnd;
    s.fragmentShader = `uniform float uEnd;\n${s.fragmentShader}`.replace('#include <map_fragment>', `
      float kRow = vMapUv.y * ${MAX_ROWS.toFixed(1)}; float kLast = floor(uEnd);
      float kLimit = kLast + step(fract(vMapUv.x), fract(uEnd));
      if (kRow > kLimit) discard;
      #include <map_fragment>
      if (kRow > kLimit - ${HEM.toFixed(1)}) { float rib = step(.5, fract(vMapUv.x * ${(AROUND / 4).toFixed(1)})); diffuseColor.rgb = mix(vec3(.72,.02,.03), vec3(.42,.0,.015), rib) * (.55 + .6 * diffuseColor.g + .25 * sin(kRow * 6.283)); diffuseColor.rgb = max(diffuseColor.rgb, vec3(.2,.0,.01)); }
      if (!gl_FrontFacing) diffuseColor.rgb *= .45;`);
  };
  const sweater = mesh(geo, knitMat, body); sweater.receiveShadow = true;
  mesh(new THREE.TorusGeometry(0.25, 0.062, 14, 40), wool({ map: stripes(YARN.white, YARN.red, 1, 14, 1) }), body, 0, 1.63, 0).rotation.x = Math.PI / 2;

  // Legs, striped stockings and curly shoes.
  const sock = wool({ map: stripes(YARN.green, YARN.white, 3, 2, 2) }), shoe = mat(0x7a5af0, { roughness: 0.35, clearcoat: 0.6 }), gold = mat(0xffb71b, { roughness: 0.25, metalness: 0.7 });
  const legs = [-1, 1].map((s) => {
    const L = new THREE.Group(); L.position.set(s * 0.24, 0.5, 0); body.add(L);
    mesh(new THREE.CapsuleGeometry(0.135, 0.42, 6, 18), sock, L, 0, -0.22, 0);
    const f = mesh(new THREE.SphereGeometry(0.19, 24, 18), shoe, L, 0, -0.52, 0.08); f.scale.set(0.95, 0.62, 1.45);
    const t = mesh(new THREE.TorusGeometry(0.075, 0.045, 12, 24, Math.PI * 1.2), shoe, L, 0, -0.49, 0.36); t.rotation.set(0, -Math.PI / 2, 0); t.rotation.z = -1.1;
    mesh(new THREE.SphereGeometry(0.042, 16, 12), gold, L, 0, -0.41, 0.34); return L;
  });

  // Arms with a shoulder and an elbow.
  const sleeve = wool({ map: stripes(YARN.red, YARN.white, 3, 3, 1.6) }), mitt = wool({ color: 0x0c7a4a });
  const arms = [-1, 1].map((s) => {
    const A = new THREE.Group(), E = new THREE.Group(); A.position.set(s * 0.47, 1.36, 0.02); body.add(A);
    mesh(new THREE.CapsuleGeometry(0.125, 0.3, 6, 18), sleeve, A, 0, -0.2, 0); E.position.y = -0.4; A.add(E);
    mesh(new THREE.CapsuleGeometry(0.115, 0.26, 6, 18), sleeve, E, 0, -0.16, 0);
    mesh(new THREE.TorusGeometry(0.105, 0.04, 10, 24), wool({ color: 0xffffff }), E, 0, -0.33, 0).rotation.x = Math.PI / 2;
    const h = mesh(new THREE.SphereGeometry(0.135, 20, 16), mitt, E, 0, -0.45, 0); h.scale.set(0.9, 1.1, 0.8);
    mesh(new THREE.SphereGeometry(0.06, 14, 12), mitt, E, -s * 0.1, -0.4, 0.05); return { s, A, E, h };
  });

  // Head.
  const head = new THREE.Group(); head.position.set(0, 1.72, 0.02); body.add(head);
  const skull = mesh(new THREE.SphereGeometry(0.5, 48, 36), skin, head, 0, 0.4, 0); skull.scale.set(1.06, 0.94, 0.95);
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.ConeGeometry(0.15, 0.46, 24), skin, head, s * 0.66, 0.42, -0.02); e.rotation.set(0, 0, -s * 1.28); e.scale.z = 0.42;
    mesh(new THREE.SphereGeometry(0.24, 24, 18), mat(0x2a1712, { roughness: 0.9, sheen: 1, sheenColor: new THREE.Color(0x7a4a3a) }), head, s * 0.47, 0.13, -0.14);
    mesh(new THREE.SphereGeometry(0.045, 12, 10), gold, head, s * 0.8, 0.27, 0.0);
    const c = mesh(new THREE.SphereGeometry(0.1, 20, 14), mat(0xf0607f, { transparent: true, opacity: 0.55 }), head, s * 0.32, 0.27, 0.385); c.scale.set(1.1, 0.75, 0.32); c.castShadow = false;
  }
  mesh(new THREE.SphereGeometry(0.095, 24, 18), mat(0xb4623f, { roughness: 0.4 }), head, 0, 0.35, 0.5);
  const eyes = [-1, 1].map((s) => {
    const G = new THREE.Group(); G.position.set(s * 0.185, 0.47, 0.42); G.rotation.y = s * 0.3; head.add(G);
    const w = mesh(new THREE.SphereGeometry(0.112, 24, 18), mat(0xffffff, { roughness: 0.15, clearcoat: 1 }), G); w.scale.set(0.95, 1.12, 0.45); w.castShadow = false;
    const p = mesh(new THREE.SphereGeometry(0.062, 20, 16), ink, G, 0, 0, 0.036); p.scale.set(1, 1.15, 0.45); p.castShadow = false;
    const g = mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), p, 0.022, 0.026, 0.056); g.castShadow = false;
    const r = mesh(new THREE.TorusGeometry(0.152, 0.019, 10, 40), mat(0xffb71b, { roughness: 0.25, clearcoat: 1 }), G, 0, 0, 0.05); r.scale.set(1.08, 1, 1); r.castShadow = false;
    const b = mesh(new THREE.CapsuleGeometry(0.02, 0.13, 4, 10), mat(0x2a1712), G, 0, 0.21, 0.045); b.rotation.z = Math.PI / 2; b.castShadow = false;
    return { G, w, p, b, s };
  });
  mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.08, 8), gold, head, 0, 0.49, 0.5).rotation.z = Math.PI / 2;
  const mouth = mesh(new THREE.TorusGeometry(0.11, 0.021, 10, 28, Math.PI), mat(0x4a1420), head, 0, 0.23, 0.45); mouth.rotation.set(-0.25, 0, Math.PI); mouth.castShadow = false;
  const gasp = mesh(new THREE.SphereGeometry(0.075, 20, 16), mat(0x4a1420), head, 0, 0.19, 0.445); gasp.scale.set(0.001, 0.001, 0.3); gasp.castShadow = false;

  // Hat, brim and a bobble on a spring.
  const hat = new THREE.Group(); hat.position.set(0, 0.68, -0.03); hat.rotation.x = -0.1; head.add(hat);
  const hatPts = [[0.47, 0], [0.44, 0.16], [0.34, 0.36], [0.2, 0.56], [0.09, 0.7], [0.001, 0.75]].map(([x, y]) => new THREE.Vector2(x, y));
  mesh(new THREE.LatheGeometry(new THREE.SplineCurve(hatPts).getPoints(26), 48), wool({ map: tex(12, [...bandRows('heart', 12).slice(0, 11)], 5, 1.5) }), hat);
  const brim = mesh(new THREE.TorusGeometry(0.455, 0.1, 18, 60), wool({ map: tex(6, plain(YARN.white, 3).map((r) => r.slice(0, 6)), 14, 2) }), hat, 0, 0.01, 0); brim.rotation.x = Math.PI / 2;
  const tip = new THREE.Group(); tip.position.set(0, 0.7, 0); hat.add(tip);
  const bobble = new THREE.Group(); tip.add(bobble); const fluff = wool({ color: 0xffffff });
  for (let i = 0; i < 46; i++) { const v = new THREE.Vector3().setFromSphericalCoords(0.13, Math.acos(1 - 2 * (i + 0.5) / 46), i * 2.39996); mesh(new THREE.SphereGeometry(0.052, 8, 6), fluff, bobble, v.x, v.y + 0.09, v.z).castShadow = i % 3 === 0; }

  // A telephone handset, in her hand while she works.
  const handset = new THREE.Group(); arms[1].E.add(handset); handset.position.set(-0.06, -0.6, 0.03); handset.rotation.set(0, 0, 0.12); handset.scale.setScalar(0.001);
  const bake = mat(0xe9dcc0, { roughness: 0.35, clearcoat: 0.4 });
  const bar = mesh(new THREE.CapsuleGeometry(0.05, 0.34, 6, 14), bake, handset); bar.castShadow = false;
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.1, 24), bake, handset, -0.06, s * 0.19, 0).rotation.z = Math.PI / 2;

  // The loose end of the yarn.
  const yarnMat = wool({ color: 0xe0252f }); let yarn = null; const pull = { on: 0 };
  function drawYarn(t) {
    if (yarn) { yarn.geometry.dispose(); body.remove(yarn); yarn = null; }
    const r = Math.min(MAX_ROWS - 1, uEnd.value), p = pts[Math.floor(r)]; if (!p) return;
    const active = pull.on > 0.02, a = active ? fractAngle() : 0.55, x = Math.sin(a) * p.x, z = Math.cos(a) * p.x;
    const sway = Math.sin(t * 1.6) * 0.03, L = active ? 1.5 : 0.24;
    const c = new THREE.CatmullRomCurve3([[x, p.y + 0.01, z], [x + 0.05 + sway, p.y - L * 0.35, z + 0.07], [x + (active ? 0.9 : 0.02) * pull.on + 0.06 - sway, p.y - L * 0.7, z + 0.09], [x + (active ? 2.6 : 0) * pull.on + 0.1 + sway * 2, p.y - L, z + 0.1]].map((v) => new THREE.Vector3(...v)));
    yarn = new THREE.Mesh(new THREE.TubeGeometry(c, 20, 0.013, 6), yarnMat); yarn.castShadow = true; body.add(yarn);
  }
  const fractAngle = () => (uEnd.value % 1) * Math.PI * 2 - Math.PI;

  const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.ShadowMaterial({ opacity: 0.13 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.14; floor.receiveShadow = true; root.add(floor);

  // ---- behaviour ----
  let bands = [], mood = 'idle';
  const pose = { la: 0.32, lz: -0.1, lf: 0, lx: 0, ra: 0.32, rz: -0.1, rf: 0, rx: 0, tilt: 0, nod: 0, turn: 0, brow: 0, smile: 1, gasp: 0, hop: 0, squash: 0, phone: 0, look: 1, shake: 0 };
  const POSES = {
    idle: { la: 0.32, lz: -0.1, lf: 0, lx: 0, ra: 0.32, rz: -0.1, rf: 0, rx: 0, tilt: 0, nod: 0, brow: 0, smile: 1, gasp: 0, phone: 0, look: 1, shake: 0 },
    alarm: { la: 1.2, lz: 2.5, lf: 0.55, lx: 0.25, ra: 1.2, rz: 2.5, rf: 0.55, rx: 0.25, tilt: 0, nod: -0.08, brow: 1, smile: 0, gasp: 1, phone: 0, look: 1, shake: 1 },
    thinking: { la: 0.35, lz: -0.75, lf: 0.35, lx: 1.1, ra: 1.05, rz: 2.15, rf: 0.12, rx: 0, tilt: -0.13, nod: 0.04, brow: 0.35, smile: 0.35, gasp: 0, phone: 1, look: 0.3, shake: 0 },
    offer: { la: 0.6, lz: 0.35, lf: 0.35, lx: 0.9, ra: 0.6, rz: 0.35, rf: 0.35, rx: 0.9, tilt: -0.08, nod: 0.06, brow: 0.25, smile: 1, gasp: 0, phone: 0, look: 1, shake: 0 },
    joy: { la: 2.6, lz: 0.25, lf: 0, lx: 0, ra: 2.6, rz: 0.25, rf: 0, rx: 0, tilt: 0.08, nod: -0.12, brow: 0.5, smile: 1.5, gasp: 0, phone: 0, look: 1, shake: 0 },
    oops: { la: 0.3, lz: -0.9, lf: 0.5, lx: 1.2, ra: 0.3, rz: -0.9, rf: 0.5, rx: 1.2, tilt: -0.14, nod: 0.2, brow: 0.8, smile: 0.15, gasp: 0.4, phone: 0, look: 0.6, shake: 0 },
  };
  function setMood(m) {
    if (m === mood || !POSES[m]) return; mood = m;
    gsap.to(pose, { ...POSES[m], duration: still.matches ? 0 : 0.65, ease: m === 'alarm' || m === 'joy' ? 'back.out(2)' : 'power3.out', overwrite: 'auto' });
    if (m === 'joy' && !still.matches) jump(3);
    if (m === 'alarm' && !still.matches) jump(1);
  }
  function jump(n = 1, high = 0.34) {
    gsap.killTweensOf(pose, 'hop,squash');
    const tl = gsap.timeline(); for (let i = 0; i < n; i++) tl.to(pose, { squash: 0.14, duration: 0.1, ease: 'power2.out' }).to(pose, { squash: -0.08, hop: high, duration: 0.2, ease: 'power2.out' }).to(pose, { hop: 0, duration: 0.2, ease: 'power2.in' }).to(pose, { squash: 0.1, duration: 0.07 }).to(pose, { squash: 0, duration: 0.18, ease: 'back.out(3)' });
  }
  function drawSweater(list) { const { rows, end } = sweaterRows(list); const g = sc.getContext('2d'); g.clearRect(0, 0, sc.width, sc.height);
    paint(g, [...rows, ...plain(YARN.red, Math.max(0, MAX_ROWS - rows.length))].slice(0, MAX_ROWS), SW, SH); st.needsUpdate = true; return end; }
  /** Knits new rows in, or unravels them. Resolves when the last stitch is done. */
  function setBands(next, animate = true) {
    const same = next.length === bands.length && next.every((b, i) => b === bands[i]); if (same && uEnd.value) return Promise.resolve();
    const was = bands, grow = next.length > was.length; bands = [...next];
    const target = sweaterRows(next).end;
    if (!animate || still.matches || !uEnd.value) { uEnd.value = drawSweater(next); return Promise.resolve(); }
    gsap.killTweensOf(uEnd); gsap.killTweensOf(pull);
    const kept = sweaterRows(grow ? next.slice(0, -1) : next).end;
    if (grow) { drawSweater(next); uEnd.value = Math.min(kept, target - 11); }
    const from = uEnd.value, to = grow ? target : (was.length > 2 ? target - 11 : target);
    return new Promise((done) => gsap.timeline({ onComplete: () => { uEnd.value = drawSweater(bands); done(); } })
      .to(pull, { on: 1, duration: 0.25 }, 0).fromTo(uEnd, { value: from }, { value: to, duration: grow ? 1.9 : 1.5, ease: grow ? 'none' : 'power1.in' }, 0.05).to(pull, { on: 0, duration: 0.3 }, '>-0.1'));
  }

  // ---- where she stands ----
  const spots = [...document.querySelectorAll('[data-purl]')], at = new THREE.Vector3(), off = new THREE.Vector3(); let spot = null, size = 1, offSize = 0, view = 5;
  let W = 0, H = 0;
  function resize() { W = innerWidth; H = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, W < 700 ? 1.75 : 2)); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); view = 2 * Math.tan(THREE.MathUtils.degToRad(12)) * 12; }
  addEventListener('resize', resize); resize();
  const measure = (el) => { const r = el.getBoundingClientRect(), k = view / H; const s = (Math.min(r.height, r.width * 1.75) * k) / 3.55; return { x: (r.left + r.width / 2 - W / 2) * k, y: -(r.bottom - H / 2) * k + 0.16 * s, s, d: Math.abs(r.top + r.height / 2 - H / 2), r }; };
  function place(dt) {
    let best = null; for (const el of spots) { if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue; const m = measure(el); if (!best || m.d < best.m.d) best = { el, m }; }
    if (!best) { root.visible = false; return; }
    const { el, m } = best;
    if (spot && spot !== el) { off.set(at.x - m.x, at.y - m.y, 0); offSize = size - m.s; if (!still.matches) jump(1, 0.5); }
    spot = el; const k = still.matches ? 0 : Math.exp(-dt * 5.2); off.multiplyScalar(k); offSize *= k;
    at.set(m.x + off.x, m.y + off.y, 0); size = m.s + offSize; root.position.copy(at); root.scale.setScalar(size);
    root.visible = m.r.bottom > -60 && m.r.top < H + 60 || off.length() > 0.05;
    key.position.set(at.x - 3, at.y + 5, 6); key.target.position.set(at.x, at.y + size, 0); const c = key.shadow.camera, q = size * 2.1; if (Math.abs(c.right - q) > 0.05) { c.left = c.bottom = -q; c.right = c.top = q; c.updateProjectionMatrix(); }
  }
  const mouse = { x: 0, y: 0, hx: 0, hy: 0 };
  addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; }, { passive: true });
  const spring = { x: 0, z: 0, vx: 0, vz: 0, lx: 0, ly: 0 };
  let blinkAt = 2, blink = 0, last = performance.now(), T = 0;
  function frame(now = performance.now()) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt; place(dt);
    if (!root.visible) { renderer.clear(); return; }
    const calm = still.matches ? 0 : 1, k = view / H;
    const hx = (at.x / k + W / 2), hy = H / 2 - (at.y + size * 2.2) / k;
    const lx = mouse.seen ? THREE.MathUtils.clamp((mouse.x - hx) / (W * 0.4), -1, 1) : Math.sin(T * 0.5) * 0.3, ly = mouse.seen ? THREE.MathUtils.clamp((mouse.y - hy) / (H * 0.5), -1, 1) : 0;
    const e = 1 - Math.exp(-dt * 7); mouse.hx += (lx * pose.look - mouse.hx) * e; mouse.hy += (ly * pose.look - mouse.hy) * e;
    const br = Math.sin(T * 2.1) * calm, sh = pose.shake * Math.sin(T * 34) * 0.03 * calm;
    body.position.set(sh, pose.hop + br * 0.006, 0); body.scale.set(1 + pose.squash * 0.6, 1 - pose.squash, 1 + pose.squash * 0.6);
    body.rotation.set(0, mouse.hx * 0.28 + pose.turn, Math.sin(T * 1.1) * 0.012 * calm);
    head.rotation.set(pose.nod + mouse.hy * 0.26, mouse.hx * 0.42, pose.tilt + Math.sin(T * 1.3) * 0.02 * calm); head.position.y = 1.72 + br * 0.008;
    for (const a of arms) { const l = a.s < 0 ? 'l' : 'r', wob = Math.sin(T * (mood === 'joy' ? 11 : 1.7) + a.s) * (mood === 'joy' ? 0.16 : 0.03) * calm;
      a.A.rotation.set(-pose[l + 'f'], 0, a.s * (pose[l + 'a'] + wob)); a.E.rotation.set(-pose[l + 'x'], 0, a.s * pose[l + 'z']); }
    handset.scale.setScalar(Math.max(0.001, pose.phone));
    for (const l of legs) l.rotation.x = -pose.hop * 0.8;
    blinkAt -= dt; if (blinkAt < 0) { blink = 1; blinkAt = 1.8 + Math.random() * 3.4; } blink = Math.max(0, blink - dt * 7);
    const lid = 1 - Math.sin(Math.min(1, blink) * Math.PI) * 0.94;
    for (const y of eyes) { const wide = 1 + pose.gasp * 0.18; y.w.scale.y = 1.12 * lid * wide; y.p.scale.y = 1.15 * lid; y.p.position.set(mouse.hx * 0.036, -mouse.hy * 0.036, 0.036); y.b.position.y = 0.21 + pose.brow * 0.05; y.b.rotation.z = Math.PI / 2 + y.s * (pose.brow * -0.32 - 0.05); }
    mouth.scale.set(0.8 + 0.25 * pose.smile, Math.max(0.05, pose.smile * 0.85), 1); mouth.visible = pose.gasp < 0.5; const o = Math.max(0.001, pose.gasp); gasp.scale.set(o, o * 1.25, 0.3);
    // bobble
    const ax = (at.x - spring.lx) / Math.max(dt, 0.008), ay = (at.y + pose.hop * size - spring.ly) / Math.max(dt, 0.008); spring.lx = at.x; spring.ly = at.y + pose.hop * size;
    spring.vz += (-spring.z * 90 - spring.vz * 7 + ax * 2.2 + mouse.hx * 4) * dt; spring.vx += (-spring.x * 90 - spring.vx * 7 - ay * 1.4) * dt; spring.z += spring.vz * dt; spring.x += spring.vx * dt;
    tip.rotation.set(THREE.MathUtils.clamp(spring.x, -0.7, 0.7) * calm, 0, THREE.MathUtils.clamp(spring.z, -0.7, 0.7) * calm);
    drawYarn(T); renderer.render(scene, camera);
  }
  setBands([], false);
  return { frame, setMood, setBands, jump, get mood() { return mood; }, get bands() { return bands; }, pose, renderer };
}
