<script lang="ts">
	import type { EditorState } from '$lib/editor/state.svelte';

	let { editor, pick, useZoom }: { editor: EditorState; pick: () => void; useZoom: () => void } = $props();
	const px = (x: number) => 20 + x * 200;
	const py = (y: number) => 150 - (y + 1) * 40;
	// Svelte 5: $derived stays synchronized with whichever keyframe is selected.
	let curve = $derived(editor.selectedKey.ease);
	let path = $derived(`M20,${py(0)} C${px(curve[0])},${py(curve[1])} ${px(curve[2])},${py(curve[3])} 220,${py(1)}`);

	function dragHandle(event: PointerEvent, index: 0 | 2) {
		const svg = (event.currentTarget as SVGElement).ownerSVGElement!;
		const move = (next: PointerEvent) => {
			const bounds = svg.getBoundingClientRect();
			const x = Math.max(20, Math.min(220, (next.clientX - bounds.left) / bounds.width * 240));
			const y = Math.max(30, Math.min(150, (next.clientY - bounds.top) / bounds.height * 180));
			curve[index] = (x - 20) / 200;
			curve[index + 1] = (150 - y) / 40 - 1;
		};
		const done = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', done); };
		addEventListener('pointermove', move);
		addEventListener('pointerup', done);
		move(event);
	}
</script>

<aside>
	<section>
		<header><strong>Selected keyframe</strong><span class:move={editor.selected.track === 'move'} class:zoom={editor.selected.track === 'zoom'}>{editor.selected.track}</span></header>
		<label>Frame<input type="number" value={editor.selectedKey.frame} onchange={(event) => editor.setFrame(Number(event.currentTarget.value))} /></label>
		{#if editor.selected.track === 'move' && 'lon' in editor.selectedKey}
			<div class="fields">
				<label>Longitude<input type="number" step="0.000001" bind:value={editor.selectedKey.lon} /></label>
				<label>Latitude<input type="number" step="0.000001" bind:value={editor.selectedKey.lat} /></label>
			</div>
			<div class="actions"><button onclick={pick}>Pick coordinates</button><button class="danger" onclick={() => editor.removeSelected()}>Delete</button></div>
		{:else if 'zoom' in editor.selectedKey}
			<label>Zoom<input type="number" step="0.01" bind:value={editor.selectedKey.zoom} /></label>
			<div class="actions"><button onclick={useZoom}>Use map zoom</button><button class="danger" onclick={() => editor.removeSelected()}>Delete</button></div>
		{/if}
	</section>
	<section>
		<header><strong>Segment curve</strong></header>
		<div class="fields">
			{#each ['X1', 'Y1', 'X2', 'Y2'] as name, index}
				<label>{name}<input type="number" min={index % 2 === 0 ? 0 : -1} max={index % 2 === 0 ? 1 : 2} step="0.001" bind:value={curve[index]} /></label>
			{/each}
		</div>
		<svg viewBox="0 0 240 180" aria-label="Bezier curve editor">
			{#each [30, 70, 110, 150] as y}<line class="grid" x1="20" y1={y} x2="220" y2={y}></line>{/each}
			<line class="arm" x1="20" y1={py(0)} x2={px(curve[0])} y2={py(curve[1])}></line>
			<line class="arm" x1="220" y1={py(1)} x2={px(curve[2])} y2={py(curve[3])}></line>
			<path d={path}></path>
			<circle role="slider" tabindex="0" aria-label="First Bezier handle" aria-valuenow={curve[0]} cx={px(curve[0])} cy={py(curve[1])} r="7" onpointerdown={(event) => dragHandle(event, 0)}></circle>
			<circle role="slider" tabindex="0" aria-label="Second Bezier handle" aria-valuenow={curve[2]} cx={px(curve[2])} cy={py(curve[3])} r="7" onpointerdown={(event) => dragHandle(event, 2)}></circle>
		</svg>
		<code>bezier({curve.map((value) => Number(value.toFixed(3))).join(', ')})</code>
	</section>
</aside>

<style>
	aside { min-width: 0; overflow: hidden; padding: 12px; border-left: 1px solid var(--line); background: var(--panel); }
	section { margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
	header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
	header span { padding: 3px 6px; border-radius: 3px; font: 10px ui-monospace, monospace; text-transform: uppercase; }
	header .move { color: var(--move); background: rgb(124 199 160 / .16); }
	header .zoom { color: var(--zoom); background: rgb(225 173 98 / .16); }
	label { display: block; margin-bottom: 9px; color: var(--dim); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; }
	label input { display: block; width: 100%; margin-top: 4px; }
	.fields { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
	.actions { display: flex; gap: 7px; }
	svg { width: 100%; height: 160px; border: 1px solid var(--line); border-radius: 5px; background: #101214; touch-action: none; }
	.grid { stroke: #2b3035; }
	.arm { stroke: #596168; stroke-width: 1.5; }
	path { fill: none; stroke: var(--accent); stroke-width: 3; }
	circle { fill: var(--panel); stroke: var(--accent); stroke-width: 3; cursor: grab; }
	code { color: var(--dim); font-size: 10px; }
</style>
