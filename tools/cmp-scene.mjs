// node tools/cmp-scene.mjs DUMP K[,K..]   - the port's 3D scenes against the original's memory (re/scene_dump.py OUT K..; DUMP = OUT), stage by stage:
// scene time, camera, light, then per object the largest error of the corners' position, normal, camera space position, screen position, coordinates, light.
import fs from 'fs'; import { loadEngine } from './node-engine.mjs'; import { FX } from '../docs/js/core.js';
const eng = loadEngine(), scene = FX.get('scene'), draw = scene.run, e1 = (x) => x.toExponential(1), max = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - (b[i] ?? 0))); return e1(m); };
for (const k of process.argv[3].split(',').map(Number)) {
  const dump = JSON.parse(fs.readFileSync(`${process.argv[2]}.${k}.scene.json`)); let call = 0; eng.seekPicture(k - 1);
  scene.run = function (st, ev, ctx) {
    draw.call(this, st, ev, ctx); const o = dump[call++], S = st.scene, C = o.cam, R = S.cam.R;
    const m = [38, 42, 46, 39, 43, 47, 40, 44, 48].map((i) => C[i] ?? 0), t = [50, 51, 52].map((i) => C[i] ?? 0), pos = [0, 1, 2].map((r) => -(R[r * 3] * S.cam.pos[0] + R[r * 3 + 1] * S.cam.pos[1] + R[r * 3 + 2] * S.cam.pos[2]));
    console.log(`picture ${k} ${S.file}: time ${o.time} ${e1(Math.abs(S.time - o.time))}, camera axes ${max(R, m)}, camera place ${max(pos, t)}, zoom ${e1(Math.abs(S.cam.zx - C[8]))} ${e1(Math.abs(S.cam.zy - C[9]))}`);
    o.objs.forEach((ob, j) => {
      const O = S.objects[j], c = O.corners, I = O.idx, err = {}; if (I.length !== ob.faces.length * 3) { console.log('  faces: port', I.length / 3, 'original', ob.faces.length); return; }
      const put = (n, a, b) => { const d = Math.abs(a - (b ?? 0)); if (!(err[n] >= d)) err[n] = d; };
      ob.faces.forEach((f, n) => f.forEach((v, q) => { const w = ob.verts[v], i = I[n * 3 + q]; for (let x = 0; x < 3; x++) { put('position', O.P[i * 3 + x], w[x]); put('normal', O.N[i * 3 + x], w[3 + x]); } put('camera', c.x[i], w[6]); put('camera', c.y[i], w[7]); put('camera', c.z[i], w[10]);
        if (c.z[i] > 1) { put('screen', c.sx[i], w[8]); put('screen', c.sy[i], w[9]); } if (c.u[i] && !(O.UV || O.UVc)) { put('coordinates', c.u[i], w[11]); put('coordinates', c.v[i], w[12]); } if (c.light[i]) put('light', c.light[i], w[17]); }));
      console.log(`  ${O.name} ${ob.faces.length} faces: ${Object.entries(err).map(([n, d]) => n + ' ' + e1(d)).join(', ')}`);
    });
  };
  eng.picture(k); scene.run = draw;
}
