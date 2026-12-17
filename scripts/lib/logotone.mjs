// Reads a saved studio logo and says how bright its visible part is, so the site can put a light logo on a dark
// backing (and a dark one on a light backing) when the logo has a see-through background.
// PNG and GIF are decoded here with no extra packages; a JPG has its own solid background, so it needs no flip.
import { inflateSync } from 'node:zlib';

// ---------- PNG ----------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8, w = 0, h = 0, depth = 0, type = 0, interlace = 0, palette = null, trns = null;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), kind = buf.toString('latin1', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
    if (kind === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; interlace = data[12]; }
    else if (kind === 'PLTE') palette = data;
    else if (kind === 'tRNS') trns = data;
    else if (kind === 'IDAT') idat.push(data);
    else if (kind === 'IEND') break;
    off += 12 + len;
  }
  if (interlace) throw new Error('interlaced PNG');
  if (w * h > 8e6) throw new Error('PNG too large');
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!ch) throw new Error(`PNG colour type ${type}`);
  const bpp = Math.max(1, (ch * depth) >> 3), stride = Math.ceil((w * ch * depth) / 8);
  const raw = inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[dst + x - bpp] : 0, b = y ? px[dst - stride + x] : 0, c = y && x >= bpp ? px[dst - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = v & 255;
    }
  }
  const out = new Uint8Array(w * h * 4);
  const sample = (row, i) => {
    if (depth === 8) return row[i];
    if (depth === 16) return row[i * 2];
    const per = 8 / depth, byte = row[Math.floor(i / per)], shift = 8 - depth * ((i % per) + 1);
    return (byte >> shift) & ((1 << depth) - 1);
  };
  const scale = v => depth < 8 && type !== 3 ? Math.round(v * 255 / ((1 << depth) - 1)) : v;
  for (let y = 0; y < h; y++) {
    const row = px.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (type === 3) {
        const i = sample(row, x);
        out[o] = palette[i * 3]; out[o + 1] = palette[i * 3 + 1]; out[o + 2] = palette[i * 3 + 2];
        out[o + 3] = trns && i < trns.length ? trns[i] : 255;
      } else if (type === 0 || type === 4) {
        const g = scale(sample(row, x * ch));
        out[o] = out[o + 1] = out[o + 2] = g;
        out[o + 3] = type === 4 ? sample(row, x * ch + 1) : (trns && depth <= 8 && g === scale(trns.readUInt16BE(0)) ? 0 : 255);
      } else {
        out[o] = sample(row, x * ch); out[o + 1] = sample(row, x * ch + 1); out[o + 2] = sample(row, x * ch + 2);
        out[o + 3] = type === 6 ? sample(row, x * ch + 3)
          : trns && trns.length >= 6 && depth === 8 && out[o] === trns.readUInt16BE(0) && out[o + 1] === trns.readUInt16BE(2) && out[o + 2] === trns.readUInt16BE(4) ? 0 : 255;
      }
    }
  }
  return { w, h, rgba: out };
}

// ---------- GIF (first frame) ----------
export function decodeGif(buf) {
  if (buf.toString('latin1', 0, 3) !== 'GIF') throw new Error('not a GIF');
  const w = buf.readUInt16LE(6), h = buf.readUInt16LE(8), flags = buf[10];
  let off = 13, gct = null, trans = -1;
  if (flags & 0x80) { const n = 3 * (1 << ((flags & 7) + 1)); gct = buf.subarray(off, off + n); off += n; }
  const out = new Uint8Array(w * h * 4); // starts fully see-through
  while (off < buf.length) {
    const b = buf[off++];
    if (b === 0x21) {
      const label = buf[off++];
      if (label === 0xf9 && buf[off + 1] & 1) trans = buf[off + 4];
      while (buf[off]) off += buf[off] + 1;
      off++;
    } else if (b === 0x2c) {
      const ix = buf.readUInt16LE(off), iy = buf.readUInt16LE(off + 2), iw = buf.readUInt16LE(off + 4), ih = buf.readUInt16LE(off + 6), f = buf[off + 8];
      off += 9;
      let table = gct;
      if (f & 0x80) { const n = 3 * (1 << ((f & 7) + 1)); table = buf.subarray(off, off + n); off += n; }
      // An interlaced GIF stores its rows out of order. The tone only counts pixels, so the order doesn't matter here.
      const minSize = buf[off++], chunks = [];
      while (buf[off]) { chunks.push(buf.subarray(off + 1, off + 1 + buf[off])); off += buf[off] + 1; }
      const data = Buffer.concat(chunks), idx = lzw(data, minSize, iw * ih);
      for (let i = 0; i < idx.length; i++) {
        const x = ix + (i % iw), y = iy + Math.floor(i / iw), c = idx[i];
        if (x >= w || y >= h || c === trans || !table) continue;
        const o = (y * w + x) * 4;
        out[o] = table[c * 3]; out[o + 1] = table[c * 3 + 1]; out[o + 2] = table[c * 3 + 2]; out[o + 3] = 255;
      }
      return { w, h, rgba: out };
    } else break;
  }
  throw new Error('GIF has no image');
}

function lzw(data, minSize, max) {
  const clear = 1 << minSize, end = clear + 1, out = [];
  let size = minSize + 1, dict = [], prev = null, bit = 0;
  const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = []; dict[end] = []; size = minSize + 1; prev = null; };
  reset();
  while (out.length < max && bit + size <= data.length * 8) {
    let code = 0;
    for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
    if (code === clear) { reset(); continue; }
    if (code === end) break;
    let entry;
    if (code < dict.length) entry = dict[code];
    else if (prev) entry = [...prev, prev[0]];
    else break;
    for (const v of entry) out.push(v);
    if (prev && dict.length < 4096) dict.push([...prev, entry[0]]);
    prev = entry;
    if (dict.length === (1 << size) && size < 12) size++;
  }
  return out;
}

// ---------- tone ----------
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

/**
 * { clear, lum, tone } for decoded pixels.
 * clear: the background is see-through (a fifth or more of the picture is transparent).
 * lum: relative luminance (0 black to 1 white) of the visible pixels, weighted by how opaque each one is.
 * tone: 'light' when lum is 0.37 or more (under 2.5:1 contrast against white, so it fades on a light background),
 * 'dark' when lum is 0.075 or less (under 2.5:1 against black, so it fades on a dark one), else 'mid' (reads on either).
 */
export function toneOf({ w, h, rgba }) {
  let seeThrough = 0, sum = 0, weight = 0;
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3] / 255;
    if (a < 0.1) { seeThrough++; continue; }
    sum += a * (0.2126 * lin(rgba[i * 4]) + 0.7152 * lin(rgba[i * 4 + 1]) + 0.0722 * lin(rgba[i * 4 + 2]));
    weight += a;
  }
  const lum = weight ? Math.round((sum / weight) * 100) / 100 : 0;
  const tone = lum >= 0.37 ? 'light' : lum <= 0.075 ? 'dark' : 'mid';
  return { clear: seeThrough / (w * h) >= 0.2, lum, tone };
}

/** Tone of a logo file's bytes, or null for a JPG (solid background) or a file it can't read. */
export function logoTone(buf, name = '') {
  try {
    if (/\.jpe?g$/i.test(name) || (buf[0] === 0xff && buf[1] === 0xd8)) return { clear: false };
    if (buf[0] === 0x89) return toneOf(decodePng(buf));
    if (buf.toString('latin1', 0, 3) === 'GIF') return toneOf(decodeGif(buf));
  } catch { /* unreadable: say nothing */ }
  return null;
}
