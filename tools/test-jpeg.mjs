// node tools/test-jpeg.mjs DIR   - docs/js/jpeg.js against the pictures the original decoded itself (DIR made by re/buffer_dump.py DIR)
import fs from 'fs'; import { decodeJpeg } from '../docs/js/jpeg.js';
let bad = 0; const A = new URL('../docs/assets/', import.meta.url).pathname;
for (const [f, b] of [['efxlayer', 'efxlayer.32'], ['scroll', 'citylights.32'], ['ppro', 'ppro.32'], ['isabella', 'isabella.16'], ['newhires', 'newhires.16'], ['q', 'dreams.16'], ['hires', 'hires.16'], ['sleep', 'theend.16'], ['title', 'title.16'], ['countryf', 'tempimages.16']]) {
  const im = decodeJpeg(new Uint8Array(fs.readFileSync(A + f + '.jpg'))), r = new Uint8Array(fs.readFileSync(process.argv[2] + '/' + b)).buffer, wide = b.endsWith('32'), want = wide ? new Uint32Array(r) : new Uint16Array(r); let n = 0;
  for (let i = 0; i < im.rgb.length; i++) { const c = im.rgb[i]; if (wide ? c !== (want[i] & 0xffffff) : ((c >> 8 & 0xf800) | (c >> 5 & 0x7e0) | (c >> 3 & 31)) !== want[i]) n++; }
  console.log(`${f}.jpg ${im.w}x${im.h}: ${n} pixels differ`); bad += n;
}
process.exitCode = bad ? 1 : 0;
