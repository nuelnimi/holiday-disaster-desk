// Purl's corner of the app. One small stage that moves to whichever part of the page wants her.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createPurl } from '../purl.js';
import { clamp } from '../rig.js';
import { still } from './ui.js';

export function createNook() {
  const canvas = document.createElement('canvas'); canvas.className = 'nook'; canvas.setAttribute('aria-hidden', 'true');
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.08; R.shadowMap.enabled = true; R.shadowMap.autoUpdate = false;
  const S = new THREE.Scene(), pm = new THREE.PMREMGenerator(R); S.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; S.environmentIntensity = 0.42;
  const cam = new THREE.PerspectiveCamera(26, 1, 1, 60); cam.layers.enable(1);
  const sun = new THREE.DirectionalLight(0xfff3e4, 2.9), fill = new THREE.HemisphereLight(0xffffff, 0xe9dde0, 0.6), back = new THREE.DirectionalLight(0xffc6d4, 1.1); sun.position.set(-5, 8, 6.5); back.position.set(5, 5, -5); S.add(sun, fill, back);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(1024); sun.shadow.radius = 3; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 3.6, bottom: -2.4, near: 1, far: 20 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ color: 0x3a2a40, opacity: 0.2 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
  const purl = createPurl({ rich: false }); S.add(purl.root);
  let crop = '', was = '', w = 0, h = 0, seen = false, last = 0, tick = 0; const mouse = { x: null, y: 0 }; addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  const size = () => { const r = canvas.getBoundingClientRect(); if (r.width < 20 || r.height < 20 || (r.width === w && r.height === h && crop === was)) return; was = crop; w = r.width; h = r.height; R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); R.setSize(w, h, false); cam.aspect = w / h; const bust = crop === 'bust', tall = bust ? 2.75 : 4.15, d = Math.max(tall, (bust ? 2.3 : 2.55) / cam.aspect) / (2 * Math.tan(13 * Math.PI / 180)); cam.position.set(0.5, bust ? 2.7 : 2.25, d); cam.lookAt(0, bust ? 2.62 : 1.86, 0); cam.updateProjectionMatrix(); };
  new ResizeObserver(size).observe(canvas); new IntersectionObserver((e) => { seen = e.at(-1).isIntersecting; }).observe(canvas);
  R.setAnimationLoop((ms) => {
    const dt = clamp((ms - last) / 1000, 0.001, 0.05); last = ms; if (!seen || !w || !canvas.isConnected) return;
    const r = canvas.getBoundingClientRect(), look = mouse.x === null ? { x: -0.35, y: 0.05 } : { x: clamp((mouse.x - r.left - r.width / 2) / 420, -1, 1), y: clamp((mouse.y - r.top - r.height * 0.4) / 380, -1, 1) };
    purl.update(dt, look); R.shadowMap.needsUpdate = ++tick % 2 === 1; if (!still || tick < 30 || tick % 6 === 0) R.render(S, cam);
  });
  canvas.addEventListener('click', () => { purl.jump(1); if (purl.mood === 'idle') { purl.setMood('joy'); setTimeout(() => purl.mood === 'joy' && purl.setMood('idle'), 1500); } });
  return { canvas, purl, /** Moves her into a slot on the page. */ into(el) { if (el && canvas.parentElement !== el) { crop = el.dataset.crop ?? ''; el.append(canvas); size(); } }, mood(m, ms) { purl.setMood(m); if (ms) setTimeout(() => purl.mood === m && purl.setMood('idle'), ms); } };
}
