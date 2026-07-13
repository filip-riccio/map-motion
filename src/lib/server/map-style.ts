import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_MAP_THEME, MAP_THEME_IDS, mapTheme } from '../map-themes.ts';
import type { MapThemeId } from '../types';

const BASE_STYLE = join(process.cwd(), 'static', 'style.json');
const STYLE_CACHE = join(process.cwd(), 'generated', 'styles');
const cache = new Map<MapThemeId, Record<string, unknown>>();

type Rgba = { r: number; g: number; b: number; a: number };
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function hslToRgb(h: number, s: number, l: number, a = 1): Rgba {
	h = ((h % 360) + 360) % 360 / 360;
	const hue = (p: number, q: number, t: number) => {
		if (t < 0) t += 1;
		if (t > 1) t -= 1;
		if (t < 1 / 6) return p + (q - p) * 6 * t;
		if (t < 1 / 2) return q;
		if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
		return p;
	};
	if (s === 0) return { r: l, g: l, b: l, a };
	const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
	const p = 2 * l - q;
	return { r: hue(p, q, h + 1 / 3), g: hue(p, q, h), b: hue(p, q, h - 1 / 3), a };
}

function rgbToHsl({ r, g, b }: Rgba) {
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	if (max === min) return { h: 0, s: 0, l };
	const delta = max - min;
	const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
	let h = max === r ? (g - b) / delta + (g < b ? 6 : 0) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
	h *= 60;
	return { h, s, l };
}

function parseColor(value: string): Rgba | null {
	const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
	if (hex) {
		const text = hex[1].length === 3 ? [...hex[1]].map((part) => part + part).join('') : hex[1];
		return { r: parseInt(text.slice(0, 2), 16) / 255, g: parseInt(text.slice(2, 4), 16) / 255, b: parseInt(text.slice(4, 6), 16) / 255, a: 1 };
	}
	const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(value.trim());
	if (rgb) return { r: Number(rgb[1]) / 255, g: Number(rgb[2]) / 255, b: Number(rgb[3]) / 255, a: rgb[4] === undefined ? 1 : Number(rgb[4]) };
	const hsl = /^hsla?\(\s*([\d.-]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(value.trim());
	if (hsl) return hslToRgb(Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100, hsl[4] === undefined ? 1 : Number(hsl[4]));
	return null;
}

function formatColor(color: Rgba) {
	const channel = (value: number) => Math.round(clamp(value) * 255).toString(16).padStart(2, '0');
	const hex = `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
	return color.a < 0.999 ? `rgba(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)},${Number(color.a.toFixed(3))})` : hex;
}

function recolor(value: string, theme: MapThemeId) {
	const parsed = parseColor(value);
	if (!parsed || theme === DEFAULT_MAP_THEME) return value;
	const original = rgbToHsl(parsed);
	let h = original.h;
	let s = original.s;
	let l = original.l;
	if (theme === 'midnight') {
		h = original.s > 0.18 ? (original.h > 70 && original.h < 170 ? 158 : original.h > 175 && original.h < 250 ? 204 : 215) : 215;
		s = original.s > 0.18 ? clamp(0.2 + original.s * 0.35) : 0.18;
		l = 0.075 + (1 - original.l) * 0.32;
	} else if (theme === 'ember') {
		h = original.s > 0.16 ? (original.h > 170 && original.h < 250 ? 198 : original.h > 60 && original.h < 170 ? 38 : 20) : 24;
		s = original.s > 0.16 ? clamp(0.25 + original.s * 0.42) : 0.16;
		l = 0.07 + (1 - original.l) * 0.36;
	} else if (theme === 'paper') {
		h = original.s < 0.12 ? 38 : original.h;
		s = original.s < 0.12 ? 0.12 : original.s * 0.46;
		l = 0.18 + original.l * 0.78;
	} else if (theme === 'slate') {
		h = original.s < 0.2 ? 205 : original.h;
		s = 0.06 + original.s * 0.2;
		l = 0.16 + original.l * 0.72;
	}
	return formatColor(hslToRgb(h, clamp(s), clamp(l), parsed.a));
}

function transformPaint(value: unknown, theme: MapThemeId): unknown {
	if (typeof value === 'string') return recolor(value, theme);
	if (Array.isArray(value)) return value.map((item) => transformPaint(item, theme));
	if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, transformPaint(item, theme)]));
	return value;
}

export function validTheme(value: string | undefined): MapThemeId {
	return MAP_THEME_IDS.includes(value as MapThemeId) ? value as MapThemeId : DEFAULT_MAP_THEME;
}

export async function themedStyle(themeInput: MapThemeId) {
	const theme = validTheme(themeInput);
	const existing = cache.get(theme);
	if (existing) return structuredClone(existing);
	const base = JSON.parse(await readFile(BASE_STYLE, 'utf8')) as Record<string, unknown> & { layers: Array<Record<string, unknown>>; metadata?: Record<string, unknown> };
	if (theme !== DEFAULT_MAP_THEME) for (const layer of base.layers) if (layer.paint) layer.paint = transformPaint(layer.paint, theme);
	base.name = `${mapTheme(theme).name} · Map Motion`;
	base.metadata = { ...base.metadata, 'map-motion:theme': theme };
	cache.set(theme, base);
	return structuredClone(base);
}

export async function themedStylePath(themeInput: MapThemeId) {
	const theme = validTheme(themeInput);
	await mkdir(STYLE_CACHE, { recursive: true });
	const path = join(STYLE_CACHE, `${theme}.json`);
	await writeFile(path, JSON.stringify(await themedStyle(theme)));
	return path;
}
