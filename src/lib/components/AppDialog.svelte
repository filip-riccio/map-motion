<script lang="ts">
	import { onMount } from 'svelte';
	export type AppDialogState = { title: string; message: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; notice?: boolean };
	let { dialog, confirm, cancel }: { dialog: AppDialogState; confirm: () => void; cancel: () => void } = $props();
	let confirmButton: HTMLButtonElement;
	onMount(() => confirmButton.focus());
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape') cancel(); }} />

<div class="backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) cancel(); }}>
	<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="app-dialog-title" aria-describedby="app-dialog-message">
		<h2 id="app-dialog-title">{dialog.title}</h2>
		<p id="app-dialog-message">{dialog.message}</p>
		<div class="actions">
			{#if !dialog.notice}<button onclick={cancel}>{dialog.cancelLabel ?? 'Cancel'}</button>{/if}
			<button bind:this={confirmButton} class:danger={dialog.danger} class:primary={!dialog.danger} onclick={confirm}>{dialog.confirmLabel ?? (dialog.notice ? 'OK' : 'Continue')}</button>
		</div>
	</div>
</div>

<style>
	.backdrop { position: fixed; z-index: 200; inset: 0; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / .72); backdrop-filter: blur(3px); }
	.dialog { width: min(410px, 100%); padding: 20px; border: 1px solid #454c52; border-radius: 10px; background: var(--panel); box-shadow: 0 24px 80px rgb(0 0 0 / .65); }
	h2 { margin: 0 0 9px; font-size: 18px; }
	p { margin: 0 0 22px; color: var(--dim); line-height: 1.55; }
	.actions { display: flex; justify-content: flex-end; gap: 7px; }
</style>
