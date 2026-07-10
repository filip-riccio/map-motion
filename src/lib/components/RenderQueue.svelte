<script lang="ts">
	import type { RenderJob } from '$lib/types';
	let { jobs, refresh, remove }: { jobs: RenderJob[]; refresh: () => void; remove: (id: string) => void } = $props();
	const asset = (job: RenderJob, name: string) => `/assets/renders/${job.id}/${name}`;
</script>

<section class="page">
	<header><h1>Render queue</h1><button onclick={refresh}>Refresh</button></header>
	{#if jobs.length}
		<div class="cards">
			{#each jobs as job (job.id)}
				<article>
					<h2>{job.sceneName}</h2>
					<p>{job.width}×{job.height} · {job.fps}fps · {job.frames} frames · {new Date(job.created).toLocaleString()}</p>
					<strong>{job.stage} · {Math.round(job.progress * 100)}%</strong>
					<progress max="1" value={job.progress}></progress>
					{#if job.status === 'complete'}
						<div class="assets"><a href={asset(job, 'image_sequence.zip')}>Image sequence</a><a href={asset(job, 'preview.mp4')} download>MP4</a><a href={asset(job, 'fusion_camera.lua')}>Fusion script</a><a href={asset(job, 'camera.json')}>Camera JSON</a><a href={asset(job, 'moves.json')}>Moves JSON</a></div>
					{/if}
					{#if job.error}<pre>{job.error}</pre>{/if}
					<button class="danger" disabled={job.status === 'running'} onclick={() => remove(job.id)}>Delete</button>
				</article>
			{/each}
		</div>
	{:else}<div class="empty">No final renders yet.</div>{/if}
</section>

<style>
	.page { height: 100%; overflow: auto; padding: 28px; }
	header { display: flex; align-items: center; margin-bottom: 22px; }
	h1 { margin: 0 auto 0 0; font-size: 22px; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
	article { padding: 15px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); }
	h2 { margin: 0 0 6px; font-size: 15px; }
	p { color: var(--dim); font: 11px ui-monospace, monospace; }
	progress { width: 100%; height: 7px; margin: 8px 0; accent-color: var(--accent); }
	.assets { margin-bottom: 10px; }
	a { display: inline-block; margin: 5px 10px 0 0; color: var(--accent); }
	pre { max-height: 120px; overflow: auto; color: #e89b92; white-space: pre-wrap; }
	.empty { padding: 30px; border: 1px dashed var(--line); border-radius: 7px; color: var(--dim); }
</style>
