<script lang="ts">
	import { onMount } from 'svelte';
	import { EditorState, DEFAULT_EASE } from '$lib/editor/state.svelte';
	import AppHeader, { type View } from '$lib/components/AppHeader.svelte';
	import EditorWorkspace from '$lib/components/editor/EditorWorkspace.svelte';
	import type { MapApi } from '$lib/components/editor/MapEditor.svelte';
	import RenderQueuePage from '$lib/components/pages/RenderQueuePage.svelte';
	import ScenesPage from '$lib/components/pages/ScenesPage.svelte';
	import SettingsPage from '$lib/components/pages/SettingsPage.svelte';
	import type { SceneSummary } from '$lib/types';
	import {
		buildPreview, createScene, deleteRender, deleteScene, enqueueRender,
		getPreviewProgress, getScene, listRenders, listScenes, updateScene
	} from '$lib/remote/editor.remote';

	const editor = new EditorState();
	const sceneQuery = listScenes();
	const renderQuery = listRenders();
	const previewQuery = getPreviewProgress();
	// Svelte 5 runes keep local orchestration state colocated with this route.
	let view = $state<View>('editor');
	let mapApi = $state<MapApi>();
	let playing = $state(false);
	let previewBusy = $state(false);
	let previewSignature = '';
	let status = $state('');
	let progress = $state(0);
	let progressStage = $state('');
	let scenes = $derived(sceneQuery.current ?? []);
	let renders = $derived(renderQuery.current ?? []);

	const payload = () => ({ moves: editor.export(), ...editor.settings });
	const scenePayload = (name = editor.sceneName) => ({ name, ...payload() });

	async function save() {
		try {
			if (!editor.sceneId) {
				const name = prompt('Scene name', editor.sceneName === 'Unsaved scene' ? 'New scene' : editor.sceneName);
				if (!name) return;
				const scene = await createScene(scenePayload(name));
				editor.sceneId = scene.id;
				editor.sceneName = scene.name;
			} else {
				const scene = await updateScene({ id: editor.sceneId, ...scenePayload() });
				editor.sceneName = scene.name;
			}
			await sceneQuery.refresh();
			status = 'Scene saved';
		} catch (error) { alert(error instanceof Error ? error.message : String(error)); }
	}

	async function open(id: string) {
		editor.load(await getScene(id));
		view = 'editor';
		previewSignature = '';
	}

	async function create() {
		const name = prompt('Scene name', 'New scene');
		if (!name) return;
		const camera = mapApi?.camera() ?? editor.camera();
		const scene = await createScene({
			name,
			moves: { version: 1, frames: 360, move: [{ frame: 0, lon: camera.lon, lat: camera.lat, ease: [...DEFAULT_EASE] }], zoom: [{ frame: 0, zoom: camera.zoom, ease: [...DEFAULT_EASE] }] },
			...editor.settings
		});
		await sceneQuery.refresh();
		await open(scene.id);
	}

	async function duplicate(id: string) {
		const scene = await getScene(id);
		await createScene({ name: `${scene.name} copy`, moves: scene.moves, width: scene.width, height: scene.height, fps: scene.fps });
		await sceneQuery.refresh();
	}

	async function rename(scene: SceneSummary) {
		const name = prompt('Scene name', scene.name);
		if (!name) return;
		const full = await getScene(scene.id);
		await updateScene({ id: scene.id, name, moves: full.moves, width: full.width, height: full.height, fps: full.fps });
		if (editor.sceneId === scene.id) editor.sceneName = name;
		await sceneQuery.refresh();
	}

	async function removeScene(id: string) {
		if (!confirm('Delete this scene?')) return;
		await deleteScene(id);
		if (editor.sceneId === id) { editor.sceneId = null; editor.sceneName = 'Unsaved scene'; }
		await sceneQuery.refresh();
	}

	async function play() {
		if (!mapApi) return;
		if (playing) { mapApi.pause(); playing = false; return; }
		const signature = JSON.stringify(payload());
		try {
			if (signature !== previewSignature) {
				previewBusy = true;
				progress = 0;
				progressStage = 'Preparing preview';
				const timer = setInterval(async () => {
					await previewQuery.refresh();
					if (previewQuery.current) { progress = previewQuery.current.progress; progressStage = previewQuery.current.stage; }
				}, 250);
				let result;
				try { result = await buildPreview(payload()); }
				finally { clearInterval(timer); }
				previewSignature = signature;
				status = 'Preview ready';
				progress = 1;
				await mapApi.play(result.video, editor.current, editor.settings.fps, (frame) => editor.current = Math.min(editor.frames - 1, frame), () => { playing = false; editor.current = editor.frames - 1; });
			} else {
				await mapApi.play('/assets/preview/preview.mp4', editor.current, editor.settings.fps, (frame) => editor.current = Math.min(editor.frames - 1, frame), () => { playing = false; });
			}
			playing = true;
		} catch (error) {
			status = error instanceof Error ? error.message : String(error);
		} finally { previewBusy = false; }
	}

	async function queueRender() {
		await enqueueRender({ sceneId: editor.sceneId, sceneName: editor.sceneName, ...payload() });
		await renderQuery.refresh();
		status = 'Final render queued';
		view = 'queue';
	}

	async function removeRender(id: string) {
		if (!confirm('Delete this render and all assets?')) return;
		await deleteRender(id);
		await renderQuery.refresh();
	}

	function download() {
		const link = document.createElement('a');
		link.href = URL.createObjectURL(new Blob([JSON.stringify(editor.export(), null, 2) + '\n'], { type: 'application/json' }));
		link.download = 'moves.json';
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 1000);
	}

	async function importMoves(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		editor.load({ moves: JSON.parse(await file.text()) });
		previewSignature = '';
	}

	onMount(() => {
		const timer = setInterval(() => { if (view === 'queue') void renderQuery.refresh(); }, 1000);
		return () => clearInterval(timer);
	});
</script>

<svelte:head><title>Map move — Svelte</title></svelte:head>

<div class="app">
	<AppHeader bind:view>
		{#snippet actions()}
			{#if view === 'editor'}
				<div class="actions"><span>{editor.sceneName}</span><button onclick={save}>Save</button>{#if status}<small>{status}</small>{/if}{#if previewBusy}<div class="job"><span>{progressStage} · {Math.round(progress * 100)}%</span><progress max="1" value={progress}></progress></div>{/if}<label class="button">Import<input hidden type="file" accept="application/json,.json" onchange={importMoves} /></label><button onclick={download}>Download JSON</button><button class="primary" onclick={queueRender}>Render</button></div>
			{/if}
		{/snippet}
	</AppHeader>

	{#if view === 'editor'}
		<EditorWorkspace {editor} bind:mapApi {playing} busy={previewBusy} onplay={play} />
	{:else if view === 'scenes'}
		<ScenesPage {scenes} {open} {create} {duplicate} {rename} remove={removeScene} />
	{:else if view === 'queue'}
		<RenderQueuePage jobs={renders} refresh={() => renderQuery.refresh()} remove={removeRender} />
	{:else}
		<SettingsPage {editor} />
	{/if}
</div>

<style>
	:global(:root) { color-scheme: dark; --bg: #111315; --panel: #181b1e; --raised: #202428; --line: #30353a; --text: #eef0ed; --dim: #8e979c; --move: #7cc7a0; --zoom: #e1ad62; --accent: #8eb8dc; }
	:global(*) { box-sizing: border-box; }
	:global(html, body) { height: 100%; margin: 0; overflow: hidden; background: var(--bg); color: var(--text); font: 13px ui-sans-serif, system-ui, sans-serif; }
	:global(button), :global(.button) { padding: 7px 10px; border: 1px solid var(--line); border-radius: 5px; background: var(--raised); color: var(--text); font: inherit; cursor: pointer; }
	:global(button:hover), :global(.button:hover) { border-color: #596168; }
	:global(button:disabled) { opacity: .5; cursor: default; }
	:global(button.primary) { border-color: #dbe7ef; background: #dbe7ef; color: #172129; }
	:global(button.danger) { color: #e89b92; }
	:global(input) { padding: 7px 8px; border: 1px solid var(--line); border-radius: 4px; background: #101214; color: var(--text); font: 12px ui-monospace, monospace; }
	.app { display: grid; grid-template-rows: 48px minmax(0, 1fr); height: 100vh; }
	.actions { display: flex; align-items: center; gap: 8px; }
	.actions > span { max-width: 150px; overflow: hidden; color: var(--dim); white-space: nowrap; text-overflow: ellipsis; }
	.actions small { color: var(--dim); }
	.job { width: 140px; color: var(--dim); font: 10px ui-monospace, monospace; }
	.job progress { display: block; width: 100%; height: 5px; accent-color: var(--accent); }
	@media (max-width: 800px) { .actions span, .actions small { display: none; } }
</style>
