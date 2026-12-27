// jpeg.js - baseline JPEG decoder that rounds as the demo's own (the Independent JPEG Group's library, linked into TOUR.EXE).  A browser's decoder
// differs from it by up to 40 levels at sharp colour edges, because it smooths the colour planes when it enlarges them; the demo's library was told not to.
const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];

function huffman(counts, symbols) {                           // code -> symbol, looked up with the next 16 bits
  const t = new Uint16Array(65536); let code = 0, k = 0;
  for (let len = 1; len <= 16; len++) for (let i = 0; i < counts[len - 1]; i++, k++) { const span = 1 << (16 - len); t.fill(len << 8 | symbols[k], code, code + span); code += span; }
  return t;
}

// Inverse DCT of Arai, Agui and Nakajima with 8 bit constants: the library's "fast integer" method (jidctfst.c)
const AAN = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.541196100, 0.275899379];
const work = new Int32Array(64);
function idct(q, co, out, at, stride) {
  const M = (v, c) => (v * c) >> 8;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 8; i++) {
    const g = pass ? (j) => work[i * 8 + j] : (j) => co[i + j * 8] * q[i + j * 8];
    const t0 = g(0), t1 = g(2), t2 = g(4), t3 = g(6), t10 = t0 + t2, t11 = t0 - t2, t13 = t1 + t3, t12 = M(t1 - t3, 362) - t13;
    const a0 = t10 + t13, a3 = t10 - t13, a1 = t11 + t12, a2 = t11 - t12, t4 = g(1), t5 = g(3), t6 = g(5), t7 = g(7);
    const z13 = t6 + t5, z10 = t6 - t5, z11 = t4 + t7, z12 = t4 - t7, b7 = z11 + z13, c11 = M(z11 - z13, 362), z5 = M(z10 + z12, 473), c10 = M(z12, 277) - z5, c12 = M(z10, -669) + z5, b6 = c12 - b7, b5 = c11 - b6, b4 = c10 + b5;
    const v = [a0 + b7, a1 + b6, a2 + b5, a3 - b4, a3 + b4, a2 - b5, a1 - b6, a0 - b7];
    for (let j = 0; j < 8; j++) if (pass) { const p = (v[j] >> 5) + 128; out[at + i * stride + j] = p < 0 ? 0 : p > 255 ? 255 : p; } else work[i + j * 8] = v[j];
  }
}
/** u8 = the file; returns { w, h, rgb: Uint32Array of 0x00RRGGBB } */
export function decodeJpeg(u8) {
  const tables = [], dc = [], ac = [], comps = []; let p = 2, w = 0, h = 0, restart = 0;
  const u16 = () => { const v = u8[p] << 8 | u8[p + 1]; p += 2; return v; };
  for (;;) {
    while (u8[p] !== 0xff) p++; while (u8[p] === 0xff) p++;
    const m = u8[p++], end = p + (u8[p] << 8 | u8[p + 1]); p += 2;
    if (m === 0xdb) while (p < end) { const t = u8[p++], q = tables[t & 15] = new Int32Array(64); for (let i = 0; i < 64; i++) { const z = ZIGZAG[i], v = t >> 4 ? u16() : u8[p++]; q[z] = (v * Math.round(AAN[z >> 3] * AAN[z & 7] * 16384) + 2048) >> 12; } }
    else if (m === 0xc0 || m === 0xc1) { p++; h = u16(); w = u16(); const n = u8[p++]; for (let i = 0; i < n; i++, p += 3) comps.push({ id: u8[p], hs: u8[p + 1] >> 4, vs: u8[p + 1] & 15, tq: u8[p + 2], pred: 0 }); }
    else if (m === 0xc4) while (p < end) { const t = u8[p++], counts = u8.subarray(p, p + 16); p += 16; let n = 0; for (const c of counts) n += c; (t >> 4 ? ac : dc)[t & 15] = huffman(counts, u8.subarray(p, p + n)); p += n; }
    else if (m === 0xdd) restart = u16();
    else if (m === 0xda) { const n = u8[p++]; for (let i = 0; i < n; i++, p += 2) { const c = comps.find((x) => x.id === u8[p]); c.dc = dc[u8[p + 1] >> 4]; c.ac = ac[u8[p + 1] & 15]; } p = end; break; }
    p = end;
  }
  const H = Math.max(...comps.map((c) => c.hs)), V = Math.max(...comps.map((c) => c.vs)), mw = Math.ceil(w / (8 * H)), mh = Math.ceil(h / (8 * V));
  for (const c of comps) { c.stride = mw * c.hs * 8; c.data = new Uint8Array(c.stride * mh * c.vs * 8); }
  let bits = 0, have = 0; const co = new Int32Array(64);
  const need = (n) => { while (have < n) { let b = u8[p] ?? 0; if (b === 0xff) { if (u8[p + 1] === 0) p += 2; else b = 0; } else p++; bits = (bits << 8 | b) & 0xffffff; have += 8; } };
  const symbol = (t) => { need(16); const e = t[bits >> (have - 16) & 0xffff]; have -= e >> 8; return e & 255; };
  const value = (n) => { if (!n) return 0; need(n); have -= n; const v = bits >> have & ((1 << n) - 1); return v < 1 << (n - 1) ? v - (1 << n) + 1 : v; };
  for (let m = 0; m < mw * mh; m++) {
    if (restart && m && m % restart === 0) { have = 0; bits = 0; while (!(u8[p] === 0xff && u8[p + 1] >= 0xd0 && u8[p + 1] <= 0xd7)) p++; p += 2; for (const c of comps) c.pred = 0; }
    for (const c of comps) for (let y = 0; y < c.vs; y++) for (let x = 0; x < c.hs; x++) {
      co.fill(0); co[0] = c.pred += value(symbol(c.dc));
      for (let k = 1; k < 64; k++) { const s = symbol(c.ac), n = s & 15; if (!n) { if (s !== 0xf0) break; k += 15; continue; } k += s >> 4; co[ZIGZAG[k]] = value(n); }
      idct(tables[c.tq], co, c.data, (((m / mw | 0) * c.vs + y) * c.stride + (m % mw * c.hs + x)) * 8, c.stride);
    }
  }
  // colour planes enlarged by repeating pixels, then YCbCr -> RGB in 16.16
  const [Y, B, R] = comps, sh = H / B.hs, sv = V / B.vs, rgb = new Uint32Array(w * h), clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = Y.data[y * Y.stride + x], j = (y / sv | 0) * B.stride + (x / sh | 0), cb = B.data[j] - 128, cr = R.data[j] - 128;
    rgb[y * w + x] = clamp(l + (91881 * cr + 32768 >> 16)) << 16 | clamp(l + (-22554 * cb - 46802 * cr + 32768 >> 16)) << 8 | clamp(l + (116130 * cb + 32768 >> 16));
  }
  return { w, h, rgb };
}
