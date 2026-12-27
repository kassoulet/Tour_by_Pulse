// scene3d-tex.js - material set-up of the TOUR scene renderer: the tables the span fillers read, computed as the original does at load time
// (matmgr.c, 0x11d9fc - 0x11f11e).  Palettes are kept with 6 bits per component; tables checked against the original's memory, 0 entries differ.
import { imageSpan, glassSpan, litSpan, dualSpan } from './scene3d-raster.js';

const f32 = Math.fround;
/** palette of an indexed picture with 6 bits per component (0..63) */
const palette6 = (ix) => ix.pal.map((x) => x >> 2);

/** Table [light][colour] of a lit texture (0x1570c0): ambient and diffuse take the colour of the texture, the highlight is white.
 *  The diffuse part starts at light `from` and reaches 1 after `range` more; the highlight is that value to the power `shine`. */
function lightRamp(pal, { ambient, diffuse, specular, shine, from, range }) {
  const ramp = new Uint32Array(65536), k = 0.015873015873015876;
  const level = (x) => { const v = (Math.round(x * 524288) / 524288 + 26388279066624 - 26388279066624) * 256; return v < 0 || v > 255 ? 255 : v; };      // 0x108f14: rounded to 19 fraction bits in the register, then to 8 in memory, half to even
  for (let light = 0; light < 256; light++) {
    const t = light < from ? 0 : f32((light - from) / range); let p = 1, sq = t; for (let e = shine; e; e >>= 1) { if (e & 1) p *= sq; sq *= sq; } p = f32(p);
    for (let i = 0; i < 256; i++) {
      let v = 0; for (let c = 0; c < 3; c++) { const col = f32(pal[i * 3 + c] * k); v = v << 8 | level(f32(diffuse[c] * col) * t + f32(ambient[c] * col) + specular[c] * p); }
      ramp[light << 8 | i] = v;
    }
  }
  return ramp;
}

/** Table [second texture][first texture] of two mixed textures (0x108f88, 0x108fef): 3 * (a + b) in 6 bit units, at most 255 */
function mixTable(palA, palB) {
  const mix = new Uint32Array(65536), f = (h, l, c) => Math.min(255, 3 * (palB[h * 3 + c] + palA[l * 3 + c]));
  for (let h = 0; h < 256; h++) for (let l = 0; l < 256; l++) mix[h << 8 | l] = f(h, l, 0) << 16 | f(h, l, 1) << 8 | f(h, l, 2);
  return mix;
}

const cache = new Map();

/** returns {kind, span, amb, lscale, lmax} for a material; cached per scene+material.  kind: which coordinates the corners get
 *  ('image' and 'lit' from the file, 'env' from the normal, 'dual' both). */
export function prepareMaterial(ctx, S, mat, o) {
  const key = S.file + '/' + (mat.name || '') + '/' + o.name; let p = cache.get(key); if (p) return p;
  const code = mat.modeCode || mat.mode, assets = ctx.assets; p = {};
  const idx = (n) => assets.indexed(n);
  if (S.kind === 'lwe' || (code & 0xff) === 3) {
    const im = assets.image(mat.tex[0]); const t32 = new Uint32Array(65536); t32.set(im.rgb.subarray(0, 65536));
    p.kind = 'image'; p.span = imageSpan(t32);
  } else if (code === 4) {
    const ix = idx(mat.tex[0]), pal = new Uint32Array(256); for (let i = 0; i < 256; i++) pal[i] = ((ix.pal[i * 3] & 0xfc) << 16) | ((ix.pal[i * 3 + 1] & 0xfc) << 8) | (ix.pal[i * 3 + 2] & 0xfc);
    const t32 = Uint32Array.from(ix.data, (i) => pal[i]); p.kind = 'env'; p.span = imageSpan(t32); p.tables = { 20: t32 };
  } else if (code === 2) {
    const ix = idx(mat.tex[0]), from = 16, range = 224, full = f32(1.04);                  // 0x11edba; 1.04 = argument of the scene loader (0x10599c)
    p.tables = { 24: lightRamp(palette6(ix), { ambient: mat.ambient, diffuse: mat.diffuse, specular: mat.specular, shine: mat.shininess, from, range }) }; p.kind = 'lit'; p.span = litSpan(ix.data, p.tables[24]);
    p.lscale = f32((from + range) / full); p.amb = f32(from / p.lscale); p.lmax = 254;
  } else if (code === 0x84) {
    const a = idx(mat.tex[0]), b = idx(mat.tex[4]);
    p.tables = { 24: mixTable(palette6(a), palette6(b)) }; p.kind = 'dual'; p.span = dualSpan(a.data, b.data, p.tables[24]);
  } else if (code === 0x24) {                                  // 0x11e44d - 0x11e613: opacity = brightness of the second picture, colour already multiplied by it
    const a = idx(mat.tex[0]), b = idx(mat.tex[1]), A = palette6(a), B = palette6(b), c32 = new Uint32Array(65536), al = new Uint8Array(65536), keep = new Uint8Array(65536);
    const opacity = new Uint8Array(256); for (let i = 0; i < 256; i++) opacity[i] = Math.floor((B[i * 3] + B[i * 3 + 1] + B[i * 3 + 2]) / 3);
    for (let i = 0; i < 65536; i++) {
      const q = al[i] = opacity[b.data[i]], c = a.data[i] * 3, f = (k) => Math.floor((A[c + k] << 2) * q * 0.015873015873015876);
      c32[i] = f(0) << 16 | f(1) << 8 | f(2);
    }
    for (let q = 0; q < 64; q++) for (let d = 0; d < 256; d++) keep[q << 8 | d] = Math.floor(d * (63 - q) / 63);
    p.kind = 'env'; p.span = glassSpan(c32, al, keep); p.tables = { 10: c32, alpha: al, keep };
  } else throw new Error('scene3d: unsupported material mode 0x' + code.toString(16));
  cache.set(key, p); return p;
}
