import type { MapThemeId } from './types';

export type MapTheme = {
	id: MapThemeId;
	name: string;
	description: string;
	swatches: [string, string, string, string];
};

export const MAP_THEMES: MapTheme[] = [
	{ id: 'filip-light', name: 'Filip Light', description: 'Current warm Amazon Global Light palette.', swatches: ['#fbfaf7', '#dfecec', '#9bc96f', '#495e91'] },
	{ id: 'midnight', name: 'Midnight', description: 'Deep navy ground with restrained blue-green detail.', swatches: ['#0c1118', '#142936', '#315d54', '#b9cad8'] },
	{ id: 'paper', name: 'Paper', description: 'Warm editorial paper, charcoal roads, muted water.', swatches: ['#f3ead9', '#d6e1df', '#b9b18c', '#463f37'] },
	{ id: 'slate', name: 'Slate', description: 'Cool desaturated grey with clean restrained contrast.', swatches: ['#d9dde0', '#bfcbd0', '#aab2ad', '#35434b'] },
	{ id: 'ember', name: 'Ember', description: 'Dark warm charcoal with copper and sand accents.', swatches: ['#171311', '#28201c', '#9c593c', '#ead6bd'] }
];

export const DEFAULT_MAP_THEME: MapThemeId = 'filip-light';
export const MAP_THEME_IDS = MAP_THEMES.map((theme) => theme.id) as [MapThemeId, ...MapThemeId[]];
export const mapTheme = (id: MapThemeId) => MAP_THEMES.find((theme) => theme.id === id) ?? MAP_THEMES[0];
