<script module lang="ts">
	export type View = 'editor' | 'scenes' | 'queue' | 'settings';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	// Svelte 5: $bindable gives the parent normal two-way binding without a custom event.
	let { view = $bindable(), queueCount = 0, actions }: { view: View; queueCount?: number; actions?: Snippet } = $props();
	const views: { id: View; label: string }[] = [
		{ id: 'editor', label: 'Editor' },
		{ id: 'scenes', label: 'Scenes' },
		{ id: 'queue', label: 'Render queue' },
		{ id: 'settings', label: 'Settings' }
	];
</script>

<header class="topbar">
	<strong>Map move</strong>
	<nav>
		{#each views as item (item.id)}
			<button class:active={view === item.id} onclick={() => view = item.id}>{item.label}{#if item.id === 'queue' && queueCount}<span class="badge">{queueCount}</span>{/if}</button>
		{/each}
		<a href="/fusion/setup">Fusion setup</a>
		<a href="/docs.html" target="_blank" rel="noreferrer">Docs</a>
	</nav>
	<!-- Svelte 5 snippets keep page-specific actions out of the reusable shell. -->
	{#if actions}{@render actions()}{/if}
</header>

<style>
	.topbar { display: flex; align-items: center; gap: 10px; padding: 0 12px; border-bottom: 1px solid var(--line); background: var(--panel); }
	nav { display: flex; gap: 3px; margin-right: auto; }
	nav button, nav a { border-color: transparent; background: transparent; color: var(--dim); }
	nav a { padding: 7px 10px; border: 1px solid transparent; border-radius: 5px; text-decoration: none; }
	nav button.active, nav a:hover { border-color: var(--line); background: var(--raised); color: var(--text); }
	.badge { display: inline-grid; min-width: 17px; height: 17px; margin-left: 6px; place-items: center; border-radius: 9px; background: var(--accent); color: #172129; font: 700 10px ui-monospace, monospace; }
</style>
