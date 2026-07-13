<script lang="ts">
	import type { EditorState } from '$lib/editor/state.svelte';
	import CustomSelect from '$lib/components/CustomSelect.svelte';
	import { MAP_THEMES } from '$lib/map-themes';
	let { editor, cleanPreview }: { editor: EditorState; cleanPreview: () => void } = $props();

	function image(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		if (editor.onion.src) URL.revokeObjectURL(editor.onion.src);
		editor.onion.src = URL.createObjectURL(file);
		editor.onion.enabled = true;
	}

	function clear() {
		if (editor.onion.src) URL.revokeObjectURL(editor.onion.src);
		editor.onion.src = '';
		editor.onion.enabled = false;
	}
</script>

<section class="page">
	<header><h1>Settings</h1></header>
	<div class="cards">
		<article>
			<h2>Map theme</h2>
			<p>Color-only themes preserve the same roads, labels, detail bands, and geometry.</p>
			<CustomSelect bind:value={editor.theme} items={MAP_THEMES.map((theme) => ({ id: theme.id, label: theme.name, description: theme.description, swatches: theme.swatches }))} />
		</article>
		<article>
			<h2>Final output</h2>
			<div class="fields">
				<label>Width<input type="number" min="64" max="7680" step="2" bind:value={editor.settings.width} /></label>
				<label>Height<input type="number" min="64" max="4320" step="2" bind:value={editor.settings.height} /></label>
				<label>FPS<input type="number" min="1" max="120" bind:value={editor.settings.fps} /></label>
			</div>
		</article>
		<article>
			<h2>Preview files</h2>
			<p>Remove stale working files while keeping the current playable preview.</p>
			<button onclick={cleanPreview}>Clean stale files</button>
		</article>
		<article>
			<h2>Onion skin</h2>
			<input type="file" accept="image/*" onchange={image} />
			{#if editor.onion.src}
				<label>Opacity <input type="range" min="0" max="1" step="0.01" bind:value={editor.onion.opacity} /> {Math.round(editor.onion.opacity * 100)}%</label>
				<label>Scale <input type="range" min="0.1" max="3" step="0.01" bind:value={editor.onion.scale} /> {editor.onion.scale.toFixed(2)}×</label>
				<button onclick={clear}>Clear</button>
			{/if}
		</article>
	</div>
</section>

<style>
	.page { height: 100%; overflow: auto; padding: 28px; }
	header { margin-bottom: 22px; }
	h1 { margin: 0; font-size: 22px; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
	article { padding: 15px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); }
	h2 { margin: 0 0 14px; font-size: 15px; }
	.fields { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
	label { display: block; margin: 10px 0; color: var(--dim); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; }
	label input[type='number'] { display: block; width: 100%; margin-top: 4px; }
	label input[type='range'] { width: 70%; vertical-align: middle; }
</style>
