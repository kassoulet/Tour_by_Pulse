// node tools/cmp-rate.mjs REF..   - the port against the original's pictures made by re/golden_rate.py (REF = path without .bin), same picture numbers.
import fs from 'fs'; import { nodeAssets, loadTimeline } from './render.mjs'; import { Engine } from '../docs/js/engine.js';
const assets = await nodeAssets(), eng = new Engine(assets, assets.text('script.unr'), loadTimeline()), N = 640 * 480, b = Buffer.alloc(N * 4);
for (const ref of process.argv.slice(2)) {
  const { rate, k0, n, every = 1 } = JSON.parse(fs.readFileSync(ref + '.json')), fd = fs.openSync(ref + '.bin'); let exact = 0, sum = 0, near = 0, worst = 0, wk = 0, m = 0, most = 0, big = 0;
  if (eng.rate && Math.abs(eng.rate - rate) > 0.01) throw new Error(ref + ': made at ' + rate + ' pictures/s, the port draws ' + eng.rate);
  for (let i = 0; i < n; i++) {
    const s = i ? eng.picture(k0 + i) : eng.seekPicture(k0); if (i % every) continue; fs.readSync(fd, b); m++;
    let d = 0, differ = 0; const D = s.data;
    for (let p = 0, q = 0; p < N; p++, q += 4) { const v = D[p], x = Math.abs((v & 255) - b[q]), y = Math.abs(((v >> 8) & 255) - b[q + 1]), z = Math.abs(((v >> 16) & 255) - b[q + 2]); d += x + y + z; if (x + y + z) { differ++; big = Math.max(big, x, y, z); } if (x <= 8 && y <= 8 && z <= 8) near++; }
    d /= N * 3; sum += d; if (!differ) exact++; if (differ > most) most = differ; if (d > worst) { worst = d; wk = k0 + i; }
  }
  fs.closeSync(fd); console.log(`${ref.split('/').pop().padEnd(8)} ${String(m).padStart(4)} pictures from ${String(k0).padStart(5)}: ${exact} exact, at most ${most} pixels differ, by ${big} at most; mean error ${(sum / m).toFixed(4)}/255, worst ${worst.toFixed(4)} (picture ${wk}), within 8 levels ${(100 * near / m / N).toFixed(3)}%`);
}
