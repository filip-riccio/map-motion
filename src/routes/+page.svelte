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
		buildPreview, cancelRender, cleanPreview, createScene, deleteRender, deleteScene, enqueueRender,
		getPreviewProgress, getScene, listRenders, listScenes, retryRender, updateScene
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
	let previewMode = $state(false);
	let previewSignature = $state('');
	let previewUrl = '/assets/preview/preview.mp4';
	let status = $state('');
	let progress = $state(0);
	let progressStage = $state('');
	let scenes = $derived(sceneQuery.current ?? []);
	let renders = $derived(renderQuery.current ?? []);
	let activeRenders = $derived(renders.filter((job) => job.status === 'queued' || job.status === 'running').length);
	type Snapshot = ReturnType<typeof payload>;
	type History = { entries: string[]; index: number };
	const histories = new Map<string, History>();
	let historyTimer: ReturnType<typeof setTimeout>;
	let savedSignature = '';
	let saving: Promise<void> | undefined;

	const payload = () => ({ moves: editor.export(), ...editor.settings });
	const scenePayload = (name = editor.sceneName) => ({ name, ...payload() });
	const historyKey = () => editor.sceneId ?? '__startup__';
	const untitledName = () => {
		const used = new Set(scenes.map((scene) => scene.name));
		for (let number = 1; ; number += 1) if (!used.has(`Untitled ${number}`)) return `Untitled ${number}`;
	};

	function checkpoint() {
		clearTimeout(historyTimer);
		const value = JSON.stringify(payload());
		const key = historyKey();
		const history = histories.get(key) ?? { entries: [], index: -1 };
		if (history.entries[history.index] === value) return;
		history.entries.splice(history.index + 1);
		history.entries.push(value);
		if (history.entries.length > 100) history.entries.shift();
		history.index = history.entries.length - 1;
		histories.set(key, history);
	}

	function travel(offset: number) {
		checkpoint();
		const history = histories.get(historyKey());
		if (!history) return;
		const index = Math.max(0, Math.min(history.entries.length - 1, history.index + offset));
		if (index === history.index) return;
		history.index = index;
		const snapshot = JSON.parse(history.entries[index]) as Snapshot;
		editor.load({ ...snapshot, id: editor.sceneId ?? undefined, name: editor.sceneName });
		previewSignature = '';
	}

	async function save(showStatus = false) {
		checkpoint();
		const signature = JSON.stringify(scenePayload());
		if (editor.sceneId && signature === savedSignature) return;
		if (saving) await saving;
		saving = (async () => {
			if (!editor.sceneId) {
				editor.sceneName = untitledName();
				const oldKey = historyKey();
				const scene = await createScene(scenePayload());
				editor.sceneId = scene.id;
				editor.sceneName = scene.name;
				const history = histories.get(oldKey);
				if (history) { histories.delete(oldKey); histories.set(scene.id, history); }
			} else {
				const scene = await updateScene({ id: editor.sceneId, ...scenePayload() });
				editor.sceneName = scene.name;
			}
			savedSignature = JSON.stringify(scenePayload());
			await sceneQuery.refresh();
			if (showStatus) status = 'Scene saved';
		})().finally(() => saving = undefined);
		try { await saving; } catch (error) { status = error instanceof Error ? error.message : String(error); }
	}

	async function open(id: string) {
		await save();
		const scene = await getScene(id);
		const history = histories.get(id);
		if (history) editor.load({ ...(JSON.parse(history.entries[history.index]) as Snapshot), id: scene.id, name: scene.name });
		else { editor.load(scene); checkpoint(); }
		savedSignature = JSON.stringify(scenePayload());
		view = 'editor';
		previewSignature = '';
	}

	async function create(options: { name: string; duration: number; width: number; height: number; fps: number }) {
		await save();
		const camera = mapApi?.camera() ?? editor.camera();
		const frames = Math.max(1, Math.round(options.duration * options.fps));
		const scene = await createScene({
			name: options.name,
			moves: { version: 1, frames, move: [{ frame: 0, lon: camera.lon, lat: camera.lat, ease: [...DEFAULT_EASE] }], zoom: [{ frame: 0, zoom: camera.zoom, ease: [...DEFAULT_EASE] }] },
			width: options.width, height: options.height, fps: options.fps
		});
		await sceneQuery.refresh();
		await open(scene.id);
	}

	async function importMoves(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		try {
			await save();
			const imported = JSON.parse(await file.text()) as { moves?: Snapshot['moves']; width?: number; height?: number; fps?: number };
			const moves = imported.moves ?? imported as unknown as Snapshot['moves'];
			const scene = await createScene({ name: untitledName(), moves, width: imported.width ?? editor.settings.width, height: imported.height ?? editor.settings.height, fps: imported.fps ?? editor.settings.fps });
			await sceneQuery.refresh();
			await open(scene.id);
		} catch (error) { alert(error instanceof Error ? error.message : String(error)); }
		finally { input.value = ''; }
	}

	async function duplicate(id: string) {
		const scene = await getScene(id);
		await createScene({ name: `${scene.name} copy`, moves: scene.moves, width: scene.width, height: scene.height, fps: scene.fps });
		await sceneQuery.refresh();
	}

	async function rename(scene: SceneSummary, name: string) {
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

	async function togglePreview() {
		if (!mapApi) return;
		if (previewMode) {
			mapApi.pause(true);
			playing = false;
			previewMode = false;
			editor.current = 0;
			return;
		}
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
				try { await buildPreview(payload()); }
				finally { clearInterval(timer); }
				previewSignature = signature;
				previewUrl = `/assets/preview/preview.mp4?v=${Date.now()}`;
				status = 'Preview ready';
				progress = 1;
			}
			previewMode = true;
			editor.current = 0;
			mapApi.seek(previewUrl, 0, editor.settings.fps);
		} catch (error) {
			status = error instanceof Error ? error.message : String(error);
		} finally { previewBusy = false; }
	}

	async function play() {
		if (!mapApi || !previewMode || !previewSignature) return;
		if (playing) { mapApi.pause(); playing = false; return; }
		await mapApi.play(previewUrl, editor.current, editor.settings.fps, (frame) => editor.current = Math.min(editor.frames - 1, frame), () => { playing = false; editor.current = 0; });
		playing = true;
	}

	function step(offset: number) {
		if (!mapApi || !previewMode) return;
		mapApi.pause();
		playing = false;
		editor.current = Math.max(0, Math.min(editor.frames - 1, Math.round(editor.current) + offset));
		mapApi.seek(previewUrl, editor.current, editor.settings.fps);
	}

	async function queueRender() {
		await enqueueRender({ sceneId: editor.sceneId, sceneName: editor.sceneName, ...payload() });
		await renderQuery.refresh();
		status = 'Final render queued';
		setTimeout(() => { if (status === 'Final render queued') status = ''; }, 3000);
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

	async function removeStalePreviews() {
		await cleanPreview();
		status = 'Stale preview files removed';
	}

	async function stopRender(id: string) {
		await cancelRender(id);
		await renderQuery.refresh();
	}

	async function retry(id: string) {
		await retryRender(id);
		await renderQuery.refresh();
	}

	$effect(() => {
		JSON.stringify(payload());
		clearTimeout(historyTimer);
		historyTimer = setTimeout(checkpoint, 200);
	});

	onMount(() => {
		void save();
		const poll = setInterval(() => { if (view === 'queue') void renderQuery.refresh(); }, 1000);
		const autosave = setInterval(() => void save(), 5000);
		const keyboard = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement;
			if (event.key === 'Backspace' && !target.closest('input, textarea, [contenteditable="true"]')) {
				event.preventDefault();
				editor.removeSelected();
				return;
			}
			if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
			event.preventDefault();
			travel(event.shiftKey ? 1 : -1);
		};
		addEventListener('keydown', keyboard);
		return () => { clearInterval(poll); clearInterval(autosave); clearTimeout(historyTimer); removeEventListener('keydown', keyboard); };
	});
</script>

<svelte:head><title>Map move — Svelte</title></svelte:head>

<div class="app">
	<AppHeader bind:view queueCount={activeRenders}>
		{#snippet actions()}
			{#if view === 'editor'}
				<div class="actions"><span>{editor.sceneName}</span><button onclick={() => save(true)}>Save</button>{#if status}<small>{status}</small>{/if}{#if previewBusy}<div class="job"><span>{progressStage} · {Math.round(progress * 100)}%</span><progress max="1" value={progress}></progress></div>{/if}<button onclick={download}>Download JSON</button><button class="primary" onclick={queueRender}>Render</button></div>
			{/if}
		{/snippet}
	</AppHeader>

	<div class="editor-view" class:hidden={view !== 'editor'}>
		<EditorWorkspace {editor} bind:mapApi {playing} busy={previewBusy} {previewMode} previewReady={Boolean(previewSignature)} onpreview={togglePreview} onplay={play} onstep={step} />
	</div>
	{#if view === 'scenes'}
		<ScenesPage {scenes} currentId={editor.sceneId} defaults={{ ...editor.settings, frames: editor.frames }} {open} {create} {duplicate} {rename} remove={removeScene} importMoves={importMoves} />
	{:else if view === 'queue'}
		<RenderQueuePage jobs={renders} refresh={() => renderQuery.refresh()} remove={removeRender} stop={stopRender} {retry} />
	{:else if view === 'settings'}
		<SettingsPage {editor} cleanPreview={removeStalePreviews} />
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
	.editor-view { display: contents; }
	.editor-view.hidden { display: none; }
	.actions { display: flex; align-items: center; gap: 8px; }
	.actions > span { max-width: 150px; overflow: hidden; color: var(--dim); white-space: nowrap; text-overflow: ellipsis; }
	.actions small { color: var(--dim); }
	.job { width: 140px; color: var(--dim); font: 10px ui-monospace, monospace; }
	.job progress { display: block; width: 100%; height: 5px; accent-color: var(--accent); }
	@media (max-width: 800px) { .actions span, .actions small { display: none; } }
</style>
