<script lang="ts">
	import type { RenderJob } from '$lib/types';
	import type { ResolveContext } from '$lib/backend/types';
	let { jobs, resolveContext, workflow, assetUrl, refresh, remove, stop, retry, insert, update }: {
		jobs: RenderJob[];
		resolveContext?: ResolveContext;
		workflow: boolean;
		assetUrl: (job: RenderJob, name: string) => string;
		refresh: () => void;
		remove: (id: string) => void;
		stop: (id: string) => void;
		retry: (id: string) => void;
		insert: (id: string) => void;
		update: (id: string) => void;
	} = $props();
</script>

<section class="page">
	<header><div><h1>Render queue</h1>{#if workflow}<small>{resolveContext?.project ? `${resolveContext.project.name} · ${resolveContext.timeline?.name ?? 'No timeline'} · ${resolveContext.timeline?.timecode ?? '—'}` : 'Open a Resolve project and timeline'}</small>{/if}</div><button onclick={refresh}>Refresh</button></header>
	{#if jobs.length}
		<div class="cards">
			{#each jobs as job (job.id)}
				<article>
					<h2>{job.sceneName}</h2>
					<p>{job.width}×{job.height} · {job.fps}fps · {job.frames} frames · {job.theme.replace('-', ' ')} · {new Date(job.created).toLocaleString()}</p>
					<strong>{job.stage} · {Math.round(job.progress * 100)}%</strong>
					<progress max="1" value={job.progress}></progress>
					{#if job.status === 'complete'}
						<div class="assets"><a href={assetUrl(job, 'image_sequence.zip')} download>Image sequence</a><a href={assetUrl(job, 'preview.mp4')} download>MP4</a>{#if job.fusionVersion === 2}<a href={assetUrl(job, job.fusionPlate ?? 'map_plate_prores422hq.mov')} download>Fusion plate</a><a href={assetUrl(job, 'fusion_manifest.json')} download>Fusion manifest</a>{:else}<span>Render again for Resolve import</span>{/if}<a href={assetUrl(job, 'camera.json')} download>Camera JSON</a><a href={assetUrl(job, 'moves.json')} download>Moves JSON</a></div>
						{#if workflow}<div class="resolve-actions"><button class="primary" onclick={() => insert(job.id)}>Render &amp; Insert</button><button disabled={!job.sceneId || resolveContext?.composition?.sceneId !== job.sceneId} onclick={() => update(job.id)}>Render &amp; Update</button></div>{/if}
					{/if}
					{#if job.error}<pre>{job.error}</pre>{/if}
					{#if job.status === 'running'}<button class="danger" onclick={() => stop(job.id)}>Stop</button>{/if}
					{#if job.status === 'failed' || job.status === 'cancelled'}<button onclick={() => retry(job.id)}>Retry as new job</button>{/if}
					<button class="danger" disabled={job.status === 'running'} onclick={() => remove(job.id)}>Delete</button>
				</article>
			{/each}
		</div>
	{:else}<div class="empty">No final renders yet.</div>{/if}
</section>

<style>
	.page { height: 100%; overflow: auto; padding: 28px; }
	header { display: flex; align-items: center; margin-bottom: 22px; }
	header > div { margin-right: auto; }
	h1 { margin: 0; font-size: 22px; }
	header small { display: block; margin-top: 3px; color: var(--dim); }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
	article { padding: 15px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); }
	h2 { margin: 0 0 6px; font-size: 15px; }
	p { color: var(--dim); font: 11px ui-monospace, monospace; }
	progress { width: 100%; height: 7px; margin: 8px 0; accent-color: var(--accent); }
	.assets { margin-bottom: 10px; }
	.resolve-actions { display: flex; gap: 7px; margin: 10px 0; padding-top: 10px; border-top: 1px solid var(--line); }
	a { display: inline-block; margin: 5px 10px 0 0; color: var(--accent); }
	.assets span { display: inline-block; margin: 5px 10px 0 0; color: var(--dim); font-size: 11px; }
	pre { max-height: 120px; overflow: auto; color: #e89b92; white-space: pre-wrap; }
	.empty { padding: 30px; border: 1px dashed var(--line); border-radius: 7px; color: var(--dim); }
</style>
