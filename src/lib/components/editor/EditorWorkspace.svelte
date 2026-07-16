<script lang="ts">
	import type { EditorState, Track } from '$lib/editor/state.svelte';
	import Inspector from './Inspector.svelte';
	import MapEditor, { type MapApi } from './MapEditor.svelte';
	import Timeline from './Timeline.svelte';

	let {
		editor,
		mapApi = $bindable(),
		playing,
		busy,
		previewMode,
		previewReady,
		onpreview,
		onplay,
		onstep,
		mapStyle
	}: {
		editor: EditorState;
		mapApi?: MapApi;
		playing: boolean;
		busy: boolean;
		previewMode: boolean;
		previewReady: boolean;
		onpreview: () => void;
		onplay: () => void;
		onstep: (offset: number) => void;
		mapStyle: (theme: import('$lib/types').MapThemeId) => Promise<string | Record<string, unknown>>;
	} = $props();
</script>

<div class="workspace">
	<div class="left">
		<MapEditor {editor} {previewMode} {mapStyle} bind:api={mapApi} />
		<Timeline {editor} {playing} {busy} {previewMode} {previewReady} {onpreview} {onplay} {onstep} onadd={(track: Track) => editor.add(track, mapApi?.camera() ?? editor.camera())} />
	</div>
	<Inspector {editor} pick={() => mapApi?.pick()} useZoom={() => {
		if (mapApi && 'zoom' in editor.selectedKey) editor.selectedKey.zoom = mapApi.camera().zoom;
	}} />
</div>

<style>
	.workspace { display: grid; min-height: 0; grid-template-columns: minmax(0, 1fr) 320px; }
	.left { min-width: 0; min-height: 0; display: grid; grid-template-rows: minmax(250px, 1fr) 238px; }
	@media (max-width: 800px) { .workspace { grid-template-columns: 1fr; } .workspace > :global(aside) { display: none; } }
</style>
