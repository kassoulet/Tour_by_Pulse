// scene3d-scene.js - scene data model of the TOUR `scene` effect: loaders (.exp / .lwe+.lwv), animation, camera, object transforms,
// per-vertex shading (env map uv, smooth lighting).  Re-derived from TOUR.EXE (Bscene1.c) and verified against the original, see re/scene3d.md.
import { parseEXP, parseLWE, parseLWV } from './scene3d-formats.js';
import { evalKeys, withEndKey } from './scene3d-anim.js';
import { hpbToMatrix } from './scene3d-math.js';
import { parseModifier } from './scene3d-disp.js';
import { Corners } from './scene3d-polygon.js';
import { MC_RSQRT as RSQRT } from './volumes.js';


/** unit face normals summed per vertex and normalised (the loader's normal builder; matches the original vertex normals to 1e-6). */
export function computeNormals(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const r = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx = f32(nx * r); ny = f32(ny * r); nz = f32(nz * r);
    N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
  }
  for (let i = 0; i < N.length; i += 3) { const r = 1 / (Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]) || 1); N[i] *= r; N[i + 1] *= r; N[i + 2] *= r; }
  return N;
}

const f32 = Math.fround, _f = new Float32Array(1), _u = new Uint32Array(_f.buffer);
/** 1/sqrt of a float32 from its bits and a table of 128 values (table at 0x1b7414) */
function rsqrtTable(x) { _f[0] = x; const b = _u[0]; _u[0] = (((0xbe000000 - (b & 0x7f800000)) >>> 1) & 0x7f800000) | RSQRT[(b >>> 17) & 0x7f] << 15; return _f[0]; }
const rsqrtQuick = (x) => (f32(x) <= f32(1e-6) ? f32(1e-6) : rsqrtTable(x));

/** Normals after the corners have moved (0x14cee6): lengths come from the table, so they are off by up to 1 %. */
export function quickNormals(P, I, N) {
  N.fill(0); let nx = 0, ny = 0, nz = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; const r = rsqrtQuick(nx * nx + ny * ny + nz * nz); nx = f32(nx * r); ny = f32(ny * r); nz = f32(nz * r);
    N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
  }
  for (let i = 0; i < N.length; i += 3) { const r = rsqrtQuick(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]); N[i] *= r; N[i + 1] *= r; N[i + 2] *= r; }
  return N;
}

export class SceneObject {
  constructor(name) {
    this.name = name; this.visible = true;
    this.P = null;        // current object space positions Float32Array(3n)  (displace247 / bomb / marching cubes modify this)
    this.P0 = null;       // pristine copy
    this.N = null;        // vertex normals (object space)
    this.UV = null;       // file uv in texel units Float32Array(2n) (0..255 scale), or null
    this.idx = null; this.tmat = null; // Uint32Array(3t), Uint16Array(t)
    this.keys = null; this.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; this.pivot = [0, 0, 0]; this.base = [0, 0, 0];
    this.W = new Float32Array(12);   // object -> world: rows = images of x,y,z axes (row vectors), then translation  (w = p*W3 + t)
    this.kind = 'exp'; this.version = 0; this.flat = false; this.UVc = null;
  }
  setMesh(pos, idx, nrm, smooth) {   // marchingcubes: replace geometry
    this.P = Float32Array.from(pos); this.idx = Uint32Array.from(idx);
    this.N = nrm ? Float32Array.from(nrm) : computeNormals(this.P, this.idx);
    const nt = this.idx.length / 3; this.tmat = new Uint16Array(nt); this.UV = null; this.UVc = null; this.version++; this.smoothFlag = smooth;
  }
  bbox() { const P = this.P0 || this.P, b = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < b[k]) b[k] = P[i + k]; if (P[i + k] > b[3 + k]) b[3 + k] = P[i + k]; } return b; }
}

function inv3(m) { // row-major 3x3 inverse
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}

// Rotation tracks have one key in the files.  The original puts an end key at frame 65534 behind it, whose rotation (w x y z) nobody sets: it is
// what the memory held before.  In the emulator (re/state.bin) that is zero, except for the tentacle, which therefore turns slowly about x.
// The value was read from memory at the key array of the object (+0x220, third record); on another machine it may have been another.
const LAST_FRAME = 65534, TENTACLE_END = [0, 3.3125, 0, 0], NOTHING = [0, 0, 0, 0], START = [1, 0, 0, 0];
/** spherical interpolation of two quaternions, not brought to length 1 */
function slerp(p, q, t) {
  let dot = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3], sign = 1; if (dot < 0) { dot = -dot; sign = -1; }
  let s0 = 1 - t, s1 = t; if (1 - dot >= 1e-5) { const a = Math.acos(dot), k = 1 / Math.sin(a); s0 = Math.sin((1 - t) * a) * k; s1 = Math.sin(t * a) * k; }
  return p.map((v, i) => f32(s0 * v + sign * s1 * q[i]));
}
/** rotation at `frame` on the way to the end key (0x120588): squad with an end tangent of zero */
function turn(end, frame, W) {
  const t = f32(frame / LAST_FRAME), [w, x, y, z] = slerp(slerp(START, end, t), slerp(START, NOTHING, t), 2 * t * (1 - t));
  W[0] = 1 - 2 * (y * y + z * z); W[1] = 2 * (x * y - w * z); W[2] = 2 * (x * z + w * y);
  W[3] = 2 * (x * y + w * z); W[4] = 1 - 2 * (x * x + z * z); W[5] = 2 * (y * z - w * x);
  W[6] = 2 * (x * z - w * y); W[7] = 2 * (y * z + w * x); W[8] = 1 - 2 * (x * x + y * y);
}

export class Scene {
  constructor(file, kind) {
    this.file = file; this.kind = kind; this.objects = []; this.lights = []; this.materials = []; this.duration = 100; this.time = 0;
    this.cam = { pos: new Float64Array(3), R: new Float64Array(9), T: new Float32Array(3), zx: 718.74, zy: 718.74 }; // R rows = camera x (right), y (down), z (forward) axes in world space
    this.W = 640; this.H = 480; this.camsrc = null; this.nulls = []; this.endTurn = null;
  }
  getObject(n) { n = n.toLowerCase().replace(/\.lw[ov]$/, ''); return this.objects.find((o) => o.name.toLowerCase().replace(/\.lw[ov]$/, '') === n) || null; }
  getObjectNames() { return this.objects.map((o) => o.name); }

  /** evaluate the animation at scene time t (frames) for a W x H target. */
  evaluate(t, W, H) {
    this.time = t; this.W = W; this.H = H; const d = new Float64Array(6), c = this.cam;
    if (this.kind === 'exp') {
      for (const o of this.objects) {
        if (!o.keys) continue;
        evalKeys(o.keys, t, d.subarray(0, 3), o.keys[o.keys.length - 1].frame, true);
        const M = o.M, p = o.pivot, W3 = o.W;
        // world = (p_obj - pivot) * M + key(t)   (rotation / scale keys are single identity keys in every shipped file)
        for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) W3[r * 3 + k] = M[r * 3 + k];
        if (this.endTurn) turn(this.endTurn, t, W3);
        for (let k = 0; k < 3; k++) W3[9 + k] = d[k] - (p[0] * W3[k] + p[1] * W3[3 + k] + p[2] * W3[6 + k]);
      }
      for (const l of this.lights) { evalKeys(l.keys, t, d.subarray(0, 3), l.keys[l.keys.length - 1].frame, true); l.pos = [d[0], d[1], d[2]]; }
      const cs = this.camsrc, e = new Float64Array(3), g = new Float64Array(3);
      evalKeys(cs.pos, t, e, cs.pos[cs.pos.length - 1].frame, true); evalKeys(cs.target, t, g, cs.target[cs.target.length - 1].frame, true);
      // the original builds this from two rotations and stores every step as float32 (0x121ae5 - 0x121d84)
      const p = e.map(f32), v = [f32(f32(g[0]) - p[0]), f32(f32(g[1]) - p[1]), f32(f32(g[2]) - p[2])], len = 1 / Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      const nx = f32(v[0] * len), ny = f32(v[1] * len), nz = f32(v[2] * len), flat = f32(Math.sqrt(nx * nx + ny * ny)), cx = f32(nx * (1 / flat)), cy = f32(ny * (1 / flat));
      c.R.set([cy, -cx, 0, f32(nz * cx), f32(nz * cy), -flat, f32(flat * cx), f32(flat * cy), nz]); c.pos.set(p);     // rows: right, down, forward
      const fov = cs.fov.length ? cs.fov[0].value : 0.8; c.zx = c.zy = W * 0.5 / Math.tan(fov * 0.5);
    } else { // lwe: LightWave handedness is flipped on z (world = S R^T S); camera position is stored negated
      for (const o of this.objects) {
        evalKeys(o.keys, t, d, o.keys[o.keys.length - 1].frame);
        const R = new Float64Array(9); hpbToMatrix(d[3], d[4], -d[5], R); const W3 = o.W;
        // W3 rows (row vector convention, w = p * W3): S R^T S  ->  W3[r][k] = S_r S_k R[k][r] ... R[k*3+r]
        const sg = [1, 1, -1];
        for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) W3[r * 3 + k] = sg[r] * sg[k] * R[r * 3 + k];
        W3[9] = d[0]; W3[10] = d[1]; W3[11] = -d[2];
      }
      for (const l of this.lights) { evalKeys(l.keys, t, d, l.keys[l.keys.length - 1].frame); l.pos = [d[0], d[1], -d[2]]; }
      const ck = this.camsrc.keys; evalKeys(ck, t, d, ck[ck.length - 1].frame);
      c.pos[0] = d[0]; c.pos[1] = d[1]; c.pos[2] = d[2];
      const R = new Float64Array(9); hpbToMatrix(d[3], d[4], -d[5], R);
      // camera axes as rows of R^T with the original's sign convention (verified numerically): rows = columns of [R with y column negated]
      c.R.set([R[0], R[3], R[6], -R[1], -R[4], -R[7], R[2], R[5], R[8]]);
      c.zx = W * 0.5 / (320 / 718.74); c.zy = c.zx * 1.2;
    }
    for (let r = 0; r < 3; r++) c.T[r] = f32(f32(c.R[r * 3] * -c.pos[0]) + c.R[r * 3 + 1] * -c.pos[1]) + c.R[r * 3 + 2] * -c.pos[2];
  }
}

// ----------------------------------------------------------------------------------------------- loading
const lc = (s) => s.toLowerCase();
export function loadScene(file, assets) {
  const f = lc(file), bin = assets.bin(f), u8 = new Uint8Array(bin.buffer, bin.byteOffset, bin.byteLength);
  let S;
  if (f.endsWith('.exp')) {
    const d = parseEXP(u8); S = new Scene(f, 'exp'); S.duration = d.duration;
    S.materials = d.materials.map((m) => ({ name: m.name, tex: m.tex || [m.texture], mode: m.mode, modeCode: m.mode | (m.tex[1] ? 0x20 : 0) | (m.tex[2] ? 0x40 : 0) | (m.tex[3] ? 0x10 : 0) | (m.tex[4] ? 0x80 : 0), opacity: m.opacity, ambient: m.ambient, diffuse: m.diffuse, specular: m.specular, shininess: m.shininess, flags: m.flags }));
    for (const o of d.objects) {
      const so = new SceneObject(o.name); so.kind = 'exp'; so.keys = o.pos.map((k) => ({ frame: k.frame, v: k.v, tension: k.tension, continuity: k.continuity, bias: 0, linear: k.linear }));
      so.M = o.tm.slice(0, 9); so.pivot = o.pivot.slice(); const t = o.tm.slice(9, 12), iM = inv3(so.M), n = o.positions.length / 3;
      so.P0 = new Float32Array(n * 3);
      // file -> object space: the inverse matrix is kept as float32, its translation is made from the undivided inverse (checked on the memory of hires.exp)
      const [a, b, c, d, e, g, h, k, l] = so.M, det = a * (e * l - g * k) - b * (d * l - g * h) + c * (d * k - e * h);
      const I = iM.map(f32), T = [0, 1, 2].map((q) => f32(f32(-(t[0] * f32(iM[q] * det) + t[1] * f32(iM[3 + q] * det) + t[2] * f32(iM[6 + q] * det))) / det));
      for (let i = 0; i < n * 3; i += 3) for (let k = 0; k < 3; k++) so.P0[i + k] = o.positions[i] * I[k] + o.positions[i + 1] * I[3 + k] + o.positions[i + 2] * I[6 + k] + T[k];
      so.P = Float32Array.from(so.P0); so.idx = o.indices; so.tmat = o.tmat; so.N = computeNormals(so.P0, so.idx);
      if (o.uvs && o.triUV) { // uv per polygon corner (the original copies them into the vertex record just before drawing each polygon)
        so.UVc = new Float32Array(o.indices.length * 2);
        for (let k = 0; k < o.indices.length; k++) { const u = o.triUV[k]; so.UVc[k * 2] = o.uvs[u * 2] * 256; so.UVc[k * 2 + 1] = -o.uvs[u * 2 + 1] * 256; }
      }
      S.objects.push(so);
    }
    for (const l of d.lights) S.lights.push({ name: l.name, color: l.color, pos: [0, 0, 0], keys: l.pos.map((k) => ({ frame: 0, v: k.v, tension: 0, continuity: 0, bias: 0, linear: false })) });
    const c = d.cameras[0], kk = (a) => a.map((k) => ({ frame: k.frame, v: k.v, tension: k.tension, continuity: k.continuity, bias: 0, linear: k.linear }));
    S.camsrc = { pos: withEndKey(kk(c.pos)), target: withEndKey(kk(c.target)), fov: c.fov, roll: c.roll };
    S.endTurn = f === 'tentacle.exp' ? TENTACLE_END : null;
  } else {
    const d = parseLWE(u8); S = new Scene(f, 'lwe'); S.duration = d.duration;
    for (const o of d.objects) {
      const nm = o.name.toLowerCase().replace(/\.lwo$/, '.lwv'), v = parseLWV(assets.bin(nm));
      const so = new SceneObject(o.name); so.kind = 'lwe'; so.keys = o.keys; so.P0 = v.positions; so.P = Float32Array.from(v.positions); so.idx = v.indices; so.tmat = v.tsurf;
      for (let t = 0; t < so.idx.length; t += 3) { const a = so.idx[t]; so.idx[t] = so.idx[t + 2]; so.idx[t + 2] = a; }   // the loader turns the corners of every face round
      so.UV = new Float32Array(v.uv.length); for (let i = 0; i < v.uv.length; i++) so.UV[i] = v.uv[i] * 255;
      so.N = computeNormals(so.P0, so.idx); S.objects.push(so);
      if (o.modifier) so.mod = parseModifier(o.modifier);
      for (const s of v.surfaces) S.materials.push({ name: s.name, tex: [s.texture], mode: 3, opacity: 255, color: s.color });
    }
    S.nulls = d.nulls;
    for (const l of d.lights) S.lights.push({ name: 'light', color: l.color, pos: [0, 0, 0], keys: l.keys });
    S.camsrc = d.cameras[0];
  }
  return S;
}

// ----------------------------------------------------------------------------------------------- per frame vertex pipeline
/** 1/sqrt(x) for the light: table and one Newton step (0x1821f9 - 0x182255) */
function rsqrt(x) { const r = rsqrtTable(x); return r * 0.5 * (3 - r * r * f32(x)); }

/** Corners of `o` in camera space with their position on the screen and what their material needs (0x152350, 0x181d5c). */
export function transformObject(S, o, mat) {
  const n = o.P.length / 3, cam = S.cam, R = cam.R, W = o.W, M = o.M || W, P = o.P, N = o.N, m = new Float32Array(12), T = cam.T;
  let c = o.corners; if (!c || c.room < n + 64) c = o.corners = new Corners(n); c.count = n;
  // matrix product as in 0x12788c: every partial sum is stored as float32
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { const s = f32(f32(f32(W[i * 3] * R[r * 3]) + W[i * 3 + 1] * R[r * 3 + 1]) + W[i * 3 + 2] * R[r * 3 + 2]); m[r * 4 + i] = i === 3 ? s + T[r] : s; }
  c.view(S.W, S.H, cam.zx, cam.zy); const env = mat.kind === 'env' || mat.kind === 'dual';
  const e = new Float32Array(12); if (env) for (let i = 0; i < 3; i++) { const k = 127 / f32(Math.hypot(M[i * 3], M[i * 3 + 1], M[i * 3 + 2])); for (let r = 0; r < 3; r++) e[r * 4 + i] = m[r * 4 + i] * k; }   // without the object's size (0x1524de)
  const used = c.used && c.used.length >= n ? c.used.fill(0) : (c.used = new Uint8Array(n + 64)); for (const i of o.idx) used[i] = 1;
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    c.x[i] = m[0] * x + m[1] * y + m[2] * z + m[3]; c.y[i] = m[4] * x + m[5] * y + m[6] * z + m[7]; c.z[i] = m[8] * x + m[9] * y + m[10] * z + m[11]; c.finish(i);
    if (env) { const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2]; c.u[i] = e[0] * nx + e[1] * ny + e[2] * nz + 128; c.v[i] = e[4] * nx + e[5] * ny + e[6] * nz + 128; }   // 0x1820a1
  }
  if (mat.kind === 'lit') {                                    // light = min((ambient + sum of max(0, n.d / |d|)) * scale, 254)  (0x182187)
    const iW = inv3(W), lights = S.lights.map((l) => { const x = l.pos[0] - W[9], y = l.pos[1] - W[10], z = l.pos[2] - W[11]; return [0, 1, 2].map((k) => f32(x * iW[k] + y * iW[3 + k] + z * iW[6 + k])); });
    for (let i = 0; i < n; i++) {
      if (!used[i]) continue; let sum = mat.amb;
      for (const [x, y, z] of lights) { const dx = x - P[i * 3], dy = y - P[i * 3 + 1], dz = z - P[i * 3 + 2], dot = dx * N[i * 3] + dy * N[i * 3 + 1] + dz * N[i * 3 + 2]; if (dot >= 0) sum += rsqrt(dx * dx + dy * dy + dz * dz) * dot; }
      c.light[i] = Math.min(sum * mat.lscale, mat.lmax);
    }
  }
  return c;
}
