// Tools for building soft things: real knitted stitches, bendy tubes and swept shapes.
import * as THREE from 'three';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export function rng(seed = 7) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/** Frames along a path that never flip: tangent, normal, binormal. */
export function frames(pts, first) {
  const n = pts.length, T = [], N = [], B = [], ax = V(), q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) T.push(V().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize());
  const n0 = (first ?? (Math.abs(T[0].y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0))).clone(); n0.addScaledVector(T[0], -n0.dot(T[0])).normalize(); N.push(n0);
  for (let i = 1; i < n; i++) { ax.crossVectors(T[i - 1], T[i]); const l = ax.length(); const v = N[i - 1].clone(); if (l > 1e-6) v.applyQuaternion(q.setFromAxisAngle(ax.divideScalar(l), Math.asin(Math.min(1, l)))); v.addScaledVector(T[i], -v.dot(T[i])).normalize(); N.push(v); }
  for (let i = 0; i < n; i++) B.push(V().crossVectors(T[i], N[i]));
  return { T, N, B };
}

/** A tube whose path can change every frame without making a new mesh. */
export class FlexTube extends THREE.Mesh {
  constructor(n, radial, material, radius = 0.02, flat = 1) {
    const g = new THREE.BufferGeometry(), k = radial + 1; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * k * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * k * 3), 3));
    const uv = new Float32Array(n * k * 2), ix = []; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { uv[(i * k + j) * 2] = j / radial; uv[(i * k + j) * 2 + 1] = i / (n - 1); if (i < n - 1 && j < radial) { const a = i * k + j; ix.push(a, a + 1, a + k, a + 1, a + k + 1, a + k); } }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); super(g, material); this.n = n; this.radial = radial; this.r = typeof radius === 'function' ? radius : () => radius; this.flat = flat; this.frustumCulled = false;
  }
  update(pts, first) {
    const { N, B } = frames(pts, first), p = this.geometry.attributes.position, m = this.geometry.attributes.normal; let o = 0;
    for (let i = 0; i < this.n; i++) { const r = this.r(i / (this.n - 1)); for (let j = 0; j <= this.radial; j++) { const a = (j / this.radial) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a) * this.flat; const x = N[i].x * c + B[i].x * s, y = N[i].y * c + B[i].y * s, z = N[i].z * c + B[i].z * s; p.array[o] = pts[i].x + x * r; p.array[o + 1] = pts[i].y + y * r; p.array[o + 2] = pts[i].z + z * r; const l = Math.hypot(x, y, z) || 1; m.array[o] = x / l; m.array[o + 1] = y / l; m.array[o + 2] = z / l; o += 3; } }
    p.needsUpdate = m.needsUpdate = true; return this;
  }
}
export const curvePts = (list, n) => new THREE.CatmullRomCurve3(list.map((p) => (p.isVector3 ? p : V(...p))), false, 'centripetal').getPoints(n - 1);
/** A solid with a changing thickness along a path: shoes, handsets, hair. */
export function sweep(list, radius, n = 40, radial = 18, material, flat = 1) { const pts = curvePts(list, n); return new FlexTube(n, radial, material, radius, flat).update(pts); }

// One knitted stitch: two plump strands that lean together at the bottom.
const legs = (() => {
  const R = 5, S = 4, pos = [], nor = [], ply = [], h = [], ix = [];
  for (const s of [-1, 1]) { const base = pos.length / 3, pts = []; for (let i = 0; i <= S; i++) { const t = i / S; pts.push(V(s * mix(0.4, 0.06, t ** 0.85), mix(0.72, -0.7, t), 0.3 * Math.sin(Math.PI * (0.08 + 0.84 * t)))); }
    const f = frames(pts, V(1, 0, 0)); for (let i = 0; i <= S; i++) { const t = i / S, r = 0.25 * Math.sin(Math.PI * (0.1 + 0.8 * t)) ** 0.55; for (let j = 0; j <= R; j++) { const a = (j / R) * Math.PI * 2, n = f.N[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(f.B[i], Math.sin(a)); pos.push(pts[i].x + n.x * r, pts[i].y + n.y * r, pts[i].z + n.z * r * 1.1); nor.push(n.x, n.y, n.z); ply.push(j / R, t * s); h.push(pts[i].z + n.z * r); } }
    for (let i = 0; i < S; i++) for (let j = 0; j < R; j++) { const a = base + i * (R + 1) + j, b = a + R + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aPly', new THREE.Float32BufferAttribute(ply, 2)); g.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1)); g.setIndex(ix); return g;
})();

const BEND = `uniform vec3 cP[9]; uniform vec3 cN[9]; uniform vec3 cB[9];
void bendAt(in vec3 p, out vec3 q, out mat3 F){ float t = clamp(-p.y, 0., 1.) * 7.999; int i = int(floor(t)); float f = fract(t); vec3 N = normalize(mix(cN[i], cN[i+1], f)), B = normalize(mix(cB[i], cB[i+1], f)); q = mix(cP[i], cP[i+1], f) + N * p.x + B * p.z; F = mat3(N, normalize(cross(N, B)), B); }`;
export const bendUniforms = () => ({ cP: { value: Array.from({ length: 9 }, () => V()) }, cN: { value: Array.from({ length: 9 }, () => V()) }, cB: { value: Array.from({ length: 9 }, () => V()) } });
export function setBend(u, pts, first) { const f = frames(pts, first); for (let i = 0; i < 9; i++) { u.cP.value[i].copy(pts[i]); u.cN.value[i].copy(f.N[i]); u.cB.value[i].copy(f.B[i]); } }
function bendShader(s) {
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BEND}`)
    .replace('#include <defaultnormal_vertex>', `vec4 bq = vec4(position, 1.); vec3 bn = objectNormal;
      #ifdef USE_INSTANCING
        bq = instanceMatrix * bq; mat3 bim = mat3(instanceMatrix); bn /= vec3(dot(bim[0], bim[0]), dot(bim[1], bim[1]), dot(bim[2], bim[2])); bn = bim * bn;
      #endif
      vec3 bentP; mat3 bentF; bendAt(bq.xyz, bentP, bentF); vec3 transformedNormal = normalMatrix * (bentF * bn);`)
    .replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * vec4(bentP, 1.); gl_Position = projectionMatrix * mvPosition;')
    .replace('#include <worldpos_vertex>', 'vec4 worldPosition = modelMatrix * vec4(bentP, 1.);');
}
export function bendDepth(u) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BEND}`).replace('#include <project_vertex>', 'vec3 bentP; mat3 bentF; bendAt(transformed, bentP, bentF); vec4 mvPosition = modelViewMatrix * vec4(bentP, 1.); gl_Position = projectionMatrix * mvPosition;'); }; m.customProgramCacheKey = () => 'bend-depth'; return m; }

/** Wool. Each strand is twisted, dark in the gaps and soft at the edges. */
export function woolMat({ bend, stitched = true, ...o } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, envMapIntensity: 0.75, ...o });
  m.onBeforeCompile = (s) => {
    if (bend) { Object.assign(s.uniforms, bend); bendShader(s); }
    if (stitched) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aPly; attribute float aH; varying vec2 vPly; varying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPly = aPly; vH = aH;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${stitched ? 'varying vec2 vPly; varying float vH;' : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${stitched ? 'float tw = sin(vPly.y * 17. + vPly.x * 6.2832); diffuseColor.rgb *= mix(.38, 1.04, smoothstep(.0, .42, vH)) * (.9 + .12 * tw);' : ''}`)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.2) * .42;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `wool${bend ? 'b' : ''}${stitched ? 's' : ''}`; return m;
}

const tmp = { a: V(), b: V(), x: V(), y: V(), z: V(), m: new THREE.Matrix4(), c: new THREE.Color() };
/** Covers a surface in stitches. at(u, v) gives a point: u goes round, v goes down. */
export function knit(at, cols, rows, material, plump = 1) {
  const k = new THREE.InstancedMesh(legs, material, cols * rows); k.frustumCulled = false; k.receiveShadow = true; const e = 1e-3;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const u = (c + 0.5) / cols, v = (r + 0.5) / rows, p = at(u, v), { x, y, z } = tmp;
    x.subVectors(at(u + e, v), at(u - e, v)); y.subVectors(at(u, Math.max(0, v - e)), at(u, Math.min(1, v + e))); const w = x.length() / (2 * e) / cols, h = y.length() / (Math.min(1, v + e) - Math.max(0, v - e)) / rows; x.normalize(); z.crossVectors(x, y).normalize(); y.crossVectors(z, x).normalize();
    tmp.m.makeBasis(x.multiplyScalar(w), y.multiplyScalar(h), z.multiplyScalar(Math.min(w, h) * plump)).setPosition(p); k.setMatrixAt(r * cols + c, tmp.m); }
  k.cols = cols; k.rows = rows; return k;
}
const jit = rng(11);
/** Gives every stitch its yarn. pick(col, row) returns a hex colour. */
export function dye(k, pick) { const n = k.cols * k.rows; for (let i = 0; i < n; i++) { const c = tmp.c.set(pick(i % k.cols, Math.floor(i / k.cols))); c.multiplyScalar(0.92 + jit() * 0.14); k.setColorAt(i, c); } k.instanceColor.needsUpdate = true; return k; }

/** Loose fibres standing off a surface. This is what makes wool look soft instead of plastic. */
export function fuzz(at, count, colour, len = 0.05, width = 0.0028) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0.55, 0.55, 0.12, -0.45, 0.55, 0.12, 0.1, 1, 0.42], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4]);
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.62, depthWrite: false }), count), r = rng(count + 3), q = new THREE.Quaternion(), up = V(0, 1, 0), s = V(), n = V(), a = V(), b = V(); m.frustumCulled = false;
  for (let i = 0; i < count; i++) { const u = r(), v = r(), p = at(u, v); a.subVectors(at(u + 1e-3, v), p); b.subVectors(at(u, Math.max(0, v - 1e-3)), at(u, Math.min(1, v + 1e-3))); n.crossVectors(a, b).normalize(); n.x += (r() - 0.5) * 1.3; n.y += (r() - 0.5) * 1.3; n.z += (r() - 0.5) * 1.3; n.normalize(); q.setFromUnitVectors(up, n); tmp.m.compose(p, q, s.set(width, len * (0.35 + r()), len)); m.setMatrixAt(i, tmp.m); m.setColorAt(i, tmp.c.set(typeof colour === 'function' ? colour(u, v) : colour).multiplyScalar(1.05)); }
  return m;
}
/** Soft bumps so skin, felt and clay catch the light unevenly. */
export function noiseTexture(size = 256, cells = [64, 128], contrast = 1, seed = 5) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, size, size); const r = rng(seed);
  for (const n of cells) { const t = document.createElement('canvas'); t.width = t.height = n; const h = t.getContext('2d'), d = h.createImageData(n, n); for (let i = 0; i < n * n; i++) { const v = 128 + (r() - 0.5) * 255 * contrast; d.data.set([v, v, v, 255], i * 4); } h.putImageData(d, 0, 0); g.globalAlpha = 0.5; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, size, size); }
  const x = new THREE.CanvasTexture(c); x.wrapS = x.wrapT = THREE.RepeatWrapping; return x;
}
