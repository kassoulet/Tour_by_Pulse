// scene3d-raster.js - software triangle fillers of the TOUR `scene` renderer (32 bit SCREEN target).
// The original has one filler per kind of material; each patches its texture address and gradients into its own inner loop (self-modifying
// code).  Here there is one edge walk and set-up, and one span function per material:
//   0x16156c image (unrdisp)   0x15df9c 8 bit texture (box3)   0x16a510 glass (hires)      set-up A: u and v by the plane, long registers
//   0x16d240 light x texture (camel8)   0x162aac two textures (tentacle)                    set-up B: steps along the edges, kept in 16.16

const f32 = Math.fround;

// ------------------------------------------------------------------------------------------------ edges as the original walks them
// Two edges go down the screen: "a" (left as a rule) and "b".  A position is turned into 16.16 by adding 1.5 * 2^36 to it and reading the low
// half of the double (rounds to nearest); a pixel or row is then taken as (value + 0xfff0) >> 16.  Edge b is kept with the 1.5 * 2^36 already
// added, in an x87 register of 64 bits: its fraction has 27 bits.
const FLAT = f32(0.0225);                                     // 0x3cb851ec: an edge lower than this counts as horizontal
const fix = (x) => { const s = x * 65536, r = Math.floor(s + 0.5); return (r - s === 0.5 && (r & 1) ? r - 1 : r); };
const pixel = (x) => ((fix(x) + 0xfff0) >>> 16);
const reg = (x) => Math.round(x * 134217728) / 134217728;
const E = { ax: 0, ay: 0, bx: 0, by: 0, cx: 0, cy: 0, long: 0, split: 0, left: false, y0: 0, y1: 0, y2: 0, topA: 0, topB: 0, botA: 0, botB: 0, slopeTop: 0, slopeBot: 0, order: 0, hTop: 0, hBot: 0, perLong: 0 };
/** Sort the corners from top to bottom and set the slopes (the same in every filler). left: the middle corner is on edge a. */
function edges(ax, ay, bx, by, cx, cy) {
  let ab = f32(ay - by), ac = f32(ay - cy), bc = f32(by - cy), t, o0 = 0, o1 = 1, o2 = 2;
  const neg = (d) => d < 0 || Object.is(d, -0);
  if (!neg(ab)) { t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; t = o0; o0 = o1; o1 = t; ab = -ab; t = bc; bc = ac; ac = t; }
  if (!neg(ac)) { t = ax; ax = cx; cx = t; t = ay; ay = cy; cy = t; t = o0; o0 = o2; o2 = t; ac = -ac; t = ab; ab = -bc; bc = -t; }
  if (!neg(bc)) { t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; t = o1; o1 = o2; o2 = t; bc = -bc; t = ab; ab = ac; ac = t; }
  // flat bottom: here the original has a slip, it puts the x of the middle corner (still in ecx) where the height of the lower part belongs (0x16d3b3 - 0x16d3c1)
  if (Math.abs(bc) <= FLAT && bx <= cx) { bc = -bx; t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; t = o1; o1 = o2; o2 = t; t = ab; ab = ac; ac = t; }
  if (Math.abs(ab) <= FLAT && ax <= bx) { t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; t = o0; o0 = o1; o1 = t; ab = -ab; t = bc; bc = ac; ac = t; }
  const hTop = -ab, hBot = -bc, long = (ax - cx) / ac; E.hTop = hTop; E.hBot = hBot; E.perLong = -1 / ac; const split = f32(hTop * long + ax);
  E.ax = ax; E.ay = ay; E.bx = bx; E.by = by; E.cx = cx; E.cy = cy; E.order = o0 | o1 << 2 | o2 << 4; E.split = split;
  E.y0 = pixel(ay); E.y1 = pixel(by); E.y2 = pixel(cy);
  E.left = Math.abs(hTop) < FLAT || (Math.abs(hBot) >= FLAT && split >= bx); const L = f32(long); E.long = L;
  if (E.left) { E.topB = E.botB = L; if (hTop) E.topA = f32(E.slopeTop = (bx - ax) / hTop); if (hBot) E.botA = f32(E.slopeBot = (cx - bx) / hBot); }
  else { E.slopeTop = E.slopeBot = long; E.topA = E.botA = L; if (hTop) E.topB = f32((bx - ax) / hTop); if (hBot) E.botB = f32((cx - bx) / hBot); }
}

const leftPixel = (x) => ((fix(x) + 0xffe0) >>> 16);          // the left end of a span is rounded a little later than the right one
const fix16 = (x) => fix(x) / 65536;

/** Move the three corners apart if their v are all equal: in the corner itself, so the next triangles see it too (0x123535, 0x1239b9). */
function spread(U, V, a, b, c) {
  const wrap = (t) => (t >= 255 ? f32(t - 255) : t), va = wrap(V[a]), vb = wrap(V[b]), vc = wrap(V[c]);
  if (va === vb && va === vc) { const ua = wrap(U[a]), ub = wrap(U[b]), uc = wrap(U[c]); if (ua === ub) V[c] -= 1; if (ua === uc) V[b] -= 1; if (uc === ub) V[a] -= 1; }
}

/** Fillers with set-up A.  span(dst, i, end, u, v, du, dv): u, v and their steps in 16.16.  p = Corners, a b c = corner numbers. */
export function fillPlain(dst, W, span, p, a, b, c) {
  const ax = p.sx[a], ay = p.sy[a], bx = p.sx[b], by = p.sy[b], cx = p.sx[c], cy = p.sy[c], U = p.u, V = p.v; spread(U, V, a, b, c);
  // u and v per pixel to the right and per row down, from the plane through the three corners (0x1615a2; b and c trade places if a-b is flat)
  let q = b, r = c; if (Math.abs(f32(by - ay)) < FLAT) { q = c; r = b; if (f32(cy - ay) === 0) return; }
  const ua = U[a], va = V[a], down = 1 / (p.sy[q] - ay), kx = (p.sx[q] - ax) * down, ku = (U[q] - ua) * down, kv = (V[q] - va) * down;
  const ry = p.sy[r] - ay, den = p.sx[r] - ax - ry * kx; if (f32(den) === 0) return;
  const ux = (U[r] - ua - ry * ku) / den, vx = (V[r] - va - ry * kv) / den, uy = ku - kx * ux, vy = kv - kx * vx, du = fix(ux) | 0, dv = fix(vx) | 0;
  edges(ax, ay, bx, by, cx, cy);
  const top = E.order & 3, mid = (E.order >> 2) & 3, it = top === 0 ? a : top === 1 ? b : c, im = mid === 0 ? a : mid === 1 ? b : c;
  let y = E.y0, d = y - E.ay, xa = E.topA * d + E.ax, xb = reg(E.topB * d + E.ax);
  let us = f32(ux * E.slopeTop + uy), vs = f32(vx * E.slopeTop + vy), u = reg(us * d + U[it]), v = reg(vs * d + V[it]);
  let sa = E.topA, sb = E.topB, end = E.y1;
  for (let part = 0; part < 2; part++) {
    for (; y < end; y++, xa += sa, xb = reg(xb + sb), u = reg(u + us), v = reg(v + vs)) {
      const l = leftPixel(xa), n = pixel(xb) - l; if (n <= 0 || n > 1000) continue;
      const i = y * W + l; span(dst, i, i + n, fix(u + ux * (l - xa)) | 0, fix(v + vx * (l - xa)) | 0, du, dv);
    }
    if (part) break;
    d = y - E.by; end = E.y2;
    if (E.left) { sa = E.botA; xa = sa * d + E.bx; us = f32(ux * E.slopeBot + uy); vs = f32(vx * E.slopeBot + vy); u = reg(us * d + U[im]); v = reg(vs * d + V[im]); }
    else { sb = E.botB; xb = reg(sb * d + E.bx); }
  }
}

const at = new Float64Array(4), step = new Float64Array(4), dx = new Float64Array(4);
export const F = new Int32Array(4), D = new Int32Array(4);    // the attributes at the first pixel of a span and their steps per pixel, 16.16
/** Fillers with set-up B: attr = the arrays of the corners' attributes; span(dst, i, end) reads F and D. */
export function fillAlong(dst, W, span, attr, p, a, b, c) {
  const X = p.sx, Y = p.sy, k = attr.length, h1 = Y[b] - Y[c], h0 = Y[a] - Y[c], den = (X[a] - X[c]) * h1 - (X[b] - X[c]) * h0;
  if (Math.abs(f32(den)) < 2.5e-4) return;                    // 0x16d2bd
  const inv = 1 / den; for (let j = 0; j < k; j++) { const A = attr[j]; dx[j] = ((A[a] - A[c]) * h1 - (A[b] - A[c]) * h0) * inv; D[j] = fix(dx[j]); }
  edges(X[a], Y[a], X[b], Y[b], X[c], Y[c]);
  const pick = (o) => (o === 0 ? a : o === 1 ? b : c), t = pick(E.order & 3), m = pick((E.order >> 2) & 3), l3 = pick((E.order >> 4) & 3);
  const hTop = E.hTop, hBot = E.hBot, long = (E.cx - E.ax) * E.perLong; let y = E.y0, d = y - E.ay, sa, sb, end = E.y1;
  const top = hTop ? (E.bx - E.ax) / hTop : 0, bot = hBot ? (E.cx - E.bx) / hBot : 0;
  if (E.left) { sa = top; sb = long; } else { sa = long; sb = top; }
  for (let j = 0; j < k; j++) { const A = attr[j]; step[j] = E.left ? (hTop ? (A[m] - A[t]) * (1 / hTop) : 0) : (A[l3] - A[t]) * E.perLong; at[j] = fix16(step[j] * d + A[t]); }
  let xa = sa * d + E.ax, xb = reg(sb * d + E.ax);
  for (let part = 0; part < 2; part++) {
    for (; y < end; y++) {
      const l = leftPixel(xa), n = pixel(xb) - l;
      if (n > 0 && n <= 1000) { for (let j = 0; j < k; j++) F[j] = fix(at[j] + dx[j] * (l - xa)); const i = y * W + l; span(dst, i, i + n); }
      xa += sa; xb = reg(xb + sb); for (let j = 0; j < k; j++) at[j] = fix16(at[j] + step[j]);
    }
    if (part) break;
    d = y - E.by; end = E.y2;
    if (E.left) { sa = bot; xa = sa * d + E.bx; for (let j = 0; j < k; j++) { const A = attr[j]; step[j] = hBot ? (A[l3] - A[m]) * (1 / hBot) : 0; at[j] = fix16(step[j] * d + A[m]); } }
    else { sb = bot; xb = reg(sb * d + E.bx); }
  }
}

// ------------------------------------------------------------------------------------------------ spans, one maker per material
/** 0x161fc3: pixel = image[v, u] */
export const imageSpan = (tex) => (dst, i, end, u, v, du, dv) => { for (; i < end; i++, u = (u + du) | 0, v = (v + dv) | 0) dst[i] = tex[(v >>> 8) & 0xff00 | (u >>> 16) & 255]; };
/** 0x16af9b, 0x16afd2: pixel = colour + keep[alpha][pixel], packed add without saturation */
export const glassSpan = (colour, alpha, keep) => (dst, i, end, u, v, du, dv) => {
  for (; i < end; i++, u = (u + du) | 0, v = (v + dv) | 0) {
    const t = (v >>> 8) & 0xff00 | (u >>> 16) & 255, row = alpha[t] << 8, o = dst[i];
    dst[i] = colour[t] + (keep[row | (o >>> 16) & 255] << 16 | keep[row | (o >>> 8) & 255] << 8 | keep[row | o & 255]);
  }
};
/** 0x16dc88: pixel = ramp[light][texture[v, u]].  The low half of v's register holds the light in 8.8, so a light that falls carries into v. */
export const litSpan = (tex, ramp) => (dst, i, end) => {
  let u = F[0], v = (F[1] >>> 16) & 255, w = (F[1] << 16) | (F[2] >>> 8) & 0xffff; const du = D[0], dv = D[1] >> 16, dw = (D[1] << 16) | (D[2] >>> 8) & 0xffff;
  for (; i < end; i++) { dst[i] = ramp[w & 0xff00 | tex[(v & 255) << 8 | (u >>> 16) & 255]]; u = (u + du) | 0; w = (w + dw) | 0; v += dv + ((w >>> 0) < (dw >>> 0) ? 1 : 0); }
};
/** 0x163644: pixel = mix[second texture][first texture]; the coordinates of the second one move with 8 bits of fraction only */
export const dualSpan = (tex, tex2, mix) => (dst, i, end) => {
  let u = F[0], v = F[1], s = F[2] >> 8, t = F[3] >> 8; const du = D[0], dv = D[1], ds = D[2] >> 8, dt = D[3] >> 8;
  for (; i < end; i++, u = (u + du) | 0, v = (v + dv) | 0, s += ds, t += dt) dst[i] = mix[tex2[t & 0xff00 | (s >> 8) & 255] << 8 | tex[(v >>> 8) & 0xff00 | (u >>> 16) & 255]];
};
export { spread };
