<script lang="ts">
	import { onMount } from 'svelte';
	import { EditorState, DEFAULT_EASE, type Track } from '$lib/editor.svelte';
	import MapEditor, { type MapApi } from '$lib/components/MapEditor.svelte';
	import Timeline from '$lib/components/Timeline.svelte';
	import Inspector from '$lib/components/Inspector.svelte';
	import Scenes from '$lib/components/Scenes.svelte';
	import RenderQueue from '$lib/components/RenderQueue.svelte';
	import Settings from '$lib/components/Settings.svelte';
	import type { SceneSummary } from '$lib/types';
	import {
		buildPreview, createScene, deleteRender, deleteScene, enqueueRender,
		getPreviewProgress, getScene, listRenders, listScenes, updateScene
	} from '$lib/editor.remote';

	const editor = new EditorState();
	const sceneQuery = listScenes();
	const renderQuery = listRenders();
	const previewQuery = getPreviewProgress();
	let view = $state<'editor' | 'scenes' | 'queue' | 'settings'>('editor');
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
	<header class="topbar">
		<strong>Map move</strong>
		<nav>{#each ['editor', 'scenes', 'queue', 'settings'] as item}<button class:active={view === item} onclick={() => view = item as typeof view}>{item === 'queue' ? 'Render queue' : item[0].toUpperCase() + item.slice(1)}</button>{/each}<a href="/docs.html" target="_blank" rel="noreferrer">Docs</a></nav>
		{#if view === 'editor'}
			<div class="actions"><span>{editor.sceneName}</span><button onclick={save}>Save</button>{#if status}<small>{status}</small>{/if}{#if previewBusy}<div class="job"><span>{progressStage} · {Math.round(progress * 100)}%</span><progress max="1" value={progress}></progress></div>{/if}<label class="button">Import<input hidden type="file" accept="application/json,.json" onchange={importMoves} /></label><button onclick={download}>Download JSON</button><button class="primary" onclick={queueRender}>Render</button></div>
		{/if}
	</header>

	<div class="editor" style:display={view === 'editor' ? 'grid' : 'none'}>
		<div class="left">
			<MapEditor {editor} register={(api) => mapApi = api} />
			<Timeline {editor} {playing} busy={previewBusy} onplay={play} onadd={(track: Track) => editor.add(track, mapApi?.camera() ?? editor.camera())} />
		</div>
		<Inspector state={editor} pick={() => mapApi?.pick()} useZoom={() => { if (mapApi && 'zoom' in editor.selectedKey) editor.selectedKey.zoom = mapApi.camera().zoom; }} />
	</div>
	{#if view === 'scenes'}<Scenes {scenes} {open} {create} {duplicate} {rename} remove={removeScene} />{/if}
	{#if view === 'queue'}<RenderQueue jobs={renders} refresh={() => renderQuery.refresh()} remove={removeRender} />{/if}
	{#if view === 'settings'}<Settings state={editor} />{/if}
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
	.topbar { display: flex; align-items: center; gap: 10px; padding: 0 12px; border-bottom: 1px solid var(--line); background: var(--panel); }
	nav { display: flex; gap: 3px; margin-right: auto; }
	nav button, nav a { border-color: transparent; background: transparent; color: var(--dim); text-transform: capitalize; }
	nav a { padding: 7px 10px; border: 1px solid transparent; border-radius: 5px; text-decoration: none; }
	nav button.active, nav a:hover { border-color: var(--line); background: var(--raised); color: var(--text); }
	.actions { display: flex; align-items: center; gap: 8px; }
	.actions > span { max-width: 150px; overflow: hidden; color: var(--dim); white-space: nowrap; text-overflow: ellipsis; }
	.actions small { color: var(--dim); }
	.job { width: 140px; color: var(--dim); font: 10px ui-monospace, monospace; }
	.job progress { display: block; width: 100%; height: 5px; accent-color: var(--accent); }
	.editor { min-height: 0; grid-template-columns: minmax(0, 1fr) 320px; }
	.left { min-width: 0; min-height: 0; display: grid; grid-template-rows: minmax(250px, 1fr) 238px; }
	@media (max-width: 800px) { .actions span, .actions small { display: none; } .editor { grid-template-columns: 1fr; } .editor > :global(aside) { display: none; } }
</style>
