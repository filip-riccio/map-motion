<script lang="ts">
	export type SelectItem = { id: string; label: string; description?: string; swatches?: string[]; depth?: number };
	let { value = $bindable(), items, placeholder = 'Select…', label }: { value: string | null; items: SelectItem[]; placeholder?: string; label?: string } = $props();
	let open = $state(false);
	let selected = $derived(items.find((item) => item.id === value));

	function choose(id: string) {
		value = id;
		open = false;
	}
</script>

<svelte:window onclick={() => open = false} onkeydown={(event) => { if (event.key === 'Escape') open = false; }} />

<div class="select">
	{#if label}<span class="label">{label}</span>{/if}
	<button type="button" class="trigger" aria-haspopup="listbox" aria-expanded={open} onclick={(event) => { event.stopPropagation(); open = !open; }}>
		<span class="current">
			{#if selected?.swatches}<span class="swatches">{#each selected.swatches as color}<i style:background={color}></i>{/each}</span>{/if}
			<span><b>{selected?.label ?? placeholder}</b>{#if selected?.description}<small>{selected.description}</small>{/if}</span>
		</span>
		<i class="chevron">⌄</i>
	</button>
	{#if open}
		<div class="menu" role="listbox">
			{#each items as item (item.id)}
				<button type="button" role="option" aria-selected={item.id === value} class:selected={item.id === value} style:padding-left={`${10 + (item.depth ?? 0) * 16}px`} onclick={() => choose(item.id)}>
					{#if item.swatches}<span class="swatches">{#each item.swatches as color}<i style:background={color}></i>{/each}</span>{/if}
					<span><b>{item.label}</b>{#if item.description}<small>{item.description}</small>{/if}</span>
					{#if item.id === value}<em>✓</em>{/if}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.select { position: relative; }
	.label { display: block; margin-bottom: 5px; color: var(--dim); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; }
	.trigger { display: flex; width: 100%; min-height: 39px; align-items: center; justify-content: space-between; padding: 7px 9px; text-align: left; }
	.current, .menu button { display: flex; min-width: 0; align-items: center; gap: 9px; }
	.current > span:last-child, .menu button > span { min-width: 0; }
	b { display: block; overflow: hidden; font-size: 12px; font-weight: 500; white-space: nowrap; text-overflow: ellipsis; }
	small { display: block; overflow: hidden; margin-top: 1px; color: var(--dim); font-size: 10px; white-space: nowrap; text-overflow: ellipsis; }
	.chevron { color: var(--dim); font-style: normal; }
	.menu { position: absolute; z-index: 120; top: calc(100% + 5px); right: 0; left: 0; max-height: 280px; overflow: auto; padding: 4px; border: 1px solid #454c52; border-radius: 7px; background: var(--raised); box-shadow: 0 18px 55px rgb(0 0 0 / .65); }
	.menu button { width: 100%; min-height: 42px; border: 0; background: transparent; text-align: left; }
	.menu button:hover, .menu button.selected { background: #2a3035; }
	.menu em { margin-left: auto; color: var(--accent); font-style: normal; }
	.swatches { display: grid; flex: 0 0 34px; grid-template-columns: 1fr 1fr; width: 34px; height: 24px; overflow: hidden; border: 1px solid rgb(255 255 255 / .15); border-radius: 3px; }
	.swatches i { display: block; }
</style>
