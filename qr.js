'use strict';
// QR helpers built on the vendored MIT library (lib/qrcode.js, Kazuhiko Arase).
const qrcode = require('./qrcode.js');
const { encodeGray } = require('./png.js');

const DARK = '#0b3b2e';

/** Build the QR matrix for a payload string. */
function matrix(text, ecLevel = 'M') {
  const qr = qrcode(0, ecLevel);
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  return { size, isDark: (row, col) => qr.isDark(row, col) };
}

/** SVG string for a payload. */
function toSVG(text, { margin = 2, dark = DARK, ecLevel = 'M' } = {}) {
  const { size, isDark } = matrix(text, ecLevel);
  const total = size + margin * 2;
  const cells = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isDark(r, c)) cells.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR">` +
    `<rect width="${total}" height="${total}" fill="#ffffff"/>` +
    `<g fill="${dark}">${cells.join('')}</g></svg>`;
}

/** PNG buffer for a payload. */
function toPNG(text, { scale = 12, margin = 2, dark = DARK, ecLevel = 'M' } = {}) {
  const { size, isDark } = matrix(text, ecLevel);
  const modules = size + margin * 2;
  const px = modules * scale;
  const pixels = new Uint8Array(px * px).fill(255);
  const darkRgb = [parseInt(dark.slice(1, 3), 16), parseInt(dark.slice(3, 5), 16), parseInt(dark.slice(5, 7), 16)];
  const darkGray = Math.round(0.299 * darkRgb[0] + 0.587 * darkRgb[1] + 0.114 * darkRgb[2]);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isDark(r, c)) continue;
      const y0 = (r + margin) * scale;
      const x0 = (c + margin) * scale;
      for (let dy = 0; dy < scale; dy++) {
        const rowStart = (y0 + dy) * px;
        for (let dx = 0; dx < scale; dx++) pixels[rowStart + x0 + dx] = darkGray;
      }
    }
  }
  return encodeGray(px, px, pixels);
}

/** The payload stored inside every personal QR code. */
function payloadFor(person, baseUrl) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  return `${base}/p/${person.code}?n=${encodeURIComponent(person.name)}`;
}

/** Pull a person code out of whatever a scanner read. */
function extractCode(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  if (!text) return null;
  // URL form: .../p/CODE?n=...
  const urlMatch = text.match(/\/p\/([A-Za-z0-9_-]{4,32})/);
  if (urlMatch) return urlMatch[1].toUpperCase();
  // JSON form: {"code":"..."}
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text);
      const code = obj.code || obj.c || obj.id;
      if (code) return String(code).trim().toUpperCase();
    } catch (_) { /* fall through */ }
  }
  // Prefixed form: CHURCH:CODE
  const prefixed = text.match(/^[A-Z]+:([A-Za-z0-9_-]{4,32})$/);
  if (prefixed) return prefixed[1].toUpperCase();
  // Bare code
  if (/^[A-Za-z0-9_-]{4,32}$/.test(text)) return text.toUpperCase();
  return null;
}

module.exports = { matrix, toSVG, toPNG, payloadFor, extractCode };
