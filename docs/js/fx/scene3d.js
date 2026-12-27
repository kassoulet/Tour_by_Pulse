// scene3d.js - the `scene` effect of TOUR (Bscene1.c): .exp / .lwe scene loader, animation, software renderer (32 bit target), and the mesh-modifying
// effects `displace247`, `displacenorm` and `bomb`.  Everything is re-derived from TOUR.EXE; see re/scene3d.md and docs/notes/scene3d-*.html.
import { FX } from '../core.js';
import { loadScene, transformObject, computeNormals } from './scene3d-scene.js';
import { fillPlain, fillAlong, spread } from './scene3d-raster.js';
import { clip, cutTriangle, polygon, tri } from './scene3d-polygon.js';
import { displaceLWE } from './scene3d-disp.js';
import { prepareMaterial } from './scene3d-tex.js';

const _f = new Float32Array(1), _u = new Uint32Array(_f.buffer);
/** sort key of a face: the upper 20 bits of float32((z0+z1+z2)*2000), made monotonic (0x1822a6, 0x107ebc).  Larger = farther = drawn first. */
function sortKey(zsum) { _f[0] = zsum * 2000; const b = _u[0]; return (b & 0x80000000 ? ~b : b | 0x80000000) >>> 12; }

/** Draw all objects of scene S into the 32 bit buffer `buf` (0x125990). */
export function renderScene(S, buf, ctx) {
  if (buf.bpp !== 32) return;
  const faces = []; let seq = 0;
  for (const o of S.objects) {
    if (!o.visible || !o.P) continue;
    if (o.mod) displaceLWE(S, o, ctx);
    const mat = prepareMaterial(ctx, S, S.materials[o.tmat && o.tmat.length ? o.tmat[0] : 0] || {}, o), c = transformObject(S, o, mat), I = o.idx, z = c.z, out = c.out;
    for (let t = 0; t < I.length; t += 3) {
      const p = I[t], q = I[t + 1], r = I[t + 2]; if (out[p] & out[q] & out[r]) continue;      // all three corners outside the same plane
      faces.push({ k: sortKey(z[p] + z[q] + z[r]), s: seq++, o, c, mat, t });
    }
  }
  faces.sort((p, q) => q.k - p.k || p.s - q.s);
  for (const f of faces) drawFace(buf, f);
}

function drawFace(buf, { o, c, mat, t }) {
  const list = polygon(), I = o.idx, uv = o.UVc || o.UV, kind = mat.kind; c.next = c.count;
  for (let i = 0; i < 3; i++) {
    const v = list[i] = I[t + i], j = (o.UVc ? t + i : v) * 2;                                 // file coordinates belong to the face: put into the shared corners now
    if (kind === 'image' || kind === 'lit') { c.u[v] = uv[j]; c.v[v] = uv[j + 1]; } else if (kind === 'dual') { c.u2[v] = uv[j]; c.v2[v] = uv[j + 1]; }
  }
  const n = clip(c, 3); if (n < 3) return;
  for (let i = 0; i < n - 2; i++) {
    cutTriangle(n, i); const [p, q, r] = tri;
    if (kind === 'lit') { spread(c.u, c.v, p, q, r); fillAlong(buf.data, buf.w, mat.span, [c.u, c.v, c.light], c, p, q, r); }
    else if (kind === 'dual') { spread(c.u2, c.v2, p, q, r); fillAlong(buf.data, buf.w, mat.span, [c.u2, c.v2, c.u, c.v], c, p, q, r); }
    else fillPlain(buf.data, buf.w, mat.span, c, p, q, r);
  }
}
// ----------------------------------------------------------------------------------------------- effect
FX.register('scene', {
  init(params, ev, ctx) {
    const w = params.trim().split(/\s+/), file = w[0];
    const S = loadScene(file, ctx.assets);
    const st = { scene: S, speed: parseFloat(w[1]) || 0, offset: parseFloat(w[2]) || 0, start: null, ev, flag: (w[3] || '')[0] || '' };
    // API for the volumes agent (re/volumes.md): marchingcubes replaces the mesh of a named object every frame
    st.getObjectNames = () => S.getObjectNames();
    st.getObjectBBox = (name) => { const o = S.getObject(name); return o ? o.bbox() : null; };
    st.setObjectMesh = (name, m) => { const o = S.getObject(name); if (!o) return false; o.setMesh(m.pos, m.idx, m.nrm, m.smooth); o.meshSet = true; return true; };
    st.getScene = () => S;
    return st;
  },
  play(st, ev, ctx) { st.start = ctx.frame; st.looped = false; },
  stop(st) { st.start = null; },
  run(st, ev, ctx) {
    if (st.start == null) return;               // not `play`ed: the original's render callback pointer is still 0
    const S = st.scene, buf = ev.outputs[0] || ev.inputs[0]; if (!buf) return;
    const x = this.skip(st, ev, ctx);
    S.evaluate(Math.fround(x + st.offset), buf.w, buf.h);
    if (ctx.render === false) return;
    // An object's matrix is computed only if the time differs from the last one (0x12059b), which is 0 in a new object.  So at time 0 the
    // matrix of a LightWave object is still all zeros and the view test drops it; the loader of the .exp scenes has computed it already.
    if (S.kind === 'lwe' && x + st.offset === 0 && !st.looped) return;
    renderScene(S, buf, ctx);
  },
  skip(st, ev, ctx) {                           // scene time; the loop restarts at the first picture past the end
    if (st.start == null) return 0;
    const x = Math.fround((ctx.frame - st.start) * st.speed * Math.fround(0.01));
    if (x > st.scene.duration - 0.5) { st.start = ctx.frame; st.looped = true; return 0; }
    return x;
  },
  free() {},
});

/** scene event state by its event name (the volumes / displace / bomb effects refer to the scene by name). */
export function sceneByName(ctx, name) {
  const evs = ctx.engine && ctx.engine.events; if (!evs) return null; name = name.toLowerCase();
  const e = evs.find((q) => q.name && q.name.toLowerCase() === name && q.state && q.state.scene);
  return e ? e.state : null;
}
export { computeNormals };
