<script lang="ts">
	import { tick } from 'svelte';
	import type { OutputSettings, SceneSummary } from '$lib/types';
	type NewScene = OutputSettings & { name: string; duration: number };
	let { scenes, currentId, defaults, open, create, duplicate, rename, remove, importMoves }: { scenes: SceneSummary[]; currentId: string | null; defaults: OutputSettings & { frames: number }; open: (id: string) => void; create: (scene: NewScene) => void; duplicate: (id: string) => void; rename: (scene: SceneSummary, name: string) => void; remove: (id: string) => void; importMoves: (event: Event) => void } = $props();
	let nameInput = $state<HTMLInputElement>();
	let modal = $state(false);
	let editing = $state<SceneSummary>();
	let name = $state('');
	let width = $state(1920);
	let height = $state(1080);
	let fps = $state(30);
	let duration = $state(12);

	async function show(scene?: SceneSummary) {
		editing = scene;
		name = scene?.name ?? '';
		if (!scene) {
			({ width, height, fps } = defaults);
			duration = Number((defaults.frames / defaults.fps).toFixed(2));
		}
		modal = true;
		await tick();
		nameInput?.focus();
	}

	function submit() {
		const value = name.trim();
		if (!value) return;
		if (editing) rename(editing, value);
		else create({ name: value, width, height, fps, duration });
		modal = false;
	}
</script>

<section class="page">
	<header><h1>Scenes</h1><label class="button">Import JSON<input hidden type="file" accept="application/json,.json" onchange={importMoves} /></label><button class="primary" onclick={() => show()}>New scene</button></header>
	{#if scenes.length}
		<div class="cards">
			{#each scenes as scene (scene.id)}
				<article class:current={scene.id === currentId}>
					<h2>{scene.name}</h2>
					<p>{scene.width}×{scene.height} · {scene.fps}fps · {new Date(scene.updated).toLocaleString()}</p>
					<div><button class="primary" onclick={() => open(scene.id)}>Open</button><button onclick={() => duplicate(scene.id)}>Duplicate</button><button onclick={() => show(scene)}>Rename</button><button class="danger" onclick={() => remove(scene.id)}>Delete</button></div>
				</article>
			{/each}
		</div>
	{:else}<div class="empty">No scenes yet.</div>{/if}
</section>

{#if modal}
	<div class="backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) modal = false; }} onkeydown={(event) => { if (event.key === 'Escape') modal = false; }}>
		<div class="modal" role="dialog" aria-modal="true" aria-labelledby="scene-dialog-title">
			<form onsubmit={(event) => { event.preventDefault(); submit(); }}>
				<h2 id="scene-dialog-title">{editing ? 'Rename scene' : 'New scene'}</h2>
				<label>Scene name<input bind:this={nameInput} bind:value={name} required /></label>
				{#if !editing}
					<div class="fields">
						<label>Duration (seconds)<input type="number" min="0.1" step="0.1" bind:value={duration} required /></label>
						<label>FPS<input type="number" min="1" max="120" bind:value={fps} required /></label>
						<label>Width<input type="number" min="64" max="7680" step="2" bind:value={width} required /></label>
						<label>Height<input type="number" min="64" max="4320" step="2" bind:value={height} required /></label>
					</div>
				{/if}
				<div><button type="button" onclick={() => modal = false}>Cancel</button><button class="primary" type="submit">{editing ? 'Rename' : 'Create'}</button></div>
			</form>
		</div>
	</div>
{/if}

<style>
	.page { height: 100%; overflow: auto; padding: 28px; }
	header { display: flex; align-items: center; gap: 10px; margin-bottom: 22px; }
	h1 { margin: 0 auto 0 0; font-size: 22px; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
	article { padding: 15px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); }
	article.current { border-color: var(--accent); box-shadow: 0 0 0 2px rgb(142 184 220 / .35); }
	h2 { margin: 0 0 6px; font-size: 15px; }
	p { margin: 0 0 12px; color: var(--dim); font: 11px ui-monospace, monospace; }
	article div { display: flex; flex-wrap: wrap; gap: 6px; }
	.empty { padding: 30px; border: 1px dashed var(--line); border-radius: 7px; color: var(--dim); }
	.backdrop { position: fixed; z-index: 100; inset: 0; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / .72); backdrop-filter: blur(3px); }
	.modal { width: min(380px, 100%); padding: 20px; border: 1px solid #454c52; border-radius: 10px; background: var(--panel); box-shadow: 0 24px 80px rgb(0 0 0 / .6); }
	.modal h2 { margin-bottom: 18px; font-size: 18px; }
	.modal label { display: block; color: var(--dim); }
	.modal input { width: 100%; margin: 7px 0 18px; }
	.modal .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
	.modal form > div:last-child { display: flex; justify-content: flex-end; gap: 7px; }
</style>
