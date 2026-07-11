<script lang="ts">
	import type { SceneSummary } from '$lib/types';
	let { scenes, open, create, duplicate, rename, remove, importMoves }: { scenes: SceneSummary[]; open: (id: string) => void; create: () => void; duplicate: (id: string) => void; rename: (scene: SceneSummary) => void; remove: (id: string) => void; importMoves: (event: Event) => void } = $props();
</script>

<section class="page">
	<header><h1>Scenes</h1><label class="button">Import JSON<input hidden type="file" accept="application/json,.json" onchange={importMoves} /></label><button class="primary" onclick={create}>New scene</button></header>
	{#if scenes.length}
		<div class="cards">
			{#each scenes as scene (scene.id)}
				<article>
					<h2>{scene.name}</h2>
					<p>{scene.width}×{scene.height} · {scene.fps}fps · {new Date(scene.updated).toLocaleString()}</p>
					<div><button class="primary" onclick={() => open(scene.id)}>Open</button><button onclick={() => duplicate(scene.id)}>Duplicate</button><button onclick={() => rename(scene)}>Rename</button><button class="danger" onclick={() => remove(scene.id)}>Delete</button></div>
				</article>
			{/each}
		</div>
	{:else}<div class="empty">No scenes yet.</div>{/if}
</section>

<style>
	.page { height: 100%; overflow: auto; padding: 28px; }
	header { display: flex; align-items: center; gap: 10px; margin-bottom: 22px; }
	h1 { margin: 0 auto 0 0; font-size: 22px; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
	article { padding: 15px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); }
	h2 { margin: 0 0 6px; font-size: 15px; }
	p { margin: 0 0 12px; color: var(--dim); font: 11px ui-monospace, monospace; }
	article div { display: flex; flex-wrap: wrap; gap: 6px; }
	.empty { padding: 30px; border: 1px dashed var(--line); border-radius: 7px; color: var(--dim); }
</style>
