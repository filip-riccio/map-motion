<script lang="ts">
	import type { EditorState, Track } from '$lib/editor/state.svelte';

	let {
		editor,
		playing,
		busy,
		previewMode,
		previewReady,
		onpreview,
		onplay,
		onstep,
		onadd
	}: {
		editor: EditorState;
		playing: boolean;
		busy: boolean;
		previewMode: boolean;
		previewReady: boolean;
		onpreview: () => void;
		onplay: () => void;
		onstep: (offset: number) => void;
		onadd: (track: Track) => void;
	} = $props();
	let shifts = $state({ move: 0, zoom: 0 });

	function seek(value: number) {
		editor.current = Math.max(0, Math.min(editor.frames - 1, Math.round(value)));
	}

	function setFrames(value: number) {
		const last = Math.max(...editor.move.map((key) => key.frame), ...editor.zoom.map((key) => key.frame));
		editor.frames = Math.max(last + 1, Math.round(value));
	}

	function drag(event: PointerEvent, track: Track, id: string) {
		editor.select(track, id);
		const element = (event.currentTarget as HTMLElement).parentElement!;
		const move = (next: PointerEvent) => {
			const bounds = element.getBoundingClientRect();
			editor.setFrame((next.clientX - bounds.left) / bounds.width * (editor.frames - 1));
		};
		const done = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', done); };
		addEventListener('pointermove', move);
		addEventListener('pointerup', done);
		move(event);
	}
</script>

<footer class="timeline">
	<div class="transport">
		<button class:active={previewMode} disabled={busy} onclick={onpreview}>{busy ? 'Building…' : previewMode ? 'Exit preview' : 'Preview'}</button>
		<button class:ready={previewReady && previewMode} disabled={!previewMode || !previewReady} onclick={onplay}>{playing ? 'Pause' : 'Play'}</button>
		{#if previewMode}<button aria-label="Previous frame" onclick={() => onstep(-1)}>◀</button><button aria-label="Next frame" onclick={() => onstep(1)}>▶</button>{/if}
		<button disabled={!editor.onion.src} class:active={editor.onion.enabled} onclick={() => editor.onion.enabled = !editor.onion.enabled}>Onion {editor.onion.enabled ? 'on' : 'off'}</button>
		<input class="scrub" type="range" min="0" max={editor.frames - 1} value={editor.current} oninput={(event) => seek(Number(event.currentTarget.value))} />
		<input class="frame" type="number" min="0" max={editor.frames - 1} value={Math.round(editor.current)} onchange={(event) => seek(Number(event.currentTarget.value))} />
		<span>/</span>
		<input class="frames" type="number" min="1" value={editor.frames} onchange={(event) => setFrames(Number(event.currentTarget.value))} />
		<span class="dim">frames</span>
	</div>
	{#each ['move', 'zoom'] as track (track)}
		{@const keys = editor[track as Track]}
		<div class="track-row">
			<div class="track-head">
				<strong class={track}>{track === 'move' ? 'Move' : 'Zoom'}</strong>
				<button onclick={() => onadd(track as Track)}>+</button>
				<div class="shift"><input type="number" bind:value={shifts[track as Track]} /><button onclick={() => { editor.shift(track as Track, shifts[track as Track]); shifts[track as Track] = 0; }}>Shift</button></div>
			</div>
			<div class="track" role="slider" tabindex="0" aria-label={`${track} timeline`} aria-valuemin="0" aria-valuemax={editor.frames - 1} aria-valuenow={Math.round(editor.current)} onkeydown={(event) => { if (event.key === 'ArrowLeft') seek(editor.current - 1); if (event.key === 'ArrowRight') seek(editor.current + 1); }} onclick={(event) => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); seek((event.clientX - bounds.left) / bounds.width * (editor.frames - 1)); } }}>
				<span class="playhead" style:left={`${editor.current / Math.max(1, editor.frames - 1) * 100}%`}></span>
				{#each keys as key (key.id)}
					<button aria-label={`${track} keyframe ${key.frame}`} class="key {track}" class:selected={editor.selected.track === track && editor.selected.id === key.id} style:left={`${key.frame / Math.max(1, editor.frames - 1) * 100}%`} onpointerdown={(event) => drag(event, track as Track, key.id)} onclick={() => editor.select(track as Track, key.id)}></button>
				{/each}
			</div>
		</div>
	{/each}
	<div class="ruler"><span>0</span><span>25%</span><span>50%</span><span>75%</span><span>{editor.frames - 1}</span></div>
</footer>

<style>
	.timeline { min-height: 0; padding: 10px 14px 14px; overflow: hidden; border-top: 1px solid var(--line); background: var(--panel); }
	.transport { height: 34px; display: flex; align-items: center; gap: 8px; }
	.scrub { flex: 1; accent-color: var(--accent); }
	.frame { width: 72px; }
	.frames { width: 82px; }
	.dim { color: var(--dim); font-size: 11px; }
	.track-row { display: grid; grid-template-columns: 118px minmax(0, 1fr); align-items: center; gap: 10px; margin-top: 8px; }
	.track-head { display: grid; grid-template-columns: 1fr auto; gap: 4px; align-items: center; }
	.move { color: var(--move); }
	.zoom { color: var(--zoom); }
	.shift { grid-column: 1 / -1; display: flex; gap: 3px; }
	.shift input { width: 62px; padding: 4px 5px; }
	.shift button { padding: 4px 6px; }
	.track { position: relative; height: 47px; overflow: hidden; border: 1px solid var(--line); border-radius: 5px; background: repeating-linear-gradient(90deg, #111315 0, #111315 calc(10% - 1px), #22272b calc(10% - 1px), #22272b 10%); touch-action: none; }
	.playhead { position: absolute; z-index: 2; top: 0; bottom: 0; width: 1px; background: white; pointer-events: none; }
	.key { position: absolute; z-index: 3; top: 50%; width: 14px; height: 14px; padding: 0; transform: translate(-50%, -50%) rotate(45deg); border: 2px solid #111315; border-radius: 2px; }
	.key.move { background: var(--move); }
	.key.zoom { background: var(--zoom); }
	.key.selected { box-shadow: 0 0 0 2px white; }
	.ruler { display: flex; justify-content: space-between; margin: 5px 0 0 128px; color: var(--dim); font: 10px ui-monospace, monospace; }
	button.active, button.ready { border-color: var(--accent); color: var(--accent); }
	button.ready { box-shadow: 0 0 0 1px var(--accent); }
</style>
