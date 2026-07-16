const { existsSync } = require('node:fs');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const THEMES = new Set(['filip-light', 'midnight', 'paper', 'slate', 'ember']);
const cache = new Map();
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function hslToRgb(h, s, l, a = 1) {
  h = ((h % 360) + 360) % 360 / 360;
  const hue = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  if (s === 0) return { r: l, g: l, b: l, a };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return { r: hue(p, q, h + 1 / 3), g: hue(p, q, h), b: hue(p, q, h - 1 / 3), a };
}
function rgbToHsl({ r, g, b }) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const delta = max - min, s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = max === r ? (g - b) / delta + (g < b ? 6 : 0) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { h: h * 60, s, l };
}
function parseColor(value) {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
  if (hex) { const text = hex[1].length === 3 ? [...hex[1]].map((part) => part + part).join('') : hex[1]; return { r: parseInt(text.slice(0, 2), 16) / 255, g: parseInt(text.slice(2, 4), 16) / 255, b: parseInt(text.slice(4, 6), 16) / 255, a: 1 }; }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(value.trim());
  if (rgb) return { r: Number(rgb[1]) / 255, g: Number(rgb[2]) / 255, b: Number(rgb[3]) / 255, a: rgb[4] === undefined ? 1 : Number(rgb[4]) };
  const hsl = /^hsla?\(\s*([\d.-]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(value.trim());
  return hsl ? hslToRgb(Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100, hsl[4] === undefined ? 1 : Number(hsl[4])) : null;
}
function formatColor(color) {
  const channel = (value) => Math.round(clamp(value) * 255).toString(16).padStart(2, '0');
  const hex = `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
  return color.a < 0.999 ? `rgba(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)},${Number(color.a.toFixed(3))})` : hex;
}
function recolor(value, theme) {
  const parsed = parseColor(value);
  if (!parsed || theme === 'filip-light') return value;
  const original = rgbToHsl(parsed);
  let { h, s, l } = original;
  if (theme === 'midnight') { h = original.s > 0.18 ? (original.h > 70 && original.h < 170 ? 158 : original.h > 175 && original.h < 250 ? 204 : 215) : 215; s = original.s > 0.18 ? clamp(0.2 + original.s * 0.35) : 0.18; l = 0.075 + (1 - original.l) * 0.32; }
  else if (theme === 'ember') { h = original.s > 0.16 ? (original.h > 170 && original.h < 250 ? 198 : original.h > 60 && original.h < 170 ? 38 : 20) : 24; s = original.s > 0.16 ? clamp(0.25 + original.s * 0.42) : 0.16; l = 0.07 + (1 - original.l) * 0.36; }
  else if (theme === 'paper') { h = original.s < 0.12 ? 38 : original.h; s = original.s < 0.12 ? 0.12 : original.s * 0.46; l = 0.18 + original.l * 0.78; }
  else if (theme === 'slate') { h = original.s < 0.2 ? 205 : original.h; s = 0.06 + original.s * 0.2; l = 0.16 + original.l * 0.72; }
  return formatColor(hslToRgb(h, clamp(s), clamp(l), parsed.a));
}
function transform(value, theme, paint = false) {
  if (typeof value === 'string') {
    if (value.startsWith('https://tiles.openfreemap.org')) return value.replace('https://tiles.openfreemap.org', 'map-motion-tile://tiles.openfreemap.org');
    return paint ? recolor(value, theme) : value;
  }
  if (Array.isArray(value)) return value.map((item) => transform(item, theme, paint));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, transform(item, theme, paint || key === 'paint')]));
  return value;
}
async function themedStyle(themeInput) {
  const theme = THEMES.has(themeInput) ? themeInput : 'filip-light';
  if (!cache.has(theme)) {
    const packaged = path.join(__dirname, '..', 'static', 'style.json');
    const basePath = existsSync(packaged) ? packaged : path.join(__dirname, '..', '..', '..', 'static', 'style.json');
    const base = JSON.parse(await readFile(basePath, 'utf8'));
    const style = transform(base, theme);
    style.name = `${theme} · Map Motion`;
    style.metadata = { ...(style.metadata || {}), 'map-motion:theme': theme };
    style.transition = { duration: 0, delay: 0 };
    cache.set(theme, style);
  }
  return structuredClone(cache.get(theme));
}
module.exports = { themedStyle };
